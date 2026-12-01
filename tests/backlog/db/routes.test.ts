// Backlog tests that need a database: they run the app's own routes against a
// throw-away PostgreSQL on port 54346 (see _db.ts), with made-up accounts and
// a stood-in sign-in session. Written by Claude (task 06, Nov 28, 2026); the
// expectations follow the quality pass's tests for the same rows, rewritten to
// run against the live code (0f07525). Each test fails there for the reason in
// its name; [guard] tests pass there and must keep passing.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Pool } from "pg";
import { account, startDatabase, statements, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { transaction } from "../../../src/lib/db/repository";
import { createPool } from "../../../src/lib/db/pool";
import { migrate } from "../../../scripts/database";
import { POST as ask } from "../../../src/app/api/ask/route";
import { POST as signInRoute } from "../../../src/app/api/auth/[...all]/route";
import { POST as createAccount } from "../../../src/app/api/admin/users/route";
import { GET as sourceFile } from "../../../src/app/api/sources/[id]/file/route";
import { requireFreshAdmin } from "../../../src/lib/server-access";
import { verifyPassword } from "better-auth/crypto";

let pool: Pool;
let session: unknown = null;
const api = () => auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
before(async () => {
  pool = await startDatabase();
  api().getSession = async () => session;
}, { timeout: 120_000 });
after(stopDatabase);

const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://127.0.0.1:3996${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "fsa.session_token=t", ...headers },
    body: JSON.stringify(body),
  });

test("[gate-18] one account cannot ask without limit: within 150 questions in a row some are refused with 429", { timeout: 120_000 }, async () => {
  session = await account(pool, "employee-limit", "user");
  let refused = 0;
  for (let i = 0; i < 150 && !refused; i++) {
    const r = await ask(post("/api/ask", { question: `What should I do if I am injured at work? ${i}` }));
    if (r.status === 429) refused++;
    else assert.equal(r.status, 200, await r.text());
  }
  assert.ok(refused > 0, "150 questions from one account were all answered, each one a possible model call");
});

test("[gate-18] with ASSISTANT_QUESTIONS_PER_HOUR=3 the fourth question in an hour gets a plain 429; another account still asks", { timeout: 60_000 }, async () => {
  const original = process.env.ASSISTANT_QUESTIONS_PER_HOUR;
  process.env.ASSISTANT_QUESTIONS_PER_HOUR = "3";
  try {
    session = await account(pool, "employee-northfield-3", "user");
    for (let i = 0; i < 3; i++) {
      const r = await ask(post("/api/ask", { question: `Where is the first aid kit in Northfield Hall? ${i}` }));
      assert.equal(r.status, 200, await r.text());
    }
    const refused = await ask(post("/api/ask", { question: "Where is the first aid kit in Northfield Hall? 3" }));
    assert.equal(refused.status, 429);
    const { error } = (await refused.json()) as { error: string };
    assert.match(error, /3 questions in the last hour/);
    assert.match(error, /In an emergency, call 911\./);
    // [gate-18 guard] the ceiling is per account.
    session = await account(pool, "employee-northfield-4", "user");
    const other = await ask(post("/api/ask", { question: "Where is the first aid kit in Northfield Hall?" }));
    assert.equal(other.status, 200, await other.text());
  } finally {
    if (original === undefined) delete process.env.ASSISTANT_QUESTIONS_PER_HOUR;
    else process.env.ASSISTANT_QUESTIONS_PER_HOUR = original;
  }
});

test("[gate-19] one question reads the whole library (every passage) at most once", async () => {
  session = await account(pool, "employee-reads", "user");
  const start = statements.length;
  const r = await ask(post("/api/ask", { question: "How often does a forklift need inspection?" }));
  assert.equal(r.status, 200);
  const reads = statements.slice(start).filter((s) => /FROM source_versions/i.test(s) && /\bpassages\b/.test(s)).length;
  assert.ok(reads <= 1, `the library's passages were read ${reads} times for one question`);
});

test("[auth-01] a sign-in that began more than 8 hours ago is no longer accepted", async () => {
  session = await account(pool, "manager-shift", "admin", 8 * 60 + 1);
  const r = await ask(post("/api/ask", { question: "How often does a forklift need inspection?" }));
  assert.equal(r.status, 401, "a sign-in from 8 hours and 1 minute ago still works");
});

test("[auth-01 guard] a sign-in from one hour ago is accepted", async () => {
  session = await account(pool, "manager-fresh", "admin", 60);
  const r = await ask(post("/api/ask", { question: "How often does a forklift need inspection?" }));
  assert.equal(r.status, 200);
});

