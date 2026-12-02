// gate-18: one account can ask only so many questions an hour, because each
// question can be a paid model call. The count is the account's own rows in
// question_log of the last hour. The ceiling is set with
// ASSISTANT_QUESTIONS_PER_HOUR (a whole number of 1 or more); anything else
// keeps the default. Written by Claude (big run, ws3-4, Nov 30, 2026).
import type { Pool } from "pg";
import { transaction } from "./db/repository";
import { HttpError } from "./server-access";

export const DEFAULT_QUESTIONS_PER_HOUR = 60;

export function questionsPerHour(
  value: string | undefined = process.env.ASSISTANT_QUESTIONS_PER_HOUR,
): number {
  const text = (value ?? "").trim();
  if (!/^\d+$/.test(text)) return DEFAULT_QUESTIONS_PER_HOUR;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= 1 ? n : DEFAULT_QUESTIONS_PER_HOUR;
}

type Query = (
  text: string,
  values: unknown[],
) => Promise<{ rows: { n: number | string }[] }>;

function ceilingReached(limit: number) {
  return new HttpError(
    `You have asked ${limit} questions in the last hour, the most one account can ask. Please try again later. In an emergency, call 911.`,
    429,
  );
}

/** Throws a plain 429 when this account has reached its hourly ceiling. */
export async function checkQuestionLimit(
  userId: string,
  query: Query,
  limit = questionsPerHour(),
): Promise<void> {
  const {
    rows: [row],
  } = await query(
    "SELECT count(*)::int AS n FROM question_log WHERE asked_by = $1 AND asked_at > now() - interval '1 hour'",
    [userId],
  );
  if (Number(row?.n ?? 0) >= limit) throw ceilingReached(limit);
}

// gate-18 race (night of Nov 30, 2026): the count above and the question's own
// log row, written after the answer, were two separate steps, so questions
// sent at the same moment were all counted before any was written, and all
// got through (30 of 30 against a ceiling of 5). holdQuestion makes the count
// and the reservation one step: a lock per account, the count of the
// account's questions of the last hour plus its questions still being
// answered, and a new hold, in one transaction. The same 429 as above.
// Written by Claude (limits-under-load, night of Nov 30, 2026).
const HOLD_LOCK = 55630018; // pg_advisory_xact_lock(HOLD_LOCK, hash of the account)

/** Reserves one question under the hourly ceiling; returns the hold's id. */
export async function holdQuestion(
  userId: string,
  pool: Pool,
  limit = questionsPerHour(),
): Promise<string> {
  return transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock($1, hashtext($2))", [
      HOLD_LOCK,
      userId,
    ]);
    // A new statement after the lock: it sees every hold committed before it.
    const {
      rows: [row],
    } = await client.query<{ n: number; hold: string | null }>(
      `WITH expired AS (DELETE FROM question_holds WHERE asked_by = $1 AND held_at <= now() - interval '1 hour'),
      counted AS (SELECT (SELECT count(*) FROM question_log WHERE asked_by = $1 AND asked_at > now() - interval '1 hour')
        + (SELECT count(*) FROM question_holds WHERE asked_by = $1 AND held_at > now() - interval '1 hour') AS n),
      held AS (INSERT INTO question_holds (asked_by) SELECT $1 FROM counted WHERE n < $2 RETURNING id)
      SELECT counted.n::int AS n, (SELECT id FROM held) AS hold FROM counted`,
      [userId, limit],
    );
    // No hold, no question: anything but a new hold is a refusal.
    if (!row?.hold) throw ceilingReached(limit);
    return row.hold;
  });
}

/** Removes a hold once the question is logged or has failed; never throws. */
export async function releaseQuestionHold(
  hold: string | undefined,
  query: (text: string, values: unknown[]) => Promise<unknown>,
): Promise<void> {
  if (!hold) return;
  // If this fails, the hold still counts until its hour is over (the safe side).
  await query("DELETE FROM question_holds WHERE id = $1", [hold]).catch(
    () => {},
  );
}
