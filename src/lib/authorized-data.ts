import "server-only";
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { database } from "./database";
import { transaction } from "./db/repository";
import type { CurrentUser } from "./access";
import type { IncidentRecord, Status } from "./options";
import type { NewIncident } from "./data-types";
import { planImport } from "./incident-import";
import { HttpError } from "./server-access";

const fields = `id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "createdAt", updated_at::text AS "updatedAt", status,
event_date::text AS "eventDate", event_time AS "eventTime", location, building_name AS "buildingName", shift,
event_type AS "eventType", severity, days_away AS "daysAway", equipment, description, immediate_action AS "immediateAction", reporter_name AS "reporterName", reporter_email AS "reporterEmail"`;
const formFields = `event_date::text AS "eventDate", event_time AS "eventTime", location, building_name AS "buildingName", shift,
event_type AS "eventType", severity, days_away AS "daysAway", equipment, description, immediate_action AS "immediateAction", reporter_name AS "reporterName", reporter_email AS "reporterEmail"`;
// The reporter name and e-mail are typed into the form, so anyone could name a
// colleague. A Safety manager also sees which signed-in account filed the
// report, read from the account table by the record's created_by.
const enteredBy = `, (SELECT name || ' (' || email || ')' FROM "user" WHERE id=incident_records.created_by) AS "enteredBy"`;
const visibleFields = (user: CurrentUser) =>
  user.role === "admin" ? fields + enteredBy : fields;
async function activeActor(
  client: PoolClient,
  user: CurrentUser,
  adminOnly = false,
) {
  const {
    rows: [actor],
  } = await client.query(
    'SELECT role, banned FROM "user" WHERE id=$1 FOR SHARE',
    [user.id],
  );
  if (!actor || actor.banned) throw new HttpError("Sign in to continue.", 401);
  if (adminOnly && actor.role !== "admin")
    throw new HttpError("Administrator access is required.", 403);
}
export async function scopedData(user: CurrentUser) {
  const records = await database().query<IncidentRecord>(
    `SELECT ${visibleFields(user)} FROM incident_records WHERE ($1::boolean OR created_by=$2) ORDER BY event_date DESC, created_at DESC`,
    [user.role === "admin", user.id],
  );
  const questions =
    user.role === "admin"
      ? // The insights page counts the last 12 weeks, so only 13 weeks of
        // questions (newest 5,000 at most) are sent, not the whole log.
        await database().query(
          `SELECT question, answered, "askedAt", "modelWritten", "inputTokens", "outputTokens", "scopeRule" FROM (SELECT question, answered, asked_at AS "askedAt", model_written AS "modelWritten", input_tokens AS "inputTokens", output_tokens AS "outputTokens", scope_rule AS "scopeRule" FROM question_log WHERE asked_at >= now() - interval '13 weeks' ORDER BY asked_at DESC LIMIT 5000) recent ORDER BY "askedAt"`,
        )
      : { rows: [] };
  return { records: records.rows, questions: questions.rows, user };
}
export async function scopedRecord(user: CurrentUser, id: string) {
  const {
    rows: [record],
  } = await database().query(
    `SELECT ${visibleFields(user)} FROM incident_records WHERE id=$1 AND ($2::boolean OR created_by=$3)`,
    [id, user.role === "admin", user.id],
  );
  if (!record) throw new HttpError("Report not found.", 404);
  return record;
}
// A generous ceiling on new reports from one account in an hour, like the 60
// questions an hour of the assistant. Before this, one account (or a
// taken-over session) could script thousands of saves that nothing could
// remove, each one queueing behind the same lock. Repeats of a request that
// was already saved still get their reference.
export const REPORTS_PER_HOUR = 30;
export async function createRecords(
  user: CurrentUser,
  items: NewIncident[],
  requestId: string,
  isImport = false,
  allowDuplicates = false,
) {
  const hash = createHash("sha256")
    .update(JSON.stringify({ items, isImport, allowDuplicates }))
    .digest("hex");
  return transaction(database(), async (client) => {
    await activeActor(client, user, isImport);
    await client.query("SELECT pg_advisory_xact_lock(5563, 2)");
    const {
      rows: [existing],
    } = await client.query(
      "SELECT requested_by,payload_hash,record_ids,duplicate_count FROM record_batches WHERE id=$1",
      [requestId],
    );
    if (existing) {
      if (existing.requested_by !== user.id || existing.payload_hash !== hash)
        throw new HttpError(
          "This request identifier cannot be reused for this operation.",
          409,
        );
      return {
        ids: existing.record_ids as string[],
        duplicateCount: existing.duplicate_count as number,
      };
    }
    if (!isImport) {
      // Counted from the audit log, where each saved report is one
      // "report.created" row (a Safety manager's import is not one).
      const { rows } = await client.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM audit_log WHERE actor_id = $1 AND action = 'report.created' AND occurred_at > now() - interval '1 hour'",
        [user.id],
      );
      if ((rows[0]?.n ?? 0) >= REPORTS_PER_HOUR)
        throw new HttpError(
          `This account has saved ${REPORTS_PER_HOUR} reports in the last hour, which is the most one account can save in that time. Your entries are still here; please wait a few minutes and save again.`,
          429,
        );
    }
    let records = items;
    let duplicateCount = 0;
    if (isImport && !allowDuplicates) {
      // efficiency-401: read only the rows that could match (same event date)
      // and only the fields the duplicate check compares, so the lock that
      // single reports also wait on is held for as short a time as possible.
      const dates = [...new Set(items.map((item) => item.eventDate))];
      const candidates = await client.query<NewIncident>(
        `SELECT ${formFields} FROM incident_records WHERE event_date = ANY($1::date[])`,
        [dates],
      );
      const plan = planImport(items, candidates.rows);
      records = plan.records;
      duplicateCount = plan.duplicateCount;
    }
    const result = records.length
      ? await client.query<{ id: string }>(
          `INSERT INTO incident_records (event_date,event_time,location,building_name,shift,event_type,severity,days_away,equipment,description,immediate_action,reporter_name,reporter_email,created_by)
      SELECT "eventDate"::date,"eventTime",location,"buildingName",shift,"eventType",severity,"daysAway",equipment,description,"immediateAction","reporterName","reporterEmail",$2
      FROM jsonb_to_recordset($1::jsonb) AS x("eventDate" text,"eventTime" text,location text,"buildingName" text,shift text,"eventType" text,severity text,"daysAway" integer,equipment text,description text,"immediateAction" text,"reporterName" text,"reporterEmail" text) RETURNING id`,
          [JSON.stringify(records), user.id],
        )
      : { rows: [] };
    const ids = result.rows.map((r) => r.id);
    await client.query(
      "INSERT INTO record_batches(id,payload_hash,record_ids,requested_by,duplicate_count) VALUES($1,$2,$3,$4,$5)",
      [requestId, hash, ids, user.id, duplicateCount],
    );
    // A single new report is named in the audit row, so the audit screen
    // shows which report each account filed.
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,$2,$3,$4)",
      [
        user.id,
        isImport ? "reports.imported" : "report.created",
        !isImport && ids.length === 1 ? ids[0] : null,
        JSON.stringify({ ids, duplicateCount }),
      ],
    );
    return { ids, duplicateCount };
  });
}
export async function updateStatus(
  user: CurrentUser,
  id: string,
  status: Status,
  expected: string,
) {
  return transaction(database(), async (client) => {
    await activeActor(client, user, true);
    const {
      rows: [record],
    } = await client.query(
      `UPDATE incident_records SET status=$2,updated_at=now() WHERE id=$1 AND updated_at=$3::timestamptz RETURNING ${fields}`,
      [id, status, expected],
    );
    if (!record) {
      // wiring-608: a missing report is 404 (as GET answers), not "refresh and retry".
      const exists = await client.query(
        "SELECT 1 FROM incident_records WHERE id=$1",
        [id],
      );
      if (!exists.rowCount) throw new HttpError("Report not found.", 404);
      throw new HttpError(
        "The report changed or is unavailable. Refresh before trying again.",
        409,
      );
    }
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,'report.status_changed',$2,$3)",
      [user.id, id, JSON.stringify({ status })],
    );
    return record;
  });
}
/** A Safety manager changes another account's role or switches it on or
 *  off. With `expected` (the role and state the page showed), the change is
 *  refused when the account has changed since, so a page left open cannot
 *  undo another manager's change. */