test("[auth-02] ten wrong passwords from one computer do not lock the owner out on another computer", async () => {
  const instance = auth() as unknown as { handler: (r: Request) => Promise<Response> };
  const original = instance.handler;
  // The sign-in library is stood in: only the right password signs in.
  instance.handler = async (r: Request) => {
    const body = (await r.json()) as { password?: string };
    const ok = body.password === "the-right-password-123";
    return new Response(JSON.stringify(ok ? { ok } : { error: "Invalid email or password." }), {
      status: ok ? 200 : 401, headers: { "content-type": "application/json" },
    });
  };
  try {
    const signIn = (password: string, address: string) =>
      signInRoute(post("/api/auth/sign-in/email", { email: "owner@northfield.example", password }, { "x-forwarded-for": address, cookie: "" }));
    for (let i = 0; i < 11; i++) await signIn("wrong-guess", "203.0.113.7");
    const owner = await signIn("the-right-password-123", "198.51.100.20");
    assert.notEqual(owner.status, 429, "the owner's right password is refused for 15 minutes after a stranger's guesses");
  } finally {
    instance.handler = original;
  }
});

test("[plat-03] a connection dropped inside a transaction fails that request only, with no uncaught error", { timeout: 30_000 }, async () => {
  const other = createPool("postgresql://postgres:test-only@127.0.0.1:54346/postgres");
  const uncaught: unknown[] = [];
  const listen = (error: unknown) => uncaught.push(error);
  process.on("uncaughtException", listen);
  const logged = console.error;
  console.error = () => {};
  try {
    const pidOf = async (client: { query: Pool["query"] }) =>
      (await client.query("SELECT pg_backend_pid() AS pid")).rows[0].pid as number;
    await assert.rejects(() => transaction(pool, async (client) => {
      await other.query("SELECT pg_terminate_backend($1)", [await pidOf(client)]);
      await new Promise((resolve) => setTimeout(resolve, 300));
      await client.query("SELECT 1");
    }));
    await assert.rejects(() => transaction(pool, async (client) => {
      const pid = await pidOf(client);
      setTimeout(() => void other.query("SELECT pg_terminate_backend($1)", [pid]), 200);
      await client.query("SELECT pg_sleep(5)");
    }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(uncaught.map(String), []);
    assert.equal((await pool.query("SELECT 1 AS one")).rows[0].one, 1);
  } finally {
    console.error = logged;
    process.off("uncaughtException", listen);
    await other.end();
  }
});

test("[rec-08 guard] a failing migration changes nothing, and a migration changed after it was applied is refused", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "fsd-backlog-migrations-"));
  const home = process.cwd();
  try {
    await cp(path.join(home, "db/migrations"), path.join(folder, "db/migrations"), { recursive: true });
    await writeFile(path.join(folder, "db/migrations/999_made_up_broken.sql"), "CREATE TABLE made_up_probe (id integer);\nSELECT 1/0;\n");
    process.chdir(folder);
    await assert.rejects(() => migrate(pool), /division by zero/);
    assert.equal((await pool.query("SELECT to_regclass('made_up_probe') AS t")).rows[0].t, null, "half of a failed migration stayed");
    await writeFile(path.join(folder, "db/migrations/999_made_up_broken.sql"), "SELECT 1;\n");
    await writeFile(path.join(folder, "db/migrations/001_shared_storage.sql"), "-- changed after it was applied\n");
    await assert.rejects(() => migrate(pool), /changed/i, "a migration changed after it was applied is not noticed");
  } finally {
    process.chdir(home);
    await rm(folder, { recursive: true, force: true });
  }
});

// Round 2 (Claude, Nov 29, 2026): the sign-in library's createUser checks the
// session again with its own cookie reader, which cannot see this file's
// stood-in session, so it used to refuse every address as "unauthorized"
// before it looked at the address; the test then failed for that reason.
// While these two tests run, createUser is called without the request's
// headers: the route has already checked the administrator
// (requireFreshAdmin), and the library then checks the address as it does in
// production. The guard shows that a well-formed address goes through.
async function withLibraryAddressCheck(run: () => Promise<void>) {
  const lib = auth().api as unknown as { createUser: (input: { headers?: unknown; body: unknown }) => Promise<unknown> };
  const original = lib.createUser;
  lib.createUser = (input) => original({ body: input.body });
  try {
    await run();
  } finally {
    lib.createUser = original;
  }
}

test("[auth-09] a mistyped e-mail in Create account is refused as a mistyped e-mail, not as 'service unavailable, retry'", async () => {
  session = await account(pool, "manager-create", "admin", 1);
  await withLibraryAddressCheck(async () => {
    const r = await createAccount(post("/api/admin/users", { name: "Grounds Worker", email: "grounds..worker@northfield.example", password: "a-long-test-password-1", role: "user" }));
    const text = await r.text();
    assert.notEqual(r.status, 503, text);
    assert.doesNotMatch(text, /retry/i, text);
    assert.ok(r.status >= 400 && r.status < 500, `a mistyped address must be refused (got ${r.status} ${text})`);
  });
});

