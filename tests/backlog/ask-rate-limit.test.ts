// gate-18: one account cannot ask without limit. Written by Claude (big run,
// ws3-4, Nov 30, 2026). Invented accounts only (Northfield). The route-level
// tests are in db/routes.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpError } from "../../src/lib/server-access";
import {
  DEFAULT_QUESTIONS_PER_HOUR,
  checkQuestionLimit,
  questionsPerHour,
} from "../../src/lib/question-limit";

type Call = { text: string; values: unknown[] };
const counting = (n: number | string) => {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[]) => {
    calls.push({ text, values });
    return { rows: [{ n }] };
  };
  return { calls, query };
};

test("[gate-18] the question after the hourly ceiling is refused with a plain 429", async () => {
  const { calls, query } = counting(5);
  await assert.rejects(checkQuestionLimit("employee-northfield", query, 5), (error: unknown) => {
    assert.ok(error instanceof HttpError);
    assert.equal(error.status, 429);
    assert.match(error.message, /5 questions in the last hour/);
    assert.match(error.message, /try again later/i);
    assert.match(error.message, /In an emergency, call 911\./);
    assert.doesNotMatch(error.message, /abuse|spam|blocked|violation|rate.?limit/i);
    return true;
  });
  // The count is this account's own questions of the last hour.
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].values, ["employee-northfield"]);
  assert.match(calls[0].text, /FROM question_log/);
  assert.match(calls[0].text, /asked_by\s*=\s*\$1/);
  assert.match(calls[0].text, /interval '1 hour'/);
});

test("[gate-18 guard] below the ceiling the question goes on", async () => {
  await checkQuestionLimit("employee-northfield", counting(4).query, 5);
  await checkQuestionLimit("employee-northfield", counting("0").query, 1);
});

test("[gate-18] the ceiling is configurable, with a safe default", () => {
  assert.equal(DEFAULT_QUESTIONS_PER_HOUR, 60);
  assert.equal(questionsPerHour(undefined), 60);
  assert.equal(questionsPerHour("12"), 12);
  assert.equal(questionsPerHour(" 200 "), 200);
  // Nothing that would switch the limit off or make it odd is accepted.
  for (const bad of ["", "0", "-1", "1.5", "abc", "1e9", "Infinity", "99999999999999999999"])
    assert.equal(questionsPerHour(bad), 60, `"${bad}" was accepted`);
});

test("[gate-18] the ask route refuses at the ceiling with a plain 429, before any search or model call", async () => {
  process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-the-backlog-tests-0000";
  process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";
  // Never reached: the session lookup is stood in below; sign-in only needs it set.
  process.env.DATABASE_URL ??= "postgresql://test:test-only@127.0.0.1:1/northfield";
  const original = process.env.ASSISTANT_QUESTIONS_PER_HOUR;
  process.env.ASSISTANT_QUESTIONS_PER_HOUR = "3";
  const { auth } = await import("../../src/lib/auth");
  const { POST } = await import("../../src/app/api/ask/route");
  const api = auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
  const realGetSession = api.getSession;
  const state = globalThis as { safetyDeskPool?: unknown };
  const realPool = state.safetyDeskPool;
  const calls: string[] = [];
  const query = async (text: string) => {
    calls.push(text);
    if (/FROM "user" u JOIN "session"/.test(text))
      return { rows: [{ id: "employee-northfield", name: "Sam Northfield", email: "sam@northfield.example", role: "user", banned: false, twoFactorEnabled: false, mfa_verified: false }] };
    if (/FROM question_log/.test(text)) return { rows: [{ n: 3 }] };
    return { rows: [], rowCount: 0 };
  };
  state.safetyDeskPool = { query, connect: async () => ({ query, release() {} }) };
  api.getSession = async () => ({ user: { id: "employee-northfield" }, session: { id: "s-1979", createdAt: new Date() } });
  try {
    const r = await POST(
      new Request("http://127.0.0.1:3996/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
        body: JSON.stringify({ question: "Where is the first aid kit in Northfield Hall?" }),
      }),
    );
    assert.equal(r.status, 429, await r.clone().text());
    const { error } = (await r.json()) as { error: string };
    assert.match(error, /3 questions in the last hour/);
    assert.match(error, /In an emergency, call 911\./);
    // Nothing after the count: no library read, no log row, no model call.
    assert.equal(calls.length, 2, calls.join("\n"));
  } finally {
    api.getSession = realGetSession;
    state.safetyDeskPool = realPool;
    if (original === undefined) delete process.env.ASSISTANT_QUESTIONS_PER_HOUR;
    else process.env.ASSISTANT_QUESTIONS_PER_HOUR = original;
  }
});

test("[gate-18] the ceiling is read from ASSISTANT_QUESTIONS_PER_HOUR", async () => {
  const original = process.env.ASSISTANT_QUESTIONS_PER_HOUR;
  process.env.ASSISTANT_QUESTIONS_PER_HOUR = "3";
  try {
    await assert.rejects(checkQuestionLimit("employee-northfield", counting(3).query), /3 questions/);
    await checkQuestionLimit("employee-northfield", counting(2).query);
  } finally {
    if (original === undefined) delete process.env.ASSISTANT_QUESTIONS_PER_HOUR;
    else process.env.ASSISTANT_QUESTIONS_PER_HOUR = original;
  }
});
