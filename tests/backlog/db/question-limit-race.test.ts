// gate-18 race: the hourly question ceiling counted an account's questions
// and returned; the question's own row was written only after the answer. So
// questions sent at the same moment were all counted before any was written,
// and more than the ceiling got through. These tests send many questions at
// once from one made-up account (Northfield) against a throw-away PostgreSQL
// (see _db.ts) and count what gets through. No model key is set: the answers
// come from the passages. Written by Claude (night of Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { account, startDatabase, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { POST as ask } from "../../../src/app/api/ask/route";

let pool: Pool;
// Each request carries the made-up account it is for in a header; the
// stood-in sign-in reads it, so two accounts can ask at the same moment.
const sessions = new Map<string, unknown>();
const api = () => auth().api as unknown as { getSession: (input: { headers: Headers }) => Promise<unknown> };
const original = process.env.ASSISTANT_QUESTIONS_PER_HOUR;

before(async () => {
  pool = await startDatabase();
  api().getSession = async ({ headers }) => sessions.get(headers.get("x-test-account") ?? "") ?? null;
  process.env.ASSISTANT_QUESTIONS_PER_HOUR = "5";
}, { timeout: 120_000 });
after(async () => {
  if (original === undefined) delete process.env.ASSISTANT_QUESTIONS_PER_HOUR;
  else process.env.ASSISTANT_QUESTIONS_PER_HOUR = original;
  await stopDatabase();
});

const post = (who: string, question: string) =>
  ask(
    new Request("http://127.0.0.1:3996/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t", "x-test-account": who },
      body: JSON.stringify({ question }),
    }),
  );
const signIn = async (who: string) => sessions.set(who, await account(pool, who, "user"));
const logged = async (who: string) =>
  Number((await pool.query("SELECT count(*)::int AS n FROM question_log WHERE asked_by=$1", [who])).rows[0].n);
const CEILING_TEXT =
  "You have asked 5 questions in the last hour, the most one account can ask. Please try again later. In an emergency, call 911.";

test("[gate-18 race] 30 questions sent at the same moment from one account: exactly the ceiling (5) get through", { timeout: 120_000 }, async () => {
  await signIn("northfield-burst");
  const replies = await Promise.all(
    Array.from({ length: 30 }, (_, i) => post("northfield-burst", `Where is the first aid kit in Northfield Hall, room ${i}?`)),
  );
  const statuses = replies.map((r) => r.status);
  const ok = statuses.filter((s) => s === 200).length;
  const refused = statuses.filter((s) => s === 429).length;
  assert.equal(ok + refused, 30, `other answers: ${JSON.stringify(statuses)}`);
  assert.ok(ok <= 5, `${ok} of 30 questions sent at once got through a ceiling of 5`);
  assert.equal(ok, 5, `only ${ok} of 30 got through: the ceiling of 5 should still be reachable`);
  assert.equal(await logged("northfield-burst"), 5);
  // [gate-18 guard] the refusal keeps its plain text.
  for (const r of replies.filter((r) => r.status === 429))
    assert.equal(((await r.json()) as { error: string }).error, CEILING_TEXT);
});

test("[gate-18 race] a burst of 20 from one account: 5 get through; [guard] another account asking meanwhile is answered", { timeout: 120_000 }, async () => {
  await signIn("northfield-burst-2");
  await signIn("northfield-bystander");
  const burst = Array.from({ length: 20 }, (_, i) => post("northfield-burst-2", `How often is the eyewash station in Northfield Hall checked, case ${i}?`));
  const other = await post("northfield-bystander", "Where is the first aid kit in Northfield Hall?");
  assert.equal(other.status, 200, await other.clone().text());
  const statuses = (await Promise.all(burst)).map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 200).length, 5, JSON.stringify(statuses));
  assert.equal(await logged("northfield-bystander"), 1);
});

test("[gate-18 race guard] the normal path: questions one after another below the ceiling are all answered and logged once", { timeout: 120_000 }, async () => {
  await signIn("northfield-steady");
  for (let i = 0; i < 5; i++) {
    const r = await post("northfield-steady", `What should I do after a small cut in Northfield Hall, case ${i}?`);
    assert.equal(r.status, 200, await r.clone().text());
  }
  assert.equal(await logged("northfield-steady"), 5);
  const sixth = await post("northfield-steady", "What should I do after a small cut in Northfield Hall, case 5?");
  assert.equal(sixth.status, 429);
  assert.equal(((await sixth.json()) as { error: string }).error, CEILING_TEXT);
  assert.equal(await logged("northfield-steady"), 5);
});

const holds = async (who: string) =>
  Number((await pool.query("SELECT count(*)::int AS n FROM question_holds WHERE asked_by=$1", [who])).rows[0].n);

test("[gate-18 race] no hold is left behind once the questions are answered or refused", { timeout: 60_000 }, async () => {
  for (const who of ["northfield-burst", "northfield-burst-2", "northfield-bystander", "northfield-steady"])
    assert.equal(await holds(who), 0, who);
});

test("[gate-18 race] a hold left by a cut-off request counts for one hour, like a question", { timeout: 60_000 }, async () => {
  await signIn("northfield-cut-off");
  // Four requests that were cut off before their log row (a recent hold each),
  // and one from over an hour ago that no longer counts.
  await pool.query("INSERT INTO question_holds(asked_by, held_at) SELECT $1, now() - interval '5 minutes' FROM generate_series(1,4)", ["northfield-cut-off"]);
  await pool.query("INSERT INTO question_holds(asked_by, held_at) VALUES ($1, now() - interval '61 minutes')", ["northfield-cut-off"]);
  const fifth = await post("northfield-cut-off", "Where is the nearest fire extinguisher in Northfield Hall?");
  assert.equal(fifth.status, 200, await fifth.clone().text());
  const sixth = await post("northfield-cut-off", "Where is the nearest fire extinguisher in Northfield Hall, east wing?");
  assert.equal(sixth.status, 429);
  assert.equal(((await sixth.json()) as { error: string }).error, CEILING_TEXT);
});
