// cost-302: one account, or all accounts together, cannot make unlimited paid
// model calls in a day. The model is stood in by a fake fetch that counts the
// calls and never leaves this process; the accounts are made up (Northfield).
// Written by Claude (fix-cost-302, Nov 30, 2026).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { startDatabase, stopDatabase, account } from "./_db";
import { auth } from "../../../src/lib/auth";
import { POST as ask } from "../../../src/app/api/ask/route";
import { claudeSettings, modelCallLimits } from "../../../src/lib/assistant/claude-settings";

const FAKE_BASE = "http://127.0.0.1:3364";
let pool: Pool;
let session: unknown = null;
let calls = 0;
const realFetch = globalThis.fetch;
const api = () => auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };

before(async () => {
  pool = await startDatabase();
  api().getSession = async () => session;
  process.env.ASSISTANT_CLAUDE_API_KEY = "test-only-not-a-key";
  process.env.ASSISTANT_CLAUDE_BASE_URL = FAKE_BASE;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(FAKE_BASE)) throw new Error(`unexpected request to ${url}`);
    calls++;
    // A reply the answer check withholds: the call still counts as paid.
    return new Response(
      JSON.stringify({
        id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5",
        content: [{ type: "text", text: "not json" }], stop_reason: "end_turn",
        stop_sequence: null, usage: { input_tokens: 100, output_tokens: 10 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
}, { timeout: 120_000 });

after(async () => {
  globalThis.fetch = realFetch;
  delete process.env.ASSISTANT_CLAUDE_API_KEY;
  delete process.env.ASSISTANT_CLAUDE_BASE_URL;
  delete process.env.ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT;
  delete process.env.ASSISTANT_CLAUDE_DAILY_CALLS;
  await stopDatabase();
});

const post = (question: string) =>
  new Request("http://127.0.0.1:3996/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
    body: JSON.stringify({ question }),
  });

// Each question is different, so the answer memory never saves a call.
const QUESTION = "How high can a guardrail top rail be in bay";

async function askMany(prefix: string, n: number) {
  const bodies: { notice?: string; method?: string }[] = [];
  for (let i = 0; i < n; i++) {
    const r = await ask(post(`${QUESTION} ${prefix}-${i}?`));
    assert.equal(r.status, 200, await r.clone().text());
    bodies.push(await r.json());
  }
  return bodies;
}

test("[cost-302] one account's model calls stop at its daily limit; the rest are answered from the passages with a notice", { timeout: 120_000 }, async () => {
  process.env.ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT = "5";
  process.env.ASSISTANT_CLAUDE_DAILY_CALLS = "1000";
  session = await account(pool, "northfield-employee-a", "user");
  const start = calls;
  const bodies = await askMany("a", 8);
  assert.ok(calls - start > 0, "the question never reached the model: the test question is wrong, not the limit");
  assert.equal(calls - start, 5, `${calls - start} model calls from one account with a limit of 5`);
  for (const b of bodies.slice(5)) {
    assert.match(b.notice ?? "", /daily limit for AI-written answers/);
    assert.notEqual(b.method, "ai-written");
  }
});

test("[cost-302 guard] another account still gets model calls when the first is at its limit", { timeout: 60_000 }, async () => {
  session = await account(pool, "northfield-employee-b", "user");
  const start = calls;
  const bodies = await askMany("b", 2);
  assert.equal(calls - start, 2);
  for (const b of bodies) assert.doesNotMatch(b.notice ?? "", /daily limit/);
});

test("[cost-302] all accounts together stop at the app's daily limit", { timeout: 60_000 }, async () => {
  process.env.ASSISTANT_CLAUDE_DAILY_CALLS = "9";
  session = await account(pool, "northfield-employee-c", "user");
  const start = calls;
  const bodies = await askMany("c", 4);
  // 5 + 2 calls so far today, so 2 more reach the model.
  assert.equal(calls - start, 2);
  assert.match(bodies[3].notice ?? "", /daily limit/);
});

test("[cost-302 guard] limits: defaults, and a broken value turns the model off rather than lifting the limit", () => {
  assert.deepEqual(modelCallLimits(<NodeJS.ProcessEnv><unknown>{}), { perAccount: 200, total: 2000 });
  assert.deepEqual(modelCallLimits(<NodeJS.ProcessEnv><unknown>{ ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT: "0" }), { perAccount: 0, total: 2000 });
  assert.ok("problem" in modelCallLimits(<NodeJS.ProcessEnv><unknown>{ ASSISTANT_CLAUDE_DAILY_CALLS: "lots" }));
  assert.ok("problem" in modelCallLimits(<NodeJS.ProcessEnv><unknown>{ ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT: "-1" }));
  const broken = claudeSettings(<NodeJS.ProcessEnv><unknown>{ ASSISTANT_CLAUDE_API_KEY: "test-only-not-a-key", ASSISTANT_CLAUDE_DAILY_CALLS: "lots" });
  assert.equal(broken.on, false);
  assert.equal(claudeSettings(<NodeJS.ProcessEnv><unknown>{ ASSISTANT_CLAUDE_API_KEY: "test-only-not-a-key" }).on, true);
});
