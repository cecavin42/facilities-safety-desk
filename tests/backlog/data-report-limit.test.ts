// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-data-report-limit.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-14. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// records#15: one signed-in account could create any number of reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { CurrentUser } from "../../src/lib/access";
import * as authorizedData from "../../src/lib/authorized-data";
import { laterExport } from "./_later";
import { HttpError } from "../../src/lib/server-access";
import type { NewIncident } from "../../src/lib/data-types";

// Round 2 (Claude, Nov 29, 2026): the repair adds the export
// REPORTS_PER_HOUR; until then it reads as undefined (see _later.ts).
const { createRecords } = authorizedData;
const REPORTS_PER_HOUR = laterExport<number>(authorizedData, "REPORTS_PER_HOUR");

// A stand-in for the database: every statement is written down and answered
// by the first rule whose pattern matches it.
type Call = { text: string; values: unknown[] };
function standIn(rules: [RegExp, unknown[]][] = []) {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    calls.push({ text, values });
    const rule = rules.find(([pattern]) => pattern.test(text));
    return { rows: rule ? rule[1] : [], rowCount: rule ? rule[1].length : 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  return calls;
}

const employee: CurrentUser = {
  id: "employee-a",
  name: "Alex Employee",
  email: "alex@northfield.example",
  role: "user",
};
const manager: CurrentUser = { ...employee, id: "manager-1", role: "admin" };
const report: NewIncident = {
  eventDate: "1979-11-02",
  eventTime: "09:15",
  location: "Inside a campus building",
  buildingName: "Northfield Hall",
  shift: "Day",
  eventType: "Near miss",
  severity: "None",
  daysAway: null,
  equipment: "Ladder",
  description: "A ladder was left open across the corridor of Northfield Hall.",
  immediateAction: "Ladder folded and stored.",
  reporterName: "Alex Employee",
  reporterEmail: "alex@northfield.example",
};
const active = (role: string): [RegExp, unknown[]] => [
  /SELECT role, banned FROM "user"/,
  [{ role, banned: false }],
];
const saved = (n: number): [RegExp, unknown[]] => [/FROM audit_log/, [{ n }]];
const inserted: [RegExp, unknown[]] = [/INSERT INTO incident_records/, [{ id: "R-42" }]];

test("[rec-14] the save after 30 in an hour by one account is refused with 429", async () => {
  assert.equal(REPORTS_PER_HOUR, 30);
  const calls = standIn([active("user"), saved(REPORTS_PER_HOUR), inserted]);
  await assert.rejects(
    createRecords(employee, [report], "1b4e28ba-2fa1-41d2-883f-0016d3cca427"),
    (error: unknown) => {
      assert.ok(error instanceof HttpError);
      assert.equal(error.status, 429);
      assert.match(error.message, /30 reports in the last hour/);
      assert.match(error.message, /again/);
      assert.doesNotMatch(error.message, /abuse|spam|blocked|violation/i);
      return true;
    },
  );
  assert.ok(!calls.some((c) => /INSERT INTO incident_records/.test(c.text)));
  // The count is this account's own new reports of the last hour.
  const count = calls.find((c) => /FROM audit_log/.test(c.text))!;
  assert.deepEqual(count.values, ["employee-a"]);
  assert.match(count.text, /action\s*=\s*'report\.created'/);
  assert.match(count.text, /interval '1 hour'/);
});

test("[rec-14 guard] below the ceiling a report is saved", async () => {
  standIn([active("user"), saved(REPORTS_PER_HOUR - 1), inserted]);
  const result = await createRecords(
    employee,
    [report],
    "1b4e28ba-2fa1-41d2-883f-0016d3cca428",
  );
  assert.deepEqual(result.ids, ["R-42"]);
});

test("[rec-14 guard] a repeated request that was already saved still gets its reference at the ceiling", async () => {
  const hash = createHash("sha256")
    .update(JSON.stringify({ items: [report], isImport: false, allowDuplicates: false }))
    .digest("hex");
  const calls = standIn([
    active("user"),
    saved(REPORTS_PER_HOUR),
    [/FROM record_batches/, [{ requested_by: "employee-a", payload_hash: hash, record_ids: ["R-1"], duplicate_count: 0 }]],
  ]);
  const result = await createRecords(
    employee,
    [report],
    "1b4e28ba-2fa1-41d2-883f-0016d3cca429",
  );
  assert.deepEqual(result.ids, ["R-1"]);
  assert.ok(!calls.some((c) => /INSERT INTO incident_records/.test(c.text)));
});

test("[rec-14 guard] a Safety manager's CSV import is not counted against the ceiling", async () => {
  const calls = standIn([active("admin"), saved(REPORTS_PER_HOUR), inserted]);
  const result = await createRecords(
    manager,
    [report],
    "1b4e28ba-2fa1-41d2-883f-0016d3cca42a",
    true,
    true,
  );
  assert.deepEqual(result.ids, ["R-42"]);
  assert.ok(!calls.some((c) => /FROM audit_log/.test(c.text)));
});
