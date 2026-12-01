// Written by Claude (big run, fix-ux-301, Nov 30, 2026). Finding: ux-301.
// Changing the event type to Near miss or Unsafe condition replaced a chosen
// severity with None, and nothing brought it back when the type changed back.
// A keyboard user arrowing a closed select from Injury to Property damage
// passes Near miss, so Hospitalization was silently saved as None.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { changeEventType } from "../../src/lib/event-severity";
import { validateReport } from "../../src/lib/validation";
import type { ReportInput } from "../../src/lib/options";

const base: ReportInput = {
  buildingName: "Northfield Hall",
  reporterName: "Northfield Fixture",
  description: "Fixture report from the 1979 drill at Northfield Hall stairs, call 555-0101.",
  eventType: "Injury",
  severity: "Hospitalization",
};

test("[ux-301] Injury + Hospitalization -> Near miss -> Injury keeps Hospitalization", () => {
  let step = changeEventType(base, "Near miss", "");
  assert.equal(step.values.severity, "None", "a near miss still uses None");
  step = changeEventType(step.values, "Injury", step.kept);
  assert.equal(step.values.severity, "Hospitalization");
  assert.equal(step.kept, "");
});

test("[ux-301] arrowing Injury -> Near miss -> Property damage keeps Days away and its days", () => {
  const start = { ...base, severity: "Days away from work", daysAway: "3" };
  let step = changeEventType(start, "Near miss", "");
  step = changeEventType(step.values, "Property damage", step.kept);
  assert.equal(step.values.severity, "Days away from work");
  assert.equal(step.values.daysAway, "3");
});

// Guards: what must not change.
test("[ux-301] guard: Near miss and Unsafe condition still set None, and validation still requires it", () => {
  for (const type of ["Near miss", "Unsafe condition"]) {
    const step = changeEventType(base, type, "");
    assert.equal(step.values.eventType, type);
    assert.equal(step.values.severity, "None");
    assert.equal(step.kept, "Hospitalization");
  }
  const bad = validateReport({ ...base, eventType: "Near miss", severity: "Minor" });
  assert.equal(bad.ok, false);
});

test("[ux-301] guard: an empty severity is not invented, and None picked by the user is not replaced", () => {
  const empty = changeEventType({ ...base, severity: "" }, "Injury", "");
  assert.equal(empty.values.severity, "");
  const noneStep = changeEventType({ ...base, severity: "None" }, "Near miss", "");
  assert.equal(noneStep.kept, "");
  assert.equal(changeEventType(noneStep.values, "Injury", noneStep.kept).values.severity, "None");
});

test("[ux-301] the form uses changeEventType and forgets the kept severity when severity is picked", () => {
  const form = readFileSync(
    path.join(__dirname, "..", "..", "src", "components", "IncidentReportForm.tsx"),
    "utf8",
  );
  assert.match(form, /changeEventType\(/);
  assert.doesNotMatch(form, /\?\s*\{\s*severity:\s*"None"\s*\}/, "the old unconditional overwrite is still there");
  assert.match(form, /name === "severity"[\s\S]{0,80}keptSeverity\.current = ""/);
});
