// Written by Claude (big run, task fix-safety-303, Nov 30, 2026).
// Backlog row: gate-14; finding safety-303.
// The "Not covered" reply of an AI-written answer must end with the emergency
// sentence, like every fixed refusal and both "nothing found" replies.
// Pure tests: a stand-in model, no database, no network. Every text is invented.
import test from "node:test";
import assert from "node:assert/strict";
import { writeFromPassages } from "../../src/lib/assistant/written-answer";
import { EMERGENCY } from "../../src/lib/assistant/answer";
import { CATALOG, INJURY, MOLD, MOLD_QUESTION, fake, passage, point, reply } from "./_writer-fixtures";

const ENDS_WITH_EMERGENCY = /For an immediate emergency, contact emergency services\.$/;
const SENT = [
  passage("P1", MOLD, { id: "nf-mold-1" }),
  passage("P2", INJURY, { id: "nf-injury-1", title: "Northfield Employee Injury Guide", label: "page 4" }),
];
const QUESTION = "How do I report mold, and who restocks the spill kits?";

async function written(value: unknown, question = QUESTION) {
  const { transport } = fake(reply(value));
  const result = await writeFromPassages(question, SENT, CATALOG, transport);
  assert.equal(result.outcome, "written", `not written: ${result.outcome}`);
  return result.answer!;
}

test("[gate-14] a partial AI-written reply ends with the emergency sentence", async () => {
  const answer = await written({
    supported: "partial",
    points: [point("Report suspected mold to Facilities Services.")],
    not_covered: "who restocks the spill kits",
  });
  assert.equal(answer.outcome, "partial");
  assert.match(answer.message, ENDS_WITH_EMERGENCY);
  assert.ok(answer.message.endsWith(EMERGENCY));
});

test("[gate-14] a partial reply with an empty note still ends with the emergency sentence", async () => {
  const answer = await written({
    supported: "partial",
    points: [point("Report suspected mold to Facilities Services.")],
    not_covered: "",
  });
  assert.equal(answer.outcome, "partial");
  assert.match(answer.message, ENDS_WITH_EMERGENCY);
});

test("[gate-14 guard] the note is kept word for word and the message names no phone number", async () => {
  const answer = await written({
    supported: "partial",
    points: [point("Report suspected mold to Facilities Services.")],
    not_covered: "who restocks the spill kits",
  });
  assert.ok(
    answer.message.startsWith("The cited passages answer part of this question. Not covered: who restocks the spill kits"),
    answer.message,
  );
  assert.doesNotMatch(answer.message, /\d{3}-\d{4}|911/);
});

test("[gate-14 guard] a fully supported reply keeps its message", async () => {
  const answer = await written(
    { supported: "full", points: [point("Report suspected mold to Facilities Services.")], not_covered: "" },
    MOLD_QUESTION,
  );
  assert.equal(answer.outcome, "answer");
  assert.equal(answer.message, "Here is what the cited passages say.");
});
