// Written by Claude (big run fix-cost-101, Nov 30, 2026). Finding cost-101.
// A model call that fails before any usage comes back (time limit, server
// fault, closed port) must be logged with the model that was tried and with
// unknown tokens (null), never as a free call (0 and 0) with no model. Tested
// against a small server on this machine (loopback only, no key, no outside
// call). Every text is invented (Northfield fixtures).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { claudeTransport } from "../../src/lib/assistant/claude-client";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { CATALOG, MOLD_QUESTION, fake } from "./_writer-fixtures";

type Reply = { status: number; body: unknown; delayMs?: number };
let next: Reply;
let server: Server;
let port = 0;

const message = (content: unknown[], stop_reason: string) => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "stand-in-model",
  content,
  stop_reason,
  stop_sequence: null,
  usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 5, cache_read_input_tokens: 7 },
});

before(async () => {
  server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    const reply = next;
    if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));
    if (response.destroyed) return;
    response.writeHead(reply.status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
after(
  () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
);

function settingsAt(url: string, timeoutMs = 5000) {
  const settings = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "test-key-not-real",
    ASSISTANT_CLAUDE_BASE_URL: url,
    ASSISTANT_CLAUDE_TIMEOUT_MS: String(timeoutMs),
  });
  assert.ok(settings.on);
  return settings;
}
async function traceFor(reply: Reply, options: { timeoutMs?: number; url?: string } = {}) {
  next = reply;
  const settings = settingsAt(options.url ?? `http://127.0.0.1:${port}`, options.timeoutMs);
  const { trace } = await answerWithTrace(MOLD_QUESTION, undefined, CATALOG, claudeTransport(settings));
  assert.ok(trace, "the question must reach the model");
  return { trace, configured: settings.model };
}

test("[cost-101] a server fault, a time limit and a closed port keep the configured model and log tokens as unknown", async () => {
  const slow = { status: 200, body: message([{ type: "text", text: "{}" }], "end_turn"), delayMs: 2500 };
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  for (const [reply, options, outcome] of [
    [{ status: 500, body: { type: "error", error: { type: "api_error", message: "made-up failure" } } }, {}, "server"],
    [slow, { timeoutMs: 1000 }, "timeout"],
    [slow, { url: `http://127.0.0.1:${closedPort}` }, "network"],
  ] as const) {
    const { trace, configured } = await traceFor(reply, options);
    assert.ok(configured, "a configured model name is expected");
    assert.deepEqual(
      trace,
      { model: configured, outcome, inputTokens: null, outputTokens: null },
      outcome,
    );
  }
});

test("[cost-101 guard] a reply that came back keeps its real model and tokens", async () => {
  const refused = await traceFor({ status: 200, body: message([], "refusal") });
  assert.deepEqual(refused.trace, { model: "stand-in-model", outcome: "refusal", inputTokens: 112, outputTokens: 20 });
  const none = await traceFor({
    status: 200,
    body: message([{ type: "text", text: JSON.stringify({ supported: "none", points: [], not_covered: "" }) }], "end_turn"),
  });
  assert.deepEqual(none.trace, { model: "stand-in-model", outcome: "no-support", inputTokens: 112, outputTokens: 20 });
});

test("[cost-101 guard] an unnamed failure leaks nothing and does not claim a cost or a model it does not know", async () => {
  const model = fake(() => {
    throw new Error("sensitive backend detail sk-test");
  });
  const { answer, trace } = await answerWithTrace(MOLD_QUESTION, undefined, CATALOG, model.transport);
  assert.equal(answer.method, "source-search");
  assert.doesNotMatch(JSON.stringify({ answer, trace }), /sensitive|sk-test/);
  assert.deepEqual(trace, { model: "", outcome: "error", inputTokens: null, outputTokens: null });
});
