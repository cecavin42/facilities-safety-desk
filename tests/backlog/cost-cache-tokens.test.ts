// Written by Claude (fix-cost-102, Nov 30, 2026). Finding: cost-102.
// Cache-write and cache-read tokens are priced differently from plain input,
// so the Claude transport must keep them apart instead of folding them into
// one number. The total input count stays as it was (the question log and the
// evaluation script read it). Tested against a small server on this machine
// (loopback only, no key, no outside call). Invented fixtures only.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { claudeTransport } from "../../src/lib/assistant/claude-client";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
import { WriterError, type ModelCall } from "../../src/lib/assistant/written-answer";

let usage: Record<string, unknown>;
let stopReason = "end_turn";
let server: Server;
let port = 0;

before(async () => {
  server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: "msg_northfield",
        type: "message",
        role: "assistant",
        model: "stand-in-model",
        content: [{ type: "text", text: '{"supported":"none","note":"Northfield desk 555-0142, since 1979"}' }],
        stop_reason: stopReason,
        stop_sequence: null,
        usage,
      }),
    );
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

const CALL: ModelCall = { system: "Northfield rules", user: "Who do I call?", schema: { type: "object" } };
function transport() {
  const settings = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "test-key-not-real",
    ASSISTANT_CLAUDE_BASE_URL: `http://127.0.0.1:${port}`,
  });
  assert.ok(settings.on);
  return claudeTransport(settings);
}

test("[cost-102] cache-write and cache-read tokens are kept apart from plain input", async () => {
  stopReason = "end_turn";
  usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500, cache_read_input_tokens: 2000 };
  const reply = await transport()(CALL);
  assert.equal(reply.cacheWriteTokens, 500);
  assert.equal(reply.cacheReadTokens, 2000);
});

test("[cost-102] a failed reply keeps the split in its usage too", async () => {
  stopReason = "max_tokens";
  usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500, cache_read_input_tokens: 2000 };
  try {
    await transport()(CALL);
    assert.fail("the call did not fail");
  } catch (error) {
    assert.ok(error instanceof WriterError);
    assert.equal(error.reason, "cut-off");
    assert.equal(error.usage?.cacheWriteTokens, 500);
    assert.equal(error.usage?.cacheReadTokens, 2000);
  }
});

test("[cost-102 guard] the total input count is unchanged (plain + cache write + cache read)", async () => {
  stopReason = "end_turn";
  usage = { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 500, cache_read_input_tokens: 2000 };
  const reply = await transport()(CALL);
  assert.equal(reply.inputTokens, 2600);
  assert.equal(reply.outputTokens, 20);
  assert.equal(reply.model, "stand-in-model");
});

test("[cost-102 guard] a reply without cache fields counts them as zero", async () => {
  stopReason = "end_turn";
  usage = { input_tokens: 100, output_tokens: 20 };
  const reply = await transport()(CALL);
  assert.equal(reply.inputTokens, 100);
  assert.equal(reply.cacheWriteTokens, 0);
  assert.equal(reply.cacheReadTokens, 0);
});
