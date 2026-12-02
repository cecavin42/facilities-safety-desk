// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-csv-roundtrip.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-11. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// records#11, tests-docs#10, lens-reliability#10: the export puts an
// apostrophe before a cell that starts with = + - or @ so that a spreadsheet
// does not run it as a formula. The import kept that apostrophe, so importing
// the app's own export changed "- pallet fell" into "'- pallet fell" and saved
// the record a second time. The import now takes off exactly the apostrophe
// the export added; the export still protects spreadsheets.
import test from "node:test";
import assert from "node:assert/strict";
import { checkIncidentCsv, planImport } from "../../../src/lib/incident-import";
import { recordsToCsv } from "../../../src/lib/export";
import { parseCsv } from "../../../src/lib/csv";
// (Task 06: the live code has no app-time module; a date 20 days back stands in for today.)
const localDate = () => new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
import type { IncidentRecord } from "../../../src/lib/options";

function daysAgo(n: number) {
  const day = new Date(`${localDate()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - n);
  return day.toISOString().slice(0, 10);
}
function record(id: string, fields: Partial<IncidentRecord>): IncidentRecord {
  return {
    id,
    createdAt: "2026-11-01T10:00:00.000Z",
    status: "Open",
    eventDate: daysAgo(5),
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Near miss",
    severity: "None",
    daysAway: null,
    equipment: "Forklift",
    description: "A pallet slid off the forks near Example Hall.",
    immediateAction: "",
    reporterName: "Pat Example",
    reporterEmail: "pat@example.test",
    ...fields,
  };
}
const records = [
  record("R-1", { description: "- pallet fell from the top rack\n- nobody hurt" }),
  record("R-2", { description: "@ loading dock: a forklift reversed without a spotter", immediateAction: "+ Dock closed for ten minutes." }),
  record("R-3", { description: "=5 degrees in the freezer aisle, floor iced over", reporterName: "-Lee Example" }),
  record("R-4", { description: "'- typed with an apostrophe in front, on purpose" }),
  record("R-5", { description: "'Quoted' start of a plain description, no formula." }),
  record("R-6", { description: "An ordinary description with no special start." }),
];

test("[rec-11] importing the app's own export changes no text", () => {
  const checked = checkIncidentCsv("export.csv", recordsToCsv(records));
  assert.equal(checked.bad.length, 0, JSON.stringify(checked.bad));
  assert.deepEqual(
    checked.good.map((r) => [r.description, r.immediateAction, r.reporterName]),
    records.map((r) => [r.description, r.immediateAction, r.reporterName]),
  );
});

test("[rec-11] importing the app's own export adds no record again", () => {
  const checked = checkIncidentCsv("export.csv", recordsToCsv(records));
  const plan = planImport(checked.good, records);
  assert.equal(plan.duplicateCount, records.length);
  assert.equal(plan.records.length, 0);
});

test("[rec-11 guard] the export still keeps spreadsheets from running a cell as a formula", () => {
  const rows = parseCsv(recordsToCsv(records));
  const description = rows[0].indexOf("description");
  for (const row of rows.slice(1))
    assert.ok(!/^\s*[=+\-@]/.test(row[description]), `unprotected cell: ${row[description]}`);
  assert.equal(rows[1][description], "'- pallet fell from the top rack\n- nobody hurt");
});

test("[rec-11] a hand-made file with an apostrophe before a formula sign is read without it", () => {
  const csv = recordsToCsv([records[5]]).replace(
    "An ordinary description with no special start.",
    "'-3 degrees outside and the ramp was icy all morning.",
  );
  const checked = checkIncidentCsv("hand.csv", csv);
  assert.equal(checked.good[0].description, "-3 degrees outside and the ramp was icy all morning.");
});
