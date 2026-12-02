// Written by Claude (big run, task fix-efficiency-401, Nov 30, 2026).
// Finding efficiency-401: every import read the whole incident table, all
// columns, while holding the lock that every new report also waits on.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CurrentUser } from "../../src/lib/access";
import { createRecords } from "../../src/lib/authorized-data";
import type { NewIncident } from "../../src/lib/data-types";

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
  const pool = { query, connect: async () => ({ query, release() {} }) };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = pool;
  return calls;
}

const manager: CurrentUser = {
  id: "manager-1979",
  name: "Morgan Manager",
  email: "morgan@northfield.example",
  role: "admin",
};
const report = (eventDate: string, description: string): NewIncident => ({
  eventDate,
  eventTime: "09:15",
  location: "Inside a campus building",
  buildingName: "Northfield Hall",
  shift: "Day",
  eventType: "Near miss",
  severity: "None",
  daysAway: null,
  equipment: "Ladder",
  description,
  immediateAction: "Called 555-0142 and folded the ladder.",
  reporterName: "Pat Northfield",
  reporterEmail: "pat@northfield.example",
});
const a = report("1979-03-01", "A ladder was left open in Northfield Hall.");
const b = report("1979-03-02", "A spill by the Northfield Hall door.");
const c = report("1979-03-01", "A loose cable in the Northfield Hall lab.");
const existingRow = { ...a, id: "R-1979", createdAt: "1979-03-01", status: "Open" };
const isTableRead = (call: Call) =>
  /^\s*SELECT\b[\s\S]*\bFROM incident_records\b/.test(call.text);

test("[efficiency-401] an import reads only the stored reports on the incoming dates", async () => {
  const calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "admin", banned: false }]],
  ]);
  await createRecords(manager, [a, b, c], "7d1f0c2e-1979-4b1a-9c55-0155501421aa", true);
  const reads = calls.filter(isTableRead);
  assert.equal(reads.length, 1);
  const [read] = reads;
  assert.match(read.text, /\bWHERE\b[\s\S]*event_date/, "the read is limited by event date");
  const dates = (read.values[0] as string[]).slice().sort();
  assert.deepEqual(dates, ["1979-03-01", "1979-03-02"]);
  // Only the fields the duplicate check compares, not the whole row.
  assert.doesNotMatch(read.text, /\bstatus\b|created_at|updated_at|\bid\b/);
});

test("[efficiency-401 guard] a stored duplicate is still skipped and the rest are added", async () => {
  const calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "admin", banned: false }]],
    [/FROM incident_records/, [existingRow]],
    [/INSERT INTO incident_records/, [{ id: "R-2" }, { id: "R-3" }]],
  ]);
  const result = await createRecords(
    manager,
    [{ ...a, description: `  ${a.description} ` }, b, c, c],
    "7d1f0c2e-1979-4b1a-9c55-0155501421ab",
    true,
  );
  assert.equal(result.duplicateCount, 2, "one stored duplicate, one in-file duplicate");
  const insert = calls.find((x) => /INSERT INTO incident_records/.test(x.text))!;
  const sent = JSON.parse(String(insert.values[0])) as NewIncident[];
  assert.deepEqual(sent.map((r) => r.description), [b.description, c.description]);
});

test("[efficiency-401 guard] the lock is taken before the read; single reports and allowDuplicates do not read the table", async () => {
  let calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "admin", banned: false }]],
  ]);
  await createRecords(manager, [a], "7d1f0c2e-1979-4b1a-9c55-0155501421ac", true);
  const lock = calls.findIndex((x) => /pg_advisory_xact_lock\(5563, 2\)/.test(x.text));
  const read = calls.findIndex(isTableRead);
  assert.ok(lock >= 0 && read > lock, "lock first, then the read");

  calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "user", banned: false }]],
  ]);
  await createRecords(manager, [a], "7d1f0c2e-1979-4b1a-9c55-0155501421ad");
  assert.equal(calls.filter(isTableRead).length, 0);
  assert.ok(calls.some((x) => /pg_advisory_xact_lock\(5563, 2\)/.test(x.text)));

  calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "admin", banned: false }]],
  ]);
  await createRecords(manager, [a, a], "7d1f0c2e-1979-4b1a-9c55-0155501421ae", true, true);
  assert.equal(calls.filter(isTableRead).length, 0);
});
