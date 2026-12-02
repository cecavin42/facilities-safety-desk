// Written by Claude (fix-safety-201, Nov 30, 2026). Finding safety-201.
// The answer check passed a point that reverses a duty, a prohibition or a
// permission in the passage it cites ("Never prop open a fire door" supported
// "Fire doors can be propped open"), and a point that shares no word with the
// passage it cites. Own code, no second model. Made-up text only
// ("Northfield College", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (tag: string, text: string): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title: "Northfield Safety Rules",
  publisher: "Northfield College (fictional)",
  dated: "Adopted May 1, 1979",
  label: "page 1",
  text,
  upload: true,
});

const SENT: WriterPassage[] = [
  passage("P1", "Employees must report every chemical spill to Facilities at 555-0142 within 24 hours."),
  passage("P2", "Do not use water on a sodium fire."),
  passage("P3", "Visitors may not enter the stock room without an escort."),
  passage("P4", "Never prop open a fire door, even during deliveries."),
  passage("P5", "The break room is cleaned every Friday."),
];

const reasonOf = (body: string, cites: string[], question = "What are the rules?") => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Rule", text: body, cites }], not_covered: "" }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[safety-201] a point that reverses the cited rule fails", () => {
  // The permission check (ws3-3b) withholds this one first; either reason holds it back.
  assert.ok(
    ["unsupported-permission", "unsupported-polarity"].includes(
      reasonOf("Fire doors can be propped open during deliveries.", ["P4"]),
    ),
  );
  assert.equal(reasonOf("Employees do not need to report a chemical spill.", ["P1"]), "unsupported-polarity");
  assert.equal(reasonOf("You are not required to report a chemical spill within 24 hours.", ["P1"]), "unsupported-polarity");
  assert.equal(reasonOf("Use water on a sodium fire.", ["P2"]), "unsupported-polarity");
  assert.equal(reasonOf("Water may be used on a sodium fire.", ["P2"]), "unsupported-polarity");
  assert.equal(reasonOf("Visitors may enter the stock room on their own.", ["P3"]), "unsupported-polarity");
  assert.equal(reasonOf("Employees may report a chemical spill to Facilities.", ["P1"]), "unsupported-polarity");
});

test("[safety-201] a point that shares no word with the passage it cites fails", () => {
  assert.equal(reasonOf("Scrub mold off the ceiling tiles with bleach.", ["P5"]), "unrelated-point");
});

test("[safety-201 guard] points that keep the cited rule still pass", () => {
  assert.equal(reasonOf("Report the spill within 24 hours.", ["P1"]), "ok");
  assert.equal(reasonOf("Do not use water on a sodium fire.", ["P2"]), "ok");
  assert.equal(reasonOf("Water must not be used on a sodium fire.", ["P2"]), "ok");
  assert.equal(reasonOf("Keep fire doors closed. Never prop them open, even during deliveries.", ["P4"]), "ok");
  assert.equal(reasonOf("No. Fire doors must never be propped open during deliveries.", ["P4"]), "ok");
  assert.equal(reasonOf("Visitors cannot enter the stock room unless an escort is with them.", ["P3"]), "ok");
  // "may not ... without an escort" is a condition, not a ban to reverse.
  assert.equal(reasonOf("Visitors may enter the stock room with an escort.", ["P3"]), "ok");
  assert.equal(reasonOf("Employees must report every chemical spill to Facilities at 555-0142.", ["P1"]), "ok");
  assert.equal(reasonOf("The break room gets cleaned on Fridays.", ["P5"]), "ok");
  // A "not" that sets the rule against another, or denies a number, does not reverse it.
  assert.equal(reasonOf("Report every chemical spill within 24 hours, not 48 hours.", ["P1"], "Do we have 48 hours to report a spill?"), "ok");
  assert.equal(reasonOf("Employees must report every chemical spill no later than 24 hours after it happens.", ["P1"]), "ok");
  // The number check still comes first.
  assert.equal(reasonOf("Report the spill within 48 hours.", ["P1"]), "unsupported-number");
});
