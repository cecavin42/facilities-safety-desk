// database-103: sign-in counts (auth_attempts) whose window ran out long ago
// are removed, and resets_at has an index for that clean-up. The guards keep
// what must not change: ten wrong tries still lock an address for 15 minutes,
// and a right password still clears that address's count. A throw-away
// PostgreSQL on a free local port, invented addresses at northfield.example
// only; the sign-in library is stood in (only the right password signs in).
// Written by Claude (fix-database-103, Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";
import { migrate } from "../scripts/database";
import { auth } from "../src/lib/auth";
import { POST as signInRoute } from "../src/app/api/auth/[...all]/route";

process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-the-auth-attempts-test-1979";
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3997";
delete process.env.VERCEL_ENV;

const RIGHT = "northfield-right-password-1979";
const dir = path.resolve(`.test-db/auth-attempts-${randomUUID()}`);
let server: EmbeddedPostgres;
let pool: Pool;
let original: ((r: Request) => Promise<Response>) | undefined;
const instance = () => auth() as unknown as { handler: (r: Request) => Promise<Response> };
const keyOf = (email: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(email.trim().toLowerCase()).digest("hex");
const signIn = (email: string, password: string) =>
  signInRoute(
    new Request("http://127.0.0.1:3997/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "" },
      body: JSON.stringify({ email, password }),
    }),
  );
const count = async (where: string, params: unknown[] = []) =>
  Number((await pool.query(`SELECT count(*)::int AS n FROM auth_attempts WHERE ${where}`, params)).rows[0].n);

before(async () => {
  const socket = createServer();
  await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("No local port");
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  server = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "test-only", port: address.port, persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
  });
  await server.initialise();
  await server.start();
  pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${address.port}/postgres`);
  await migrate(pool);
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = pool;
  original = instance().handler;
  instance().handler = async (r: Request) => {
    const body = (await r.json()) as { password?: string };
    const ok = body.password === RIGHT;
    return new Response(JSON.stringify(ok ? { ok } : { error: "Invalid email or password." }), {
      status: ok ? 200 : 401, headers: { "content-type": "application/json" },
    });
  };
}, { timeout: 120_000 });

after(async () => {
  if (original) instance().handler = original;
  await pool?.end().catch(() => {});
  await server?.stop().catch(() => {});
  // Windows may hold the folder a moment after PostgreSQL stops.
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {}
});

test("[database-103] sign-in counts that ran out more than a day ago are removed at the next sign-in try", async () => {
  await pool.query("DELETE FROM auth_attempts");
  for (let i = 0; i < 20; i++) await signIn(`mistyped-${i}@northfield.example`, "wrong-guess");
  assert.equal(await count("true"), 20, "each address tried leaves one count");
  // The 20 windows ran out two days ago (as if nobody came back).
  await pool.query("UPDATE auth_attempts SET resets_at = now() - interval '2 days'");
  await signIn("someone-else@northfield.example", "wrong-guess");
  assert.equal(
    await count("resets_at < now() - interval '1 day'"),
    0,
    "every made-up or mistyped address leaves a row that nothing removes",
  );
});

test("[database-103] resets_at has an index for the clean-up", async () => {
  const { rows } = await pool.query(
    "SELECT indexdef FROM pg_indexes WHERE tablename = 'auth_attempts' AND indexdef ~* '\\(resets_at\\)'",
  );
  assert.equal(rows.length, 1, "the clean-up reads the whole table to find old counts");
});

test("[database-103 guard] a count that ran out 16 minutes ago is kept and starts again at 1 for that address", async () => {
  await pool.query("DELETE FROM auth_attempts");
  const email = "returning@northfield.example";
  await pool.query("INSERT INTO auth_attempts(key,attempts,resets_at) VALUES($1,10,now() - interval '16 minutes')", [keyOf(email)]);
  await signIn("someone-else@northfield.example", "wrong-guess");
  assert.equal(await count("key = $1", [keyOf(email)]), 1, "a count from 16 minutes ago was removed");
  const response = await signIn(email, "wrong-guess");
  assert.equal(response.status, 401);
  const { rows } = await pool.query("SELECT attempts FROM auth_attempts WHERE key = $1", [keyOf(email)]);
  assert.equal(rows[0].attempts, 1);
});

test("[database-103 guard] ten wrong tries still lock an address, and the right password still clears only its count", async () => {
  await pool.query("DELETE FROM auth_attempts");
  const email = "Owner.555-0142@Northfield.example";
  await signIn("bystander@northfield.example", "wrong-guess");
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push((await signIn(email, "wrong-guess")).status);
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
  assert.equal(statuses[10], 429, "the eleventh wrong try within 15 minutes is no longer refused");
  await pool.query("UPDATE auth_attempts SET attempts = 3 WHERE key = $1", [keyOf(email)]);
  assert.equal((await signIn(email, RIGHT)).status, 200);
  assert.equal(await count("key = $1", [keyOf(email)]), 0, "a right password leaves the count in place");
  assert.equal(await count("key = $1", [keyOf("bystander@northfield.example")]), 1, "another address's live count was removed");
});
