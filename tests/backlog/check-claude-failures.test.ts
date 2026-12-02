// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-claude-failures.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-12. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// How the Claude transport names a failure, tested against a small server on
// this machine (loopback only, no key, no outside call). A reply that runs out
// of room is discarded, never returned half-finished; a refused key is "auth",
// not a missing model.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { claudeTransport } from "../../src/lib/assistant/claude-client";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
import { WriterError, type ModelCall } from "../../src/lib/assistant/written-answer";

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
const fault = (status: number, type: string) => ({
  status,
  body: { type: "error", error: { type, message: "made-up failure" } },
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

const CALL: ModelCall = { system: "rules", user: "question", schema: { type: "object" } };
function transportAt(url: string, timeoutMs = 5000) {
  const settings = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "test-key-not-real",
    ASSISTANT_CLAUDE_BASE_URL: url,
    ASSISTANT_CLAUDE_TIMEOUT_MS: String(timeoutMs),
  });
  assert.ok(settings.on);
  return claudeTransport(settings);
}
async function failure(reply: Reply, options: { timeoutMs?: number; signal?: AbortSignal; url?: string } = {}) {
  next = reply;
  try {
    await transportAt(options.url ?? `http://127.0.0.1:${port}`, options.timeoutMs)(CALL, options.signal);
  } catch (error) {
    assert.ok(error instanceof WriterError, `not a WriterError: ${String(error)}`);
    return error;
  }
  assert.fail("the call did not fail");
}

test("[check-12 guard] a finished reply returns its text and every input token", async () => {
  next = { status: 200, body: message([{ type: "text", text: '{"supported":"none"}' }], "end_turn") };
  const reply = await transportAt(`http://127.0.0.1:${port}`)(CALL);
  assert.deepEqual(reply, { text: '{"supported":"none"}', model: "stand-in-model", inputTokens: 112, outputTokens: 20, cacheWriteTokens: 5, cacheReadTokens: 7 });
});

test("[check-12 guard] a reply cut off by the output limit is discarded, with its usage kept", async () => {
  const error = await failure({ status: 200, body: message([{ type: "text", text: '{"supported":"full","points":[{"head' }], "max_tokens") });
  assert.equal(error.reason, "cut-off");
  assert.deepEqual(error.usage, { model: "stand-in-model", inputTokens: 112, outputTokens: 20, cacheWriteTokens: 5, cacheReadTokens: 7 });
});

test("[check-12 guard] a refusal and an empty reply are named as such", async () => {
  assert.equal((await failure({ status: 200, body: message([], "refusal") })).reason, "refusal");
  assert.equal((await failure({ status: 200, body: message([], "end_turn") })).reason, "empty");
  assert.equal(
    (await failure({ status: 200, body: message([{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "  " }], "end_turn") })).reason,
    "empty",
  );
});

test("[check-12 guard] each refusal by the API gets its own reason", async () => {
  for (const [status, type, reason] of [
    [401, "authentication_error", "auth"],
    [403, "permission_error", "auth"],
    [404, "not_found_error", "model-not-found"],
    [429, "rate_limit_error", "rate-limit"],
    [400, "invalid_request_error", "bad-request"],
    [500, "api_error", "server"],
    [409, "conflict_error", "api-error"],
  ] as const)
    assert.equal((await failure(fault(status, type))).reason, reason, `${status}`);
});

test("[check-12 guard] a slow reply, a closed port and a cancelled call are told apart", async () => {
  const slow = { status: 200, body: message([{ type: "text", text: "{}" }], "end_turn"), delayMs: 2500 };
  assert.equal((await failure(slow, { timeoutMs: 1000 })).reason, "timeout");
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
  const closedPort = (closed.address() as AddressInfo).port;
  await new Promise<void>((resolve) => closed.close(() => resolve()));
  assert.equal((await failure(slow, { url: `http://127.0.0.1:${closedPort}` })).reason, "network");
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 100);
  assert.equal((await failure(slow, { signal: controller.signal })).reason, "aborted");
});
