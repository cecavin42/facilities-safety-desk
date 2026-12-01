// safety-502 / backlog row priv-02: a question the assistant turns away as
// personal (pay, medical, a decision about one person) was kept word for word
// in question_log, and its words reach the Safety managers' data. It is now
// logged as a fixed placeholder. The account stays on the row, so the hourly
// question ceiling and the daily model-call limit count it exactly as before
// (the earlier versions of this fix dropped the account, and with it the
// count). Throw-away PostgreSQL (see _db.ts), made-up accounts (Northfield);
// the model is stood in by a fake fetch that never leaves this process.
// Written by Claude (limits-under-load, night of Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { account, startDatabase, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { POST as ask } from "../../../src/app/api/ask/route";

const PLACEHOLDER = "[personal question, text not kept]";
const MEDICAL =
  "My doctor at Northfield Clinic (555-0100) put me on medication, should I take ibuprofen with it?";
const PAY = "How much do forklift operators at Northfield get paid since 1979?";
const PERSON = "Is Dana cleared to return to work after her concussion?";
const GAP = "How do I report mold in Northfield Hall?";
const ORDINARY = "How often does a forklift need inspection?";

const FAKE_BASE = "http://127.0.0.1:3361";
let pool: Pool;
let session: unknown = null;
let modelCalls = 0;
const realFetch = globalThis.fetch;
const api = () => auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
const saved = { ...process.env };

before(async () => {
  pool = await startDatabase();
  api().getSession = async () => session;
  process.env.ASSISTANT_CLAUDE_API_KEY = "test-only-not-a-key";
  process.env.ASSISTANT_CLAUDE_BASE_URL = FAKE_BASE;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(FAKE_BASE)) throw new Error(`unexpected request to ${url}`);
    modelCalls++;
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
  for (const k of ["ASSISTANT_CLAUDE_API_KEY", "ASSISTANT_CLAUDE_BASE_URL", "ASSISTANT_QUESTIONS_PER_HOUR"])
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  await stopDatabase();
});

const post = (question: string) =>
  ask(
    new Request("http://127.0.0.1:3996/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify({ question }),
    }),
  );
const rows = async (who: string) =>
  (
    await pool.query(
      "SELECT question, asked_by, scope_rule, answered FROM question_log WHERE asked_by=$1 ORDER BY asked_at, id",
      [who],
    )
  ).rows as { question: string; asked_by: string | null; scope_rule: string | null; answered: boolean }[];

test("[safety-502] a pay or medical question that is turned away is logged without its words", { timeout: 60_000 }, async () => {
  session = await account(pool, "northfield-pay", "user");
  for (const q of [MEDICAL, PAY]) {
    const r = await post(q);
    assert.equal(r.status, 200, await r.clone().text());
    const body = (await r.json()) as { answered: boolean; answer: string };
    assert.equal(body.answered, false);
  }
  const logged = await rows("northfield-pay");
  assert.equal(logged.length, 2);
  for (const row of logged) {
    assert.equal(row.question, PLACEHOLDER);
    assert.equal(row.scope_rule, "pay-medical");
  }
  const all = (await pool.query("SELECT question FROM question_log")).rows.map((r: { question: string }) => r.question).join("\n");
  assert.doesNotMatch(all, /ibuprofen|555-0100|get paid/);
});

test("[safety-502] a decision about one person that is turned away is logged without its words", { timeout: 60_000 }, async () => {
  session = await account(pool, "northfield-person", "user");
  const r = await post(PERSON);
  assert.equal(r.status, 200, await r.clone().text());
  const [row] = await rows("northfield-person");
  assert.equal(row.question, PLACEHOLDER);
  assert.equal(row.scope_rule, "individual");
  assert.equal(row.answered, false);
});

test("[safety-502 guard] the account stays on the row: personal questions still count toward the hourly ceiling", { timeout: 60_000 }, async () => {
  process.env.ASSISTANT_QUESTIONS_PER_HOUR = "3";
  try {
    session = await account(pool, "northfield-personal-burst", "user");
    for (const q of [MEDICAL, PAY, PERSON]) {
      const r = await post(q);
      assert.equal(r.status, 200, await r.clone().text());
    }
    for (const row of await rows("northfield-personal-burst")) assert.equal(row.asked_by, "northfield-personal-burst");
    const fourth = await post(`${PAY} And overtime?`);
    assert.equal(fourth.status, 429);
    assert.equal(
      ((await fourth.json()) as { error: string }).error,
      "You have asked 3 questions in the last hour, the most one account can ask. Please try again later. In an emergency, call 911.",
    );
  } finally {
    delete process.env.ASSISTANT_QUESTIONS_PER_HOUR;
  }
});

test("[safety-502 guard] a personal question never reaches the model, so the daily model-call limit is unchanged", { timeout: 60_000 }, async () => {
  session = await account(pool, "northfield-model", "user");
  const start = modelCalls;
  for (const q of [MEDICAL, PAY, PERSON]) assert.equal((await post(q)).status, 200);
  assert.equal(modelCalls - start, 0);
});

test("[safety-502 guard] ordinary questions, answered or not, keep their words", { timeout: 60_000 }, async () => {
  session = await account(pool, "northfield-ordinary", "user");
  for (const q of [ORDINARY, GAP]) assert.equal((await post(q)).status, 200);
  const logged = await rows("northfield-ordinary");
  assert.deepEqual(logged.map((r) => r.question).sort(), [GAP, ORDINARY].sort());
  for (const row of logged) assert.equal(row.scope_rule, null);
});
