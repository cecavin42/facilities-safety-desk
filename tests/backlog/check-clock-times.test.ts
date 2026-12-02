// Written by Claude (big run, Nov 30, 2026). Finding answers-210.
// A clock time on the hour may be written "2 p.m." or "2:00 p.m.". A reply
// that writes it one way against a passage that writes it the other way is
// still supported. A time with minutes ("2:30") stays exact, and a different
// hour still fails.
// Made-up text only ("Northfield College").
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (text: string): WriterPassage[] => [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Front Desk Hours",
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 1979",
    label: "page 1",
    text,
    upload: true,
  },
];
const reasonOf = (passageText: string, body: string, notCovered = "") => {
  const r = checkReply(
    JSON.stringify({
      supported: "full",
      points: [{ heading: "Front desk", text: body, cites: ["P1"] }],
      not_covered: notCovered,
    }),
    "When does the front desk close?",
    passage(passageText),
  );
  return r.ok ? "ok" : r.reason;
};

const COLON = "The front desk is open 7:00 a.m. to 2:00 p.m. Call 555-0142.";
const PLAIN = "The front desk is open 7 a.m. to 2 p.m. Call 555-0142.";

test("[answers-210] an hour written without :00 matches a passage that has it", () => {
  assert.equal(reasonOf(COLON, "The desk closes at 2 p.m."), "ok");
  assert.equal(reasonOf(COLON, "It is open from 7 a.m. to 2 p.m."), "ok");
});

test("[answers-210] an hour written with :00 matches a passage that leaves it out", () => {
  assert.equal(reasonOf(PLAIN, "The desk closes at 2:00 p.m."), "ok");
  assert.equal(reasonOf(PLAIN, "It is open 7:00 a.m. to 2:00 p.m."), "ok");
});

test("[answers-210 guard] a different hour or added minutes still fail", () => {
  assert.equal(reasonOf(COLON, "The desk closes at 6 p.m."), "unsupported-number");
  assert.equal(reasonOf(COLON, "The desk closes at 6:00 p.m."), "unsupported-number");
  assert.equal(reasonOf(COLON, "The desk closes at 2:30 p.m."), "unsupported-number");
  assert.equal(reasonOf(PLAIN, "The desk closes at 2:30 p.m."), "unsupported-number");
  assert.equal(reasonOf("The desk closes at 2:30 p.m.", "The desk closes at 2 p.m."), "unsupported-number");
  assert.equal(reasonOf("The desk closes at 2:30 p.m.", "The desk closes at 2:30 p.m."), "ok");
});

test("[answers-210 guard] phone numbers and the not-covered note are unchanged", () => {
  assert.equal(reasonOf(COLON, "Call 555-0142 before 2 p.m."), "ok");
  assert.equal(reasonOf(COLON, "Call 555-0199 before 2 p.m."), "unsupported-number");
  assert.equal(reasonOf(COLON, "The desk closes at 2 p.m.", "Weekend hours are not given; call 555-0142."), "unsupported-number");
  assert.equal(reasonOf(COLON, "The desk closes at 2 p.m.", "Hours after 9:00 p.m. are not given."), "unsupported-number");
});
