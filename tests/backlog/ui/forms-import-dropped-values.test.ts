// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-import-dropped-values.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-12. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// records#13, tests-docs#11: the import accepted a row with a days-away
// number for a severity other than "Days away from work", or a building name
// for a location other than "Inside a campus building", and stored null or ""
// without a word. The preview said "valid" and the value was gone after the
// import, on a page that promises no data is silently discarded. Such a row
// is now listed under "Rows to correct", naming the field.
import test from "node:test";
import assert from "node:assert/strict";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { CSV_HEADER } from "../../../src/lib/export";
import { toCsv } from "../../../src/lib/csv";
// (Task 06: the live code has no app-time module; a date 20 days back stands in for today.)
const localDate = () => new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);

function daysAgo(n: number) {
  const day = new Date(`${localDate()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - n);
  return day.toISOString().slice(0, 10);
}
function row(fields: Record<string, string>) {
  const all: Record<string, string> = {
    eventDate: daysAgo(5),
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Injury",
    severity: "First aid only",
    daysAway: "",
    equipment: "Forklift",
    description: "A worker strained a wrist lifting a crate at Example Hall.",
    immediateAction: "",
    reporterName: "Pat Example",
    reporterEmail: "pat@example.test",
    ...fields,
  };
  return CSV_HEADER.map((c) => all[c]);
}
const check = (...rows: string[][]) => checkIncidentCsv("log.csv", toCsv(CSV_HEADER, rows));

test("[rec-12] a days-away number the severity does not keep is named, not dropped", () => {
  const checked = check(row({ severity: "Hospitalization", daysAway: "30" }));
  assert.equal(checked.good.length, 0);
  assert.equal(checked.bad.length, 1);
  assert.equal(checked.bad[0].row, 2);
  assert.match(checked.bad[0].reasons.join(" "), /Days away from work/);
  assert.match(checked.bad[0].reasons.join(" "), /30/);
});

test("[rec-12] a building name the location does not keep is named, not dropped", () => {
  const checked = check(row({ location: "Maintenance shop", buildingName: "Example Hall annex" }));
  assert.equal(checked.good.length, 0);
  assert.match(checked.bad[0].reasons.join(" "), /Building name/);
  assert.match(checked.bad[0].reasons.join(" "), /Example Hall annex/);
});

test("[rec-12 guard] rows whose values are all kept still import", () => {
  const checked = check(
    row({ severity: "Days away from work", daysAway: "3" }),
    row({ location: "Inside a campus building", buildingName: "Example Hall" }),
    row({ daysAway: "  ", buildingName: " " }),
  );
  assert.equal(checked.bad.length, 0, JSON.stringify(checked.bad));
  assert.deepEqual(checked.good.map((r) => [r.daysAway, r.buildingName]), [[3, ""], [null, "Example Hall"], [null, ""]]);
});
