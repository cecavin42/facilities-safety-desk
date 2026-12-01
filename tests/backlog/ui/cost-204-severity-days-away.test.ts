// Written by Claude (big run, fix-cost-204, Nov 30, 2026). Finding cost-204:
// Safety insights never showed severity or days away from work. Invented
// fixtures only (Northfield, 555-01xx, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { costMeasures } from "../../../src/lib/analytics";
import { SEVERITIES, type IncidentRecord } from "../../../src/lib/options";

const reportsPage = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
  "utf8",
);

function record(over: Partial<IncidentRecord>): IncidentRecord {
  return {
    id: "northfield-1",
    createdAt: "1979-03-02T12:00:00Z",
    status: "Open",
    eventDate: "1979-03-01",
    eventTime: "09:00",
    location: "Warehouse" as IncidentRecord["location"],
    buildingName: "Northfield Annex",
    shift: "Day" as IncidentRecord["shift"],
    eventType: "Injury",
    severity: "First aid only",
    daysAway: null,
    equipment: "Forklift",
    description: "Invented Northfield test record.",
    immediateAction: "Called 555-0142.",
    reporterName: "Northfield Tester",
    reporterEmail: "tester@northfield.example",
    ...over,
  };
}

const rows = [
  record({ id: "n1", severity: "Days away from work", daysAway: 10 }),
  record({ id: "n2", severity: "Days away from work", daysAway: 40, eventDate: "1979-04-12" }),
  record({ id: "n3", severity: "First aid only" }),
];

test("[cost-204] the cost measures add up days away and count each severity", () => {
  const m = costMeasures(rows);
  assert.equal(m.daysAway, 50);
  assert.equal(m.lostTimeCases, 2);
  assert.equal(m.daysAwayIn("1979-03"), 10);
  assert.equal(m.daysAwayIn("1979-04"), 40);
  assert.equal(m.daysAwayIn("1979-05"), 0);
  // Guard: every severity is listed, in the form's own order (scale order).
  assert.deepEqual(m.bySeverity.map((s) => s.label), [...SEVERITIES]);
  assert.equal(m.bySeverity.find((s) => s.label === "Days away from work")?.value, 2);
  assert.equal(m.bySeverity.find((s) => s.label === "First aid only")?.value, 1);
  assert.equal(m.bySeverity.reduce((a, s) => a + s.value, 0), rows.length);
});

test("[cost-204] no records gives zeros, not an error", () => {
  const m = costMeasures([]);
  assert.equal(m.daysAway, 0);
  assert.equal(m.lostTimeCases, 0);
});

test("[cost-204] Safety insights shows the days-away tile, a severity breakdown and the monthly days away (source check)", () => {
  assert.match(reportsPage, /costMeasures\(rows\)/, "computed from the same filtered rows");
  assert.match(reportsPage, /"Days away from work \(total\)"/);
  assert.match(reportsPage, /title="How serious"/);
  assert.match(reportsPage, /<HorizontalBars data=\{cost\.bySeverity\} \/>/);
  assert.match(reportsPage, /cost\.daysAwayIn\(/);
});

test("[cost-204] Export summary carries days away and lost-time cases (source check)", () => {
  assert.match(reportsPage, /\["Days away from work \(total\)", cost\.daysAway\]/);
  assert.match(reportsPage, /\["Lost-time cases \(days away from work\)", cost\.lostTimeCases\]/);
});

test("[cost-204] guards: the existing tiles, the three tables and the severity CSV rows stay", () => {
  for (const label of ["Matching records", "Injuries", "Near misses", "Open or under review"])
    assert.ok(reportsPage.includes(`"${label}"`), label);
  assert.equal((reportsPage.match(/<DataTable\b/g) ?? []).length, 3);
  assert.match(reportsPage, /`Severity: \$\{r\.label\}`/);
});
