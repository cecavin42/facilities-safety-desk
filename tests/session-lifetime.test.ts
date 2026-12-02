// auth-01 / wiring-501: a sign-in lasts 8 hours from the moment it began.
// The sign-in library keeps a session without "remember me" for one day
// whatever session.expiresIn says, so the app checks the age itself.
// Runs against a local pool database only (DATABASE_URL on 127.0.0.1, never
// the shared library database). The sign-in itself is stood in
// (auth().api.getSession); the account is invented (Northfield, 1979).
// Written by Claude (fix-wiring-501, Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";
import { auth } from "../src/lib/auth";
import { authOptions } from "../src/lib/auth-config";
import { currentUser } from "../src/lib/server-access";

process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-session-lifetime-0000";
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";
delete process.env.ASSISTANT_CLAUDE_API_KEY;
delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;

let pool: Pool;
let session: unknown = null;
const created: string[] = [];

before(async () => {
  const url = new URL(process.env.DATABASE_URL ?? "postgresql://missing");
  if (url.hostname !== "127.0.0.1" || url.port === "54331")
    throw new Error("session-lifetime needs a local pool database, not the shared one");
  pool = createPool(process.env.DATABASE_URL);
  (globalThis as { safetyDeskPool?: Pool }).safetyDeskPool = pool;
  (auth().api as unknown as { getSession: () => Promise<unknown> }).getSession =
    async () => session;
});

after(async () => {
  if (created.length)
    await pool.query('DELETE FROM "user" WHERE id = ANY($1)', [created]);
  await pool.end();
});

// An invented account and a session row that began `minutesAgo` minutes ago.
// The row's own expiresAt is one day out, as the library writes it.
async function signedIn(role: "user" | "admin", minutesAgo: number) {
  const id = `northfield-${randomUUID()}`;
  created.push(id);
  await pool.query(
    `INSERT INTO "user"(id,name,email,"emailVerified",role,banned,"createdAt","updatedAt")
     VALUES($1,'Northfield Shift Lead 1979',$2,true,$3,false,now(),now())`,
    [id, `${id}@northfield.example`, role],
  );
  const sessionId = `s-${id}`;
  await pool.query(
    `INSERT INTO "session"(id,"userId",token,"expiresAt","createdAt","updatedAt")
     VALUES($1,$2,$3,now()+interval '1 day',now()-make_interval(mins => $4::int),now())`,
    [sessionId, id, `t-${sessionId}`, minutesAgo],
  );
  session = { user: { id }, session: { id: sessionId } };
  return id;
}

const request = () => new Headers({ cookie: "fsa.session_token=t" });

test("[auth-01] a sign-in that began 8 hours and 1 minute ago is refused, though the session row runs a day", async () => {
  await signedIn("user", 8 * 60 + 1);
  assert.equal(await currentUser(request()), null, "a sign-in from 8 h 1 min ago still works");
});

test("[auth-01] the same holds for a Safety Manager (admin)", async () => {
  await signedIn("admin", 8 * 60 + 1);
  assert.equal(await currentUser(request()), null);
});

test("[auth-01 guard] a sign-in from one hour ago is accepted", async () => {
  const id = await signedIn("user", 60);
  assert.equal((await currentUser(request()))?.id, id);
});

test("[auth-01 guard] a sign-in from 7 hours 59 minutes ago is accepted", async () => {
  const id = await signedIn("admin", 7 * 60 + 59);
  assert.equal((await currentUser(request()))?.role, "admin");
  assert.equal((await currentUser(request()))?.id, id);
});

test("[auth-01 guard] no cookie, no user; the library settings stay as they were", async () => {
  assert.equal(await currentUser(new Headers()), null);
  const config = authOptions(pool);
  assert.equal(config.session.expiresIn, 60 * 60 * 8);
  assert.equal(config.session.disableSessionRefresh, true);
  assert.equal(config.session.cookieCache.enabled, false);
});
