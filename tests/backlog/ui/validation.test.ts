// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/validation.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-06. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The report rules on text the database would refuse. Before November 26,
// 2026 such text passed the app's own checks and the save then failed with
// "The service is unavailable... Please retry", which no retry could fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateReport } from "../../../src/lib/validation";
import type { ReportInput } from "../../../src/lib/options";

const TODAY = "2026-11-20";
const report: ReportInput = {
  eventDate: "2026-11-18",
  eventTime: "09:00",
  location: "Loading dock",
  buildingName: "",
  shift: "Day",
  eventType: "Near miss",
  severity: "None",
  daysAway: "",
  equipment: "Forklift",
  description: "Made-up example: a pallet slid off the forks while reversing.",
  immediateAction: "Area cleared.",
  reporterName: "Demo Tester",
  reporterEmail: "demo@example.test",
};
const errorsOf = (changes: Partial<ReportInput>) => {
  const result = validateReport({ ...report, ...changes }, TODAY);
  return result.ok ? {} : result.errors;
};

test("[rec-06] a control character in any text field is refused with a plain reason", () => {
  for (const [field, value] of [
    ["description", "A pallet slid off the forks\u0000 while reversing."],
    ["immediateAction", "Area cleared.\u0007"],
    ["reporterName", "Demo\u0000Tester"],
    ["buildingName", "Cedar\u001bHall"],
  ] as const) {
    const errors = errorsOf(
      field === "buildingName"
        ? { location: "Inside a campus building", buildingName: value }
        : { [field]: value },
    );
    assert.match(errors[field] ?? "", /character that cannot be saved/, field);
  }
});

test("[rec-06 guard] line breaks and tabs in a description are fine", () => {
  assert.deepEqual(
    errorsOf({ description: "First line of what happened.\r\nSecond line,\twith a tab." }),
    {},
  );
});

test("[rec-06] lengths are counted the way the database counts them: one character per letter, emoji included", () => {
  // Ten emoji are 20 code units in JavaScript but 10 characters to the
  // database, whose rule is 20 to 2,000 characters.
  const emoji = String.fromCodePoint(0x1f6a7);
  // (Task 06: the quality pass also asks for "(it is 10)"; any refusal that names the rule will do.)
  assert.match(errorsOf({ description: emoji.repeat(10) }).description ?? "", /20 to 2,000 characters/);
  // 2,000 characters with a few emoji among them are within the rule.
  assert.deepEqual(errorsOf({ description: emoji.repeat(5) + "x".repeat(1995) }), {});
  assert.match(errorsOf({ reporterName: emoji }).reporterName ?? "", /2 to 80 characters/);
});