test("[auth-09 guard] a well-formed e-mail in Create account makes the account", async () => {
  session = await account(pool, "manager-create-ok", "admin", 1);
  await withLibraryAddressCheck(async () => {
    const r = await createAccount(post("/api/admin/users", { name: "Grounds Worker", email: "grounds.worker@northfield.example", password: "a-long-test-password-1", role: "user" }));
    assert.equal(r.status, 201, await r.text());
  });
});

// wiring-402 (backlog row auth-17), written by Claude, Nov 30, 2026: creating an
// account wrote the user, its password and the audit line one after another.
// A failure in between answered "No change has been confirmed" while the
// address was already taken. A trigger in this throw-away database makes one
// of those writes fail for one invented address only.
async function failWritesFor(table: "account" | "audit_log", email: string) {
  const column = table === "account" ? `NEW."userId"` : "NEW.target_id";
  await pool.query(`CREATE OR REPLACE FUNCTION test_402_fail() RETURNS trigger AS $f$ BEGIN
    IF (SELECT email FROM "user" WHERE id=${column})='${email}' THEN RAISE EXCEPTION 'test: write refused'; END IF;
    RETURN NEW; END $f$ LANGUAGE plpgsql`);
  await pool.query(`CREATE TRIGGER test_402_fail BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION test_402_fail()`);
  return () => pool.query(`DROP TRIGGER test_402_fail ON ${table}`);
}
const newAccount = (email: string) =>
  post("/api/admin/users", { name: "Ada Northfield", email, password: "a-long-test-password-1979", role: "user" });
const usersWith = async (email: string) =>
  (await pool.query('SELECT id FROM "user" WHERE email=$1', [email])).rowCount;

for (const table of ["account", "audit_log"] as const) {
  test(`[wiring-402] when the ${table === "account" ? "password" : "audit line"} cannot be written, no half-made account is left and the address can be used again`, async () => {
    session = await account(pool, `manager-402-${table}`, "admin", 1);
    const email = `ada.${table.replace("_", "")}@northfield.example`;
    await withLibraryAddressCheck(async () => {
      const restore = await failWritesFor(table, email);
      try {
        const r = await createAccount(newAccount(email));
        assert.ok(r.status >= 500, `a failed write must not be reported as created (got ${r.status})`);
      } finally {
        await restore();
      }
      assert.equal(await usersWith(email), 0, "the failed request left an account behind; the address is now taken");
      const again = await createAccount(newAccount(email));
      assert.equal(again.status, 201, await again.text());
    });
  });
}

test("[wiring-402 guard] a created account has its password sign-in and its audit line, written by the manager who made it", async () => {
  session = await account(pool, "manager-402-ok", "admin", 1);
  const email = "ada.complete@northfield.example";
  await withLibraryAddressCheck(async () => {
    const r = await createAccount(newAccount(email));
    const text = await r.text();
    assert.equal(r.status, 201, text);
    const { id } = JSON.parse(text) as { id: string };
    const { rows: [user] } = await pool.query('SELECT name,role,COALESCE(banned,false) AS banned,"emailVerified" FROM "user" WHERE id=$1', [id]);
    assert.deepEqual(user, { name: "Ada Northfield", role: "user", banned: false, emailVerified: false });
    const { rows: accounts } = await pool.query(`SELECT password FROM "account" WHERE "userId"=$1 AND "providerId"='credential' AND "accountId"=$1`, [id]);
    assert.equal(accounts.length, 1);
    assert.notEqual(accounts[0].password, "a-long-test-password-1979", "the password is stored as written");
    assert.ok(await verifyPassword({ hash: accounts[0].password, password: "a-long-test-password-1979" }), "the stored password does not sign in");
    const audit = await pool.query("SELECT 1 FROM audit_log WHERE actor_id=$1 AND action='account.created' AND target_id=$2", ["manager-402-ok", id]);
    assert.equal(audit.rowCount, 1);
    const twice = await createAccount(newAccount(email));
    assert.equal(twice.status, 409, await twice.text());
  });
});

