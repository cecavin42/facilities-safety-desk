// robustness-507: the optional local model (ASSISTANT_OLLAMA_MODEL) used a
// process-wide busy flag, so every question asked while one ran got "AI
// interpretation is busy". Now they wait their turn in a short line, the local
// model still gets one question at a time, and a full line still gets the busy
// reply. Invented fixtures only (Northfield). Written by Claude.
import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../../src/lib/assistant/service";

type Gate = { release: () => void };

async function withSlowModel(
  run: (gates: Gate[], calls: () => { total: number; most: number }) => Promise<void>,
) {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  const gates: Gate[] = [];
  let total = 0;
  let now = 0;
  let most = 0;
  process.env.ASSISTANT_OLLAMA_MODEL = `test-line-${Math.random()}`;
  global.fetch = (async (url: string | URL) => {
    assert.equal(String(url), "http://127.0.0.1:11434/api/chat");
    total++;
    now++;
    most = Math.max(most, now);
    await new Promise<void>((resolve) => gates.push({ release: resolve }));
    now--;
    return Response.json({
      message: { content: '{"topicIds":[],"fullyCovered":false}' },
    });
  }) as typeof fetch;
  try {
    await run(gates, () => ({ total, most }));
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 20));
async function releaseAll(gates: Gate[], count: number) {
  // Bounded, so a question that never reaches the model fails the test
  // instead of hanging it.
  for (let i = 0; i < count; i++) {
    for (let waited = 0; gates.length <= i && waited < 100; waited++) await tick();
    gates[i]?.release();
  }
}

test("[robustness-507] a second question asked while the local model works waits its turn instead of getting 'busy'", async () => {
  await withSlowModel(async (gates, calls) => {
    const a = answerQuestion("How often should a forklift be inspected at Northfield? line A");
    await tick();
    const b = answerQuestion("How often should a forklift be inspected at Northfield? line B");
    await tick();
    assert.equal(calls().total, 1, "the second question must wait, not call the model at once");
    await releaseAll(gates, 2);
    const [first, second] = await Promise.all([a, b]);
    assert.doesNotMatch(second.notice ?? "", /busy/);
    assert.equal(second.method, "ai-assisted");
    assert.equal(first.method, "ai-assisted");
    // Guard: the local model still gets one question at a time.
    assert.equal(calls().most, 1);
    assert.equal(calls().total, 2);
  });
});

test("[robustness-507] guard: a full line still gets the busy reply with the source answer, and nobody is left waiting", async () => {
  await withSlowModel(async (gates, calls) => {
    const asked = [1, 2, 3, 4].map((n) =>
      answerQuestion(`How often should a forklift be inspected at Northfield? full ${n}`),
    );
    await tick();
    const fifth = await answerQuestion(
      "How often should a forklift be inspected at Northfield? full 5",
    );
    assert.match(fifth.notice ?? "", /AI interpretation is busy/);
    assert.ok(fifth.evidence.length || fifth.sections.length, "busy reply keeps the source answer");
    await releaseAll(gates, 4);
    const answers = await Promise.all(asked);
    for (const answer of answers) assert.doesNotMatch(answer.notice ?? "", /busy/);
    assert.equal(calls().most, 1);
  });
});

test("[robustness-507] guard: a question that gives up while waiting gets the source answer and does not let the next one jump ahead", async () => {
  await withSlowModel(async (gates, calls) => {
    const a = answerQuestion("How often should a forklift be inspected at Northfield? give-up A");
    await tick();
    const stop = new AbortController();
    const b = answerQuestion(
      "How often should a forklift be inspected at Northfield? give-up B",
      stop.signal,
    );
    await tick();
    stop.abort();
    const gaveUp = await b;
    assert.match(gaveUp.notice ?? "", /unavailable/);
    const c = answerQuestion("How often should a forklift be inspected at Northfield? give-up C");
    await tick();
    assert.equal(calls().total, 1, "C must wait for A even though B left the line");
    await releaseAll(gates, 2);
    await Promise.all([a, c]);
    assert.equal(calls().most, 1);
    assert.equal(calls().total, 2);
  });
});
