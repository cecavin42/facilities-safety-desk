// Written by Claude (fix-safety-307, Nov 30, 2026). Backlog row: gate-14, finding safety-307.
// The optional local-model path (ASSISTANT_OLLAMA_MODEL, development only)
// replaces the reply's message with its own sentence. Each of its three
// sentences must still end with the emergency pointer the baseline carried.
// The local model is a fake: fetch is replaced, nothing leaves the process.
// Questions carry an invented marker (Northfield, 1979) so no cached reply is reused.
import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../../src/lib/assistant/service";
import { EMERGENCY, RELATED_PASSAGES } from "../../src/lib/assistant/answer";

async function withFakeModel<T>(
  name: string,
  routing: object,
  run: () => Promise<T>,
): Promise<T> {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    process.env.ASSISTANT_OLLAMA_MODEL = name;
    global.fetch = async () =>
      Response.json({ message: { content: JSON.stringify(routing) } });
    return await run();
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
}

test("local model: passages it picked keep the emergency sentence", async () => {
  const result = await withFakeModel(
    "fake-northfield-pick",
    { topicIds: [], passageIds: ["cfr-1910-178-32"], fullyCovered: false },
    () => answerQuestion("Can a forklift carry a person on the forks? northfield 1979"),
  );
  assert.equal(result.method, "ai-assisted");
  assert.match(result.message, /^The model selected these exact source passages/);
  assert.ok(result.message.endsWith(EMERGENCY), result.message);
});

test("local model: kept search passages keep the emergency sentence", async () => {
  const result = await withFakeModel(
    "fake-northfield-keep",
    // No marker here: the keyword search must find its own passages for this branch.
    { topicIds: [], passageIds: ["cfr-1910-178-50"], fullyCovered: false },
    () => answerQuestion("How wide must aisles be for forklift traffic?"),
  );
  assert.equal(result.method, "ai-assisted");
  assert.match(result.message, /^These active-source passages address your question/);
  assert.ok(result.message.endsWith(EMERGENCY), result.message);
});

test("local model: a guide that covers only part keeps the emergency sentence", async () => {
  const result = await withFakeModel(
    "fake-northfield-part",
    { topicIds: ["inspection"], fullyCovered: false },
    () => answerQuestion("How often should a forklift be inspected? northfield 1979"),
  );
  assert.equal(result.method, "ai-assisted");
  assert.equal(result.outcome, "partial");
  assert.match(result.message, /^These sources cover part of your question/);
  assert.ok(result.message.endsWith(EMERGENCY), result.message);
});

test("guard: a fully covered guide answer and the baseline stay as they were", async () => {
  const full = await withFakeModel(
    "fake-northfield-full",
    { topicIds: ["inspection"], fullyCovered: true },
    () => answerQuestion("How often should a forklift be inspected? full northfield 1979"),
  );
  assert.equal(full.method, "ai-assisted");
  assert.equal(full.outcome, "answer");
  assert.equal(full.answered, true);
  // Without the local model the baseline is returned unchanged.
  const original = process.env.ASSISTANT_OLLAMA_MODEL;
  delete process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    const baseline = await answerQuestion(
      "Is smoking allowed in a forklift battery charging area?",
    );
    assert.equal(baseline.method, "source-search");
    assert.equal(baseline.message, RELATED_PASSAGES);
    assert.ok(RELATED_PASSAGES.endsWith(EMERGENCY));
  } finally {
    if (original !== undefined) process.env.ASSISTANT_OLLAMA_MODEL = original;
  }
});
