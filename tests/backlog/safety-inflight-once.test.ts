// Written by Claude (big run task ws3-5c, Nov 30, 2026). WS3 task 5, input
// hygiene: the same question asked again while the first is still waiting on
// the model must not start a second model call. The configured model is a
// small server on this machine (loopback only, no key, no outside call).
// Every text is invented (Northfield, 555-01xx).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { CATALOG, MOLD_QUESTION, fake, full, point } from "./_writer-fixtures";

const REPLY = full(
  point("Report suspected mold to Facilities Services at 555-0142."),
  point("Facilities inspects a reported area within 2 business days.", ["P1"], "Response time"),
);
let calls = 0;
const delayMs = 300;
let server: Server;

before(async () => {
  server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    calls++;
    await new Promise((r) => setTimeout(r, delayMs));
    if (response.destroyed) return;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: `msg_test_${calls}`,
        type: "message",
        role: "assistant",
        model: "stand-in-model",
        content: [{ type: "text", text: REPLY }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 900, output_tokens: 120 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  process.env.ASSISTANT_CLAUDE_API_KEY = "test-key-not-real";
  process.env.ASSISTANT_CLAUDE_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.ASSISTANT_CLAUDE_TIMEOUT_MS = "5000";
});
after(
  () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
);

// Each test asks its own wording, so no answer comes from the finished-answer
// memory of an earlier test.
const ask = (question: string, signal?: AbortSignal) =>
  answerWithTrace(question, signal, CATALOG, undefined, null);

test("[ws3-5c] two identical questions in flight make one model call", async () => {
  const question = `${MOLD_QUESTION} (first check)`;
  calls = 0;
  const [one, two] = await Promise.all([ask(question), ask(question)]);
  assert.equal(calls, 1, "the second identical question started its own model call");
  assert.equal(one.answer.method, "ai-written");
  assert.deepEqual(two.answer, one.answer);
  // The cost is recorded once: the joined question carries no tokens.
  assert.equal(one.trace?.inputTokens, 900);
  assert.deepEqual(two.trace, { model: "", outcome: "cached", inputTokens: 0, outputTokens: 0 });
});

test("[ws3-5c] the first asker leaving does not cost the second asker the answer", async () => {
  const question = `${MOLD_QUESTION} (second check)`;
  calls = 0;
  const leaving = new AbortController();
  const first = ask(question, leaving.signal);
  const second = ask(question);
  setTimeout(() => leaving.abort(), 50);
  const [gone, stayed] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.notEqual(gone.answer.method, "ai-written");
  assert.equal(stayed.answer.method, "ai-written");
});

test("[ws3-5c guard] a different question still gets its own model call", async () => {
  calls = 0;
  const [a, b] = await Promise.all([
    ask(`${MOLD_QUESTION} (third check)`),
    ask(`${MOLD_QUESTION} (fourth check)`),
  ]);
  assert.equal(calls, 2);
  assert.equal(a.answer.method, "ai-written");
  assert.equal(b.answer.method, "ai-written");
  assert.equal(a.trace?.outcome, "written");
  assert.equal(b.trace?.outcome, "written");
});

test("[ws3-5c guard] a model passed in by a caller is never shared", async () => {
  const model = fake(REPLY);
  const question = `${MOLD_QUESTION} (fifth check)`;
  await Promise.all([
    answerWithTrace(question, undefined, CATALOG, model.transport, null),
    answerWithTrace(question, undefined, CATALOG, model.transport, null),
  ]);
  assert.equal(model.calls.length, 2);
});

test("[ws3-5c guard] a lone asker who leaves still gets the passages, not a written answer", async () => {
  calls = 0;
  const leaving = new AbortController();
  const pending = ask(`${MOLD_QUESTION} (sixth check)`, leaving.signal);
  setTimeout(() => leaving.abort(), 50);
  const { answer, trace } = await pending;
  assert.notEqual(answer.method, "ai-written");
  assert.notEqual(trace?.outcome, "written");
});

test("[ws3-5c guard] the same question asked after the first finished is answered from memory", async () => {
  const question = `${MOLD_QUESTION} (seventh check)`;
  calls = 0;
  await ask(question);
  const again = await ask(question);
  assert.equal(calls, 1);
  assert.equal(again.trace?.outcome, "cached");
});
