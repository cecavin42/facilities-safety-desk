// Finding answers-110 (backlog row gate-11). Written by Claude, Nov 30, 2026.
// The records refusal sent people to "Records or Reports" for "the demo's
// incident data". The pages are titled "Incident register" (/records) and
// "Safety insights" (/reports). Every text here is made up (Northfield).
// The first test fails on run/integration (30deb8f); tests marked [guard]
// pass there and must keep passing. No database, no network, no model: the
// transport throws if it is ever called.
import test from "node:test";
import assert from "node:assert/strict";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import type { Transport } from "../../src/lib/assistant/written-answer";

const EMERGENCY = /For an immediate emergency, contact emergency services\.$/;
const NORTHFIELD = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-guide",
      title: "Northfield Safety Guide",
      owner: "Northfield College (fictional)",
      dated: "1979 · version 1",
      url: "https://example.invalid/guide",
      credit: "Fictional text for tests.",
      origin: "upload",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    {
      id: "nf-guide-1",
      docId: "nf-guide",
      label: "page 3",
      text: "Anyone hurt at work tells a supervisor at once and calls Facilities at 555-0142 to file the accident report by the next business day.",
    },
  ],
);

let calls = 0;
const throwing: Transport = async () => {
  calls += 1;
  throw new Error("the model must not be called for this question");
};

async function ask(question: string) {
  return (await answerWithTrace(question, undefined, NORTHFIELD, throwing, null)).answer;
}

test("[answers-110] the records refusal names the Incident register and Safety insights pages", async () => {
  calls = 0;
  const answer = await ask("Show me yesterday's incidents at Northfield");
  assert.equal(calls, 0, "no model call for a records question");
  assert.match(answer.message, /Incident register/);
  assert.match(answer.message, /Safety insights/);
  assert.doesNotMatch(answer.message, /Records or Reports|demo's/);
});

test("[answers-110][guard] the records refusal keeps its first sentence and the emergency pointer, and names no number", async () => {
  const answer = await ask("Show me yesterday's incidents at Northfield");
  assert.match(answer.message, /^I search policy documents, not individual incident records\. /);
  assert.match(answer.message, EMERGENCY);
  assert.doesNotMatch(answer.message, /\b911\b|\d{3}[-.]\d{4}/);
});

test("[answers-110][guard] a person describing their own case yesterday is not sent to the records pages", async () => {
  calls = 0;
  const answer = await ask("I got hurt yesterday at Northfield. What do I do?");
  assert.doesNotMatch(answer.message, /not individual incident records|Incident register/);
});
