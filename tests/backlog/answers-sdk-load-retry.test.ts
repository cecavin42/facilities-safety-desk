// Written by Claude (big run, Nov 30, 2026). Finding: answers-502.
// A failed SDK load must not be kept for good: the next call tries again.
// Tested against a small server on this machine (loopback only, no key, no
// outside call). Invented fixtures only (Northfield).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { claudeTransport } from "../../src/lib/assistant/claude-client";
import { claudeSettings } from "../../src/lib/assistant/claude-settings";
import { WriterError, type ModelCall } from "../../src/lib/assistant/written-answer";

let server: Server;
let port = 0;
let requests = 0;

before(async () => {
  server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    requests += 1;
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        id: "msg_northfield",
        type: "message",
        role: "assistant",
        model: "stand-in-model",
        content: [{ type: "text", text: '{"supported":"none"}' }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 2 },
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

const CALL: ModelCall = { system: "rules", user: "Where is the Northfield shelter?", schema: { type: "object" } };
function settings() {
  const s = claudeSettings({
    NODE_ENV: "test",
    ASSISTANT_CLAUDE_API_KEY: "test-key-not-real",
    ASSISTANT_CLAUDE_BASE_URL: `http://127.0.0.1:${port}`,
    ASSISTANT_CLAUDE_TIMEOUT_MS: "5000",
  });
  assert.ok(s.on);
  return s;
}

test("[answers-502] a failed SDK load is named and the next call loads again and succeeds", async () => {
  let attempts = 0;
  const transport = claudeTransport(settings(), async () => {
    attempts += 1;
    if (attempts === 1) throw new Error("Northfield deploy hiccup 1979");
    return import("@anthropic-ai/sdk");
  });
  const before = requests;
  await assert.rejects(transport(CALL), (error: unknown) => {
    assert.ok(error instanceof WriterError, `not a WriterError: ${String(error)}`);
    assert.equal(error.reason, "error");
    assert.ok(!error.message.includes("Northfield"), "the load error text must not be passed on");
    return true;
  });
  assert.equal(requests, before, "no request is sent when the SDK did not load");
  const reply = await transport(CALL);
  assert.equal(reply.text, '{"supported":"none"}');
  assert.equal(attempts, 2);
});

test("[answers-502 guard] a good load happens once and is reused", async () => {
  let attempts = 0;
  const transport = claudeTransport(settings(), async () => {
    attempts += 1;
    return import("@anthropic-ai/sdk");
  });
  await transport(CALL);
  await transport(CALL);
  await transport(CALL);
  assert.equal(attempts, 1);
});

test("[answers-502 guard] a load that keeps failing fails every call, each one named", async () => {
  let attempts = 0;
  const transport = claudeTransport(settings(), async () => {
    attempts += 1;
    throw new Error("still broken");
  });
  for (let i = 0; i < 3; i++)
    await assert.rejects(transport(CALL), (e: unknown) => e instanceof WriterError && e.reason === "error");
  assert.equal(attempts, 3);
});
