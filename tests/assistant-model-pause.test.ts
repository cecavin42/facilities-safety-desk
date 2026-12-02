// plat-12 / answers-303: while the model is down, slow or refuses the key, a
// question must not call it again every time. Stand-in transport only; the
// documents are invented (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { answerWithTrace } from "../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf } from "../src/lib/source-types";
import { WriterError, type Transport } from "../src/lib/assistant/written-answer";

const MOLD =
  "Report suspected mold in Northfield Hall to Northfield Facilities at 555-0142. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet, as in the 1979 wing, is handled by a licensed contractor.";
const CATALOG = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-mold",
      title: "Northfield Mold Response Procedure",
      owner: "Northfield College (fictional)",
      dated: "1979 · version 1",
      url: "https://example.invalid/nf-mold",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional college policy",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    { id: "nf-mold-1", docId: "nf-mold", label: "page 2", text: MOLD },
  ],
);
const QUESTIONS = [
  "How do I report mold in Northfield Hall, and how fast does Facilities inspect it?",
  "Who handles mold larger than 10 square feet?",
  "How fast does Facilities inspect suspected mold?",
];

function failing(reason: string) {
  let calls = 0;
  const transport: Transport = async () => {
    calls++;
    throw new WriterError(reason);
  };
  return { transport, calls: () => calls };
}

for (const reason of ["timeout", "auth"]) {
  test(`after two '${reason}' failures in a row the next question shows the passages without calling the model`, async () => {
    const model = failing(reason);
    const answers = [];
    for (const q of QUESTIONS)
      answers.push(
        await answerWithTrace(q, undefined, CATALOG, model.transport, null),
      );
    assert.equal(model.calls(), 2);
    const last = answers[2];
    // Guard: the person still gets the passages and the same notice.
    assert.ok(last.answer.evidence.length > 0);
    assert.match(last.answer.notice!, /AI writing is unavailable right now/);
    assert.equal(last.trace!.outcome, "paused");
  });
}

test("the pause ends after a minute, and one more outage starts it again", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("1979-06-01T15:00:00Z") });
  const model = failing("network");
  for (const q of QUESTIONS)
    await answerWithTrace(q, undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 2);
  t.mock.timers.tick(60_001);
  await answerWithTrace(QUESTIONS[2], undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 3);
  await answerWithTrace(QUESTIONS[0], undefined, CATALOG, model.transport, null);
  assert.equal(model.calls(), 3);
});

test("guard: a refused or unchecked reply is no outage, every question still reaches the model", async () => {
  for (const reason of ["refusal", "cut-off", "bad-request", "invalid-json"]) {
    const model = failing(reason);
    for (const q of QUESTIONS)
      await answerWithTrace(q, undefined, CATALOG, model.transport, null);
    assert.equal(model.calls(), 3, reason);
  }
});

test("guard: a success between two outages resets the count", async () => {
  let calls = 0;
  const plan = ["timeout", "ok", "timeout", "timeout"];
  // "ok" stands for a reached model whose reply ends the question in another
  // way than an outage (here a refusal).
  const transport: Transport = async () => {
    const step = plan[calls++];
    throw new WriterError(step === "ok" ? "refusal" : step);
  };
  for (const q of [...QUESTIONS, QUESTIONS[0]])
    await answerWithTrace(q, undefined, CATALOG, transport, null);
  assert.equal(calls, 4);
});
