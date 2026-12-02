// robustness-104 (backlog rec-12). Written by Claude, Nov 30, 2026.
// A file row with a days-away number for a severity other than "Days away from
// work", or a building name for a location other than "Inside a campus
// building", was counted good and saved without that value, with no word to
// the manager. Such a row must now be listed to correct, naming the value.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { validateReport } from "../../../src/lib/validation";
import { CSV_HEADER } from "../../../src/lib/export";
import { toCsv } from "../../../src/lib/csv";

const recent = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
const base: Record<string, string> = {
  eventDate: recent,
  eventTime: "",
  location: "Loading dock",
  buildingName: "",
  shift: "Day",
  eventType: "Injury",
  severity: "Medical treatment",
  daysAway: "",
  equipment: "Forklift",
  description: "A Northfield worker cut a hand on a 1979 pallet strap; call 555-0142.",
  immediateAction: "",
  reporterName: "Northfield Reporter",
  reporterEmail: "reporter@northfield.test",
};
const row = (fields: Record<string, string>) =>
  CSV_HEADER.map((c) => ({ ...base, ...fields })[c]);
const check = (...rows: string[][]) =>
  checkIncidentCsv("northfield.csv", toCsv(CSV_HEADER, rows));

test("[robustness-104] Medical treatment with days away 5 is listed to correct, not saved without the 5", () => {
  const checked = check(row({ daysAway: "5" }));
  assert.equal(checked.good.length, 0);
  assert.equal(checked.bad.length, 1);
  const reasons = checked.bad[0].reasons.join(" ");
  assert.match(reasons, /Days away from work \(5\)/);
});

test("[robustness-104] Roadway or parking with building Northfield Hall is listed to correct", () => {
  const checked = check(row({ location: "Roadway or parking", buildingName: "Northfield Hall" }));
  assert.equal(checked.good.length, 0);
  assert.match(checked.bad[0].reasons.join(" "), /Building name \(Northfield Hall\)/);
});

test("[robustness-104 guard] other errors and dropped values are listed together", () => {
  const checked = check(row({ daysAway: "5", reporterEmail: "not-an-email" }));
  assert.equal(checked.bad.length, 1);
  const reasons = checked.bad[0].reasons.join(" ");
  assert.match(reasons, /Reporter email/);
  assert.match(reasons, /Days away from work \(5\)/);
});

test("[robustness-104 guard] kept values and blank cells still import", () => {
  const checked = check(
    row({ severity: "Days away from work", daysAway: "5" }),
    row({ location: "Inside a campus building", buildingName: "Northfield Hall" }),
    row({ daysAway: " ", buildingName: "  " }),
  );
  assert.equal(checked.bad.length, 0, JSON.stringify(checked.bad));
  assert.deepEqual(
    checked.good.map((r) => [r.daysAway, r.buildingName]),
    [[5, ""], [null, "Northfield Hall"], [null, ""]],
  );
});

test("[robustness-104 guard] the form's shared rules are unchanged (a hidden stale value is still cleared, not refused)", () => {
  const result = validateReport({ ...base, daysAway: "5", buildingName: "Northfield Hall" });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.record.daysAway, null);
    assert.equal(result.record.buildingName, "");
  }
});