export async function updateAccount(
  actor: CurrentUser,
  id: string,
  role: string,
  active: boolean,
  expected?: { role: string; active: boolean },
) {
  if (actor.id === id)
    throw new HttpError(
      "You cannot change your own role or disable your own account.",
    );
  if (!["user", "admin"].includes(role))
    throw new HttpError("Choose an allowed role.");
  await transaction(database(), async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(5563, 3)");
    await activeActor(client, actor, true);
    const {
      rows: [target],
    } = await client.query(
      'SELECT role,banned FROM "user" WHERE id=$1 FOR UPDATE',
      [id],
    );
    if (!target) throw new HttpError("Account not found.", 404);
    if (
      expected &&
      (target.role !== expected.role ||
        Boolean(target.banned) === expected.active)
    )
      throw new HttpError(
        "The account changed. Refresh before trying again.",
        409,
      );
    // Only an active manager counts: a switched-off manager's account can be
    // changed whatever the count says.
    if (
      target.role === "admin" &&
      !target.banned &&
      (role !== "admin" || !active)
    ) {
      const count = await client.query(
        "SELECT count(*)::int AS n FROM \"user\" WHERE role='admin' AND COALESCE(banned,false)=false",
      );
      if (count.rows[0].n <= 1)
        throw new HttpError(
          "At least one active administrator must remain.",
          409,
        );
    }
    await client.query(
      'UPDATE "user" SET role=$2,banned=$3,"banReason"=$4,"banExpires"=NULL,"updatedAt"=now() WHERE id=$1',
      [
        id,
        role,
        !active,
        active ? null : "Account disabled by an administrator.",
      ],
    );
    await client.query('DELETE FROM "session" WHERE "userId"=$1', [id]);
    await client.query(
      "DELETE FROM account_recovery WHERE user_id=$1 AND used_at IS NULL",
      [id],
    );
    // A manager who is switched off or made an Employee can no longer set a
    // password through a link they issued.
    if (role !== "admin" || !active)
      await client.query(
        "DELETE FROM account_recovery WHERE issued_by=$1 AND used_at IS NULL",
        [id],
      );
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,'account.access_changed',$2,$3)",
      [actor.id, id, JSON.stringify({ role, active })],
    );
  });
}
export async function logExport(
  user: CurrentUser,
  count: number,
  from: "records" | "reports",
) {
  return transaction(database(), async (client) => {
    await activeActor(client, user);
    await client.query(
      "INSERT INTO audit_log(actor_id,action,details) VALUES($1,'records.exported',$2)",
      [user.id, JSON.stringify({ count, from })],
    );
  });
}
