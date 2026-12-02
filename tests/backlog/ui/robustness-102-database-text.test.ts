// Written by Claude (big run, fix-robustness-102, Nov 30, 2026). Finding
// robustness-102, backlog row rec-06. Every text is made up (Northfield,
// 555-01xx, 1979). The database counts length() in characters (code points)
// and refuses NUL; the app's rules must refuse the same text, so the person
// sees a field message instead of "The service is unavailable... Please retry"
// and one odd cell cannot fail a whole import. Tests marked [guard] pass before
// the fix and must keep passing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateReport } from "../../../src/lib/validation";
import type { ReportInput } from "../../../src/lib/options";

const TODAY = "1979-06-20";
const report: ReportInput = {
  eventDate: "1979-06-18",
  eventTime: "07:45",
  location: "Loading dock",
  buildingName: "",
  shift: "Day",
  eventType: "Near miss",
  severity: "None",
  daysAway: "",
  equipment: "Forklift",
  description: "Made-up Northfield example: a cart rolled into the dock door (call 555-0142).",
  immediateAction: "Cart chocked and area cleared.",
  reporterName: "Northfield Tester",
  reporterEmail: "tester@northfield.example",
};
const errorsOf = (changes: Partial<ReportInput>) => {
  const result = validateReport({ ...report, ...changes }, TODAY);
  return result.ok ? {} : result.errors;
};
const EMOJI = String.fromCodePoint(0x1f69a); // one character to the database, two UTF-16 units

test("[robustness-102] a description of 10 emoji is 10 characters, under the 20-character minimum", () => {
  assert.match(errorsOf({ description: EMOJI.repeat(10) }).description ?? "", /20 to 2,000 characters/);
});

test("[robustness-102] a reporter name of one emoji is 1 character, under the 2-character minimum", () => {
  assert.match(errorsOf({ reporterName: EMOJI }).reporterName ?? "", /2 to 80 characters/);
});

test("[robustness-102] a description holding NUL characters is refused, since the database cannot store NUL", () => {
  const errors = errorsOf({ description: "Northfield dock note " + "\u0000".repeat(20) + " end." });
  assert.match(errors.description ?? "", /cannot be saved/);
});

test("[robustness-102 guard] the plain Northfield report is accepted", () => {
  assert.deepEqual(errorsOf({}), {});
});

test("[robustness-102 guard] tabs and line breaks stay allowed in a description", () => {
  assert.deepEqual(errorsOf({ description: "Northfield, 1979: first line.\r\nSecond line,\twith a tab." }), {});
});

test("[robustness-102] 2,000 characters with a few emoji among them are within the rule", () => {
  assert.deepEqual(errorsOf({ description: EMOJI.repeat(5) + "x".repeat(1995) }), {});
});

test("[robustness-102 guard] upper limits still hold", () => {
  assert.match(errorsOf({ description: "x".repeat(2001) }).description ?? "", /20 to 2,000 characters/);
  assert.match(errorsOf({ reporterName: "N".repeat(81) }).reporterName ?? "", /2 to 80 characters/);
  assert.match(errorsOf({ immediateAction: "y".repeat(1001) }).immediateAction ?? "", /1,000 characters or fewer/);
});
