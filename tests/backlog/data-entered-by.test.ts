// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-data-entered-by.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CurrentUser } from "../../src/lib/access";
import {
  createRecords,
  scopedData,
  scopedRecord,
} from "../../src/lib/authorized-data";
import { recordsToCsv } from "../../src/lib/export";
import { checkIncidentCsv } from "../../src/lib/incident-import";
import { seedRecords } from "../../src/lib/seed";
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
  const pool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = pool;
  return calls;
}

const manager: CurrentUser = {
  id: "manager-1",
  name: "Morgan Manager",
  email: "morgan@northfield.example",
  role: "admin",
};
const employee: CurrentUser = {
  id: "employee-a",
  name: "Alex Employee",
  email: "alex@northfield.example",
  role: "user",
};

test("[rec-04] a Safety manager's register names the account that filed each report", async () => {
  const calls = standIn();
  await scopedData(manager);
  const records = calls.find((c) => /FROM incident_records/.test(c.text))!;
  assert.match(records.text, /AS "enteredBy"/);
  // Taken from the account table by the record's own created_by, not typed.
  assert.match(records.text, /FROM "user"[^)]*incident_records\.created_by/);
});

test("[rec-04] a Safety manager's single report names the filing account too", async () => {
  const calls = standIn([[/FROM incident_records/, [{ id: "R-7" }]]]);
  await scopedRecord(manager, "R-7");
  assert.match(calls[0].text, /AS "enteredBy"/);
});

test("[rec-04 guard] an Employee's own register is unchanged: no account column", async () => {
  const calls = standIn();
  await scopedData(employee);
  await scopedRecord(employee, "R-7").catch(() => {});
  for (const call of calls) assert.doesNotMatch(call.text, /enteredBy/);
});

test("[rec-04] a new report's audit row names the report it created", async () => {
  const report: NewIncident = {
    eventDate: "2026-11-02",
    eventTime: "09:15",
    location: "Inside a campus building",
    buildingName: "Example Hall",
    shift: "Day",
    eventType: "Near miss",
    severity: "None",
    daysAway: null,
    equipment: "Ladder",
    description: "A ladder was left open across the corridor of Example Hall.",
    immediateAction: "Ladder folded and stored.",
    reporterName: "Someone Else",
    reporterEmail: "someone.else@northfield.example",
  };
  const calls = standIn([
    [/SELECT role, banned FROM "user"/, [{ role: "user", banned: false }]],
    [/INSERT INTO incident_records/, [{ id: "R-42" }]],
  ]);
  const result = await createRecords(
    employee,
    [report],
    "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
  );
  assert.deepEqual(result.ids, ["R-42"]);
  const audit = calls.find((c) => /INSERT INTO audit_log/.test(c.text))!;
  assert.ok(audit.values.includes("R-42"), "the audit row carries R-42");
  // The typed reporter fields are kept as typed.
  const insert = calls.find((c) => /INSERT INTO incident_records/.test(c.text))!;
  assert.match(String(insert.values[0]), /someone\.else@northfield\.example/);
  assert.equal(insert.values[1], "employee-a");
});

test("[rec-04] the export carries the filing account, and that file can be read back", () => {
  const [record] = seedRecords(new Date("2026-11-03T12:00:00Z"));
  // (Round 2: built apart so that the live record type, which has no
  // enteredBy yet, accepts it; nothing changes at run time.)
  const withEnteredBy = { ...record, enteredBy: "Alex Employee (alex@northfield.example)" };
  const csv = recordsToCsv([withEnteredBy]);
  assert.match(csv.split(/\r?\n/)[0], /enteredBy/);
  assert.match(csv, /Alex Employee \(alex@northfield\.example\)/);
  const checked = checkIncidentCsv("export.csv", csv);
  assert.equal(checked.error, undefined);
  assert.equal(checked.good.length, 1);
  assert.ok(checked.ignoredColumns?.includes("enteredBy"));
  // An export without that column (an Employee's) has the same columns as before.
  assert.doesNotMatch(recordsToCsv([record]).split(/\r?\n/)[0], /enteredBy/);
});
