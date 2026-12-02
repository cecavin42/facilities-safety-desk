// Written by Claude (big run, Nov 30, 2026). Finding robustness-109.
// A spreadsheet that keeps an emptied column writes a trailing comma on every
// line. The import refused the whole file with "Unrecognized columns: ." (a
// message that names nothing). An empty-named column with no data under it is
// now ignored; one that holds data is still refused, and named by position.
// Invented fixtures only (Northfield, 555-01xx).
import test from "node:test";
import assert from "node:assert/strict";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { CSV_HEADER } from "../../../src/lib/export";
import { toCsv } from "../../../src/lib/csv";

const localDate = () => new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
function row(fields: Record<string, string> = {}) {
  const all: Record<string, string> = {
    eventDate: localDate(),
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Injury",
    severity: "First aid only",
    daysAway: "",
    equipment: "Forklift",
    description: "A worker at Northfield strained a wrist; supervisor reached at 555-0100.",
    immediateAction: "",
    reporterName: "Pat Northfield",
    reporterEmail: "pat@northfield.test",
    ...fields,
  };
  return CSV_HEADER.map((c) => all[c]);
}

test("[robustness-109] a trailing comma on every line imports the rows", () => {
  const csv = toCsv([...CSV_HEADER, ""], [[...row(), ""], [...row({ shift: "Night" }), ""]]);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(checked.error, undefined);
  assert.equal(checked.bad.length, 0, JSON.stringify(checked.bad));
  assert.equal(checked.good.length, 2);
  assert.ok(!(checked.ignoredColumns ?? []).includes(""));
});

test("[robustness-109] an empty-named column that holds data is refused and named by position", () => {
  const csv = toCsv([...CSV_HEADER, ""], [[...row(), ""], [...row(), "555-0101"]]);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(checked.good.length, 0);
  assert.match(checked.error!, /an unnamed column \(column 14\)/);
  assert.doesNotMatch(checked.error!, /Unrecognized columns: \./);
});

test("[robustness-109 guard] a named unknown column is still refused", () => {
  const csv = toCsv([...CSV_HEADER, "notes"], [[...row(), ""]]);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.match(checked.error!, /Unrecognized columns: notes\./);
});

test("[robustness-109 guard] a row with an extra cell beyond the header is still a row to correct", () => {
  const csv = toCsv([...CSV_HEADER], [[...row(), "unexpected"]]);
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(checked.good.length, 0);
  assert.match(checked.bad[0].reasons[0], /columns/);
});
