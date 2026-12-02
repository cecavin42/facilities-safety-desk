// Written by Claude (big run task fix-answers-204, Nov 30, 2026).
// Finding answers-204, backlog row check-05: a number a point writes in words
// ("three written warnings", "two hundred years", "one hundred twenty days")
// was not compared with the cited passage. Made-up Northfield text only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (text: string): WriterPassage[] => [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Records and Conduct Guide",
    publisher: "Northfield College (fictional)",
    dated: "Adopted 1979",
    label: "page 8",
    text,
    upload: true,
  },
];
const WARNING = "A first offence gets one written warning. Call 555-0142 with questions.";
const RECORDS = "Inspection records are kept for two years.";
const DAYS = "A complaint is answered within 20 days.";
const HUNDRED = "Training records are kept for two hundred months in the Northfield archive.";

const reasonOf = (text: string, body: string, notCovered = "") => {
  const r = checkReply(
    JSON.stringify({
      supported: "full",
      points: [{ heading: "Northfield rule", text: body, cites: ["P1"] }],
      not_covered: notCovered,
    }),
    "What does the Northfield guide say?",
    passage(text),
  );
  return r.ok ? "ok" : r.reason;
};

test("[answers-204 check-05] a number written in words that the passage does not hold is held back", () => {
  assert.equal(reasonOf(WARNING, "You get three written warnings."), "unsupported-number");
  assert.equal(reasonOf(RECORDS, "Records are kept for two hundred years."), "unsupported-number");
  assert.equal(reasonOf(DAYS, "A complaint is answered within one hundred twenty days."), "unsupported-number");
  assert.equal(reasonOf(RECORDS, "Records are kept for two thousand years."), "unsupported-number");
});

test("[answers-204 guard] numbers in words that the passage holds, and words that state no amount, still pass", () => {
  assert.equal(reasonOf(WARNING, "A first offence gets one written warning."), "ok");
  assert.equal(reasonOf(RECORDS, "Inspection records are kept for two years."), "ok");
  assert.equal(reasonOf(RECORDS, "Inspection records are kept for 2 years."), "ok");
  assert.equal(reasonOf(DAYS, "A complaint is answered within twenty days."), "ok");
  assert.equal(reasonOf(HUNDRED, "Training records are kept for two hundred months."), "ok");
  assert.equal(reasonOf(WARNING, "Call 555-0142; one of the staff answers."), "ok");
  assert.equal(reasonOf(WARNING, "The two documents differ on this."), "ok");
  assert.equal(reasonOf(WARNING, "There is zero tolerance; a first offence gets a written warning."), "ok");
  // Digits are checked as before.
  assert.equal(reasonOf(RECORDS, "Inspection records are kept for 3 years."), "unsupported-number");
  // The note on what is missing keeps its own rule.
  assert.equal(
    reasonOf(WARNING, "A first offence gets one written warning.", "The guide does not say what the three later steps are."),
    "ok",
  );
});