test("[auth-11] a preview that shares the live database does not reach it from the sign-in route", async () => {
  const saved = { VERCEL_ENV: process.env.VERCEL_ENV, PREVIEW_DB_SETUP: process.env.PREVIEW_DB_SETUP };
  process.env.VERCEL_ENV = "preview";
  delete process.env.PREVIEW_DB_SETUP;
  const start = statements.length;
  try {
    await signInRoute(post("/api/auth/sign-in/email", { email: "someone@northfield.example", password: "whatever-it-is" }, { cookie: "" }));
    const touched = statements.slice(start).filter((s) => /auth_attempts|"user"|session/i.test(s));
    assert.deepEqual(touched, [], "unreviewed preview code writes sign-in counts into the live database");
  } finally {
    if (saved.VERCEL_ENV === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = saved.VERCEL_ENV;
    if (saved.PREVIEW_DB_SETUP !== undefined) process.env.PREVIEW_DB_SETUP = saved.PREVIEW_DB_SETUP;
  }
});

// Test gaps (auth-16, docs-03): the live code is right here, but no test said
// so. These guards pass on the live code and fail if the rule is removed.
test("[auth-16 guard] account changes need a sign-in from the last 15 minutes, and an Employee is refused them", async () => {
  session = await account(pool, "manager-14", "admin", 14);
  assert.equal((await requireFreshAdmin(post("/api/admin/users", {}))).id, "manager-14");
  session = await account(pool, "manager-16", "admin", 16);
  await assert.rejects(requireFreshAdmin(post("/api/admin/users", {})), (e: { status?: number }) => e.status === 403);
  session = await account(pool, "employee-fresh", "user", 1);
  await assert.rejects(requireFreshAdmin(post("/api/admin/users", {})), (e: { status?: number }) => e.status === 403);
});

test("[docs-03 guard] a signed-out visitor is refused a document's file", async () => {
  session = null;
  const { rows: [version] } = await pool.query("SELECT id FROM source_versions LIMIT 1");
  const r = await sourceFile(new Request(`http://127.0.0.1:3996/api/sources/${version.id}/file`), { params: Promise.resolve({ id: version.id }) } as never);
  assert.equal(r.status, 401);
});

// safety-501 (written by Claude, Nov 30, 2026): exporting the incident register
// (names, e-mails, injury text) must leave one audit entry. Invented fixtures.
test("[safety-501] exporting the records writes exactly one records.exported audit entry", async () => {
  const { POST: exportLog } = await import("../../../src/app/api/records/export-log/route");
  session = await account(pool, "northfield-manager-501", "admin");
  const r = await exportLog(post("/api/records/export-log", { count: 2, from: "records" }));
  assert.equal(r.status, 200, await r.text());
  const { rows } = await pool.query("SELECT action, details FROM audit_log WHERE actor_id=$1", ["northfield-manager-501"]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].action, "records.exported");
  const details = typeof rows[0].details === "string" ? JSON.parse(rows[0].details) : rows[0].details;
  assert.deepEqual(details, { count: 2, from: "records" });
});

test("[safety-501 guard] a signed-out export log is refused and writes nothing; a bad count is refused", async () => {
  const { POST: exportLog } = await import("../../../src/app/api/records/export-log/route");
  const before = (await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE action='records.exported'")).rows[0].n;
  session = null;
  assert.equal((await exportLog(post("/api/records/export-log", { count: 1, from: "records" }))).status, 401);
  session = await account(pool, "northfield-employee-501", "user");
  assert.equal((await exportLog(post("/api/records/export-log", { count: -1, from: "records" }))).status, 400);
  assert.equal((await exportLog(post("/api/records/export-log", { count: 1, from: "elsewhere" }))).status, 400);
  const after = (await pool.query("SELECT count(*)::int AS n FROM audit_log WHERE action='records.exported'")).rows[0].n;
  assert.equal(after, before);
});

// safety-402: a lone surrogate (a broken character code) used to pass the
// route and reach the model and embeddings requests as-is, while the log got
// U+FFFD instead. Invented fixtures only. Written by Claude (Nov 30, 2026).
const loggedQuestions = async (who: string) =>
  (await pool.query("SELECT question FROM question_log WHERE asked_by=$1", [who])).rows.map((r: { question: string }) => r.question);

test("[safety-402] a question with a broken character code is refused with 400 and nothing is logged", async () => {
  session = await account(pool, "employee-northfield-402", "user");
  const r = await ask(post("/api/ask", { question: "Is a spill kit required at Northfield\ud800?" }));
  assert.equal(r.status, 400, "a question holding a lone surrogate was accepted and sent on as-is");
  assert.match(((await r.json()) as { error?: string }).error ?? "", /hidden characters/i);
  assert.deepEqual(await loggedQuestions("employee-northfield-402"), []);
});

test("[safety-402 guard] a well-formed question with accents and an emoji is answered and logged exactly as asked", async () => {
  session = await account(pool, "employee-northfield-402b", "user");
  const question = "Où is the Northfield café spill kit from 1979? 🧯 Call 555-0142?";
  const r = await ask(post("/api/ask", { question }));
  assert.equal(r.status, 200, await r.text());
  assert.deepEqual(await loggedQuestions("employee-northfield-402b"), [question]);
});
