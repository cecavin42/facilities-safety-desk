// wiring-502 / backlog row auth-02, the part that weakens nothing: after ten
// wrong passwords an account is locked for 15 minutes, and a recovery link
// issued by a Safety manager did not lift that lock, so the person was still
// refused right after setting a new password. A used recovery link now also
// clears the account's count of wrong passwords. The lock itself (10 tries per
// account in 15 minutes, from any computer) is unchanged. Throw-away
// PostgreSQL (see _db.ts), made-up accounts (Northfield); the sign-in library
// is stood in (only the current right password signs in).
// Written by Claude (limits-under-load, night of Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { account, startDatabase, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { redeemRecovery } from "../../../src/lib/recovery";
import { POST as signInRoute } from "../../../src/app/api/auth/[...all]/route";

let pool: Pool;
const right = new Map<string, string>();
const instance = () => auth() as unknown as { handler: (r: Request) => Promise<Response> };
let original: ((r: Request) => Promise<Response>) | undefined;

before(async () => {
  pool = await startDatabase();
  await account(pool, "northfield-manager", "admin");
  original = instance().handler;
  instance().handler = async (r: Request) => {
    const body = (await r.json()) as { email?: string; password?: string };
    const ok = typeof body.email === "string" && right.get(body.email.toLowerCase()) === body.password;
    return new Response(JSON.stringify(ok ? { ok } : { error: "Invalid email or password." }), {
      status: ok ? 200 : 401,
      headers: { "content-type": "application/json" },
    });
  };
}, { timeout: 120_000 });
after(async () => {
  if (original) instance().handler = original;
  await stopDatabase();
});

const signIn = (email: string, password: string, address: string) =>
  signInRoute(
    new Request("http://127.0.0.1:3996/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": address, cookie: "" },
      body: JSON.stringify({ email, password }),
    }),
  );

async function lockedOwner(id: string) {
  await account(pool, id, "user");
  await pool.query(
    `INSERT INTO account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES($1,$2,'credential',$2,'not-a-real-hash',now(),now())`,
    [`acc-${id}`, id],
  );
  const email = `${id}@northfield.example`;
  right.set(email, "the-old-password-1979");
  for (let i = 0; i < 10; i++) assert.equal((await signIn(email, "wrong-guess", "203.0.113.7")).status, 401);
  const refused = await signIn(email, "wrong-guess", "203.0.113.7");
  assert.equal(refused.status, 429, "the lock after ten wrong passwords is part of the guard");
  return email;
}

async function recoveryLink(id: string) {
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    "INSERT INTO account_recovery(token_hash,user_id,issued_by,expires_at) VALUES($1,$2,'northfield-manager',now()+interval '1 hour')",
    [createHash("sha256").update(token).digest("hex"), id],
  );
  return token;
}

test("[wiring-502] after a recovery link is used, the owner signs in at once with the new password", { timeout: 60_000 }, async () => {
  const email = await lockedOwner("northfield-owner");
  const token = await recoveryLink("northfield-owner");
  await redeemRecovery(token, "a-new-password-for-1979-x");
  right.set(email, "a-new-password-for-1979-x");
  const r = await signIn(email, "a-new-password-for-1979-x", "198.51.100.20");
  assert.equal(r.status, 200, await r.clone().text());
});

test("[wiring-502 guard] the lock itself is unchanged: the right password is refused from another computer while locked", { timeout: 60_000 }, async () => {
  const email = await lockedOwner("northfield-locked");
  const r = await signIn(email, "the-old-password-1979", "198.51.100.21");
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("retry-after"), "900");
  assert.match(((await r.json()) as { error: string }).error, /Too many sign-in attempts\. Try again in 15 minutes\./);
});

test("[wiring-502] a recovery link lifts its own account's lock; [guard] not another account's, and a wrong link lifts nothing",{ timeout: 60_000 }, async () => {
  const a = await lockedOwner("northfield-a");
  const b = await lockedOwner("northfield-b");
  await assert.rejects(() => redeemRecovery(randomBytes(32).toString("base64url"), "a-new-password-for-1979-y"), /invalid, expired, or already used/);
  assert.equal((await signIn(a, "the-old-password-1979", "198.51.100.22")).status, 429);
  await redeemRecovery(await recoveryLink("northfield-a"), "a-new-password-for-1979-z");
  right.set(a, "a-new-password-for-1979-z");
  assert.equal((await signIn(a, "a-new-password-for-1979-z", "198.51.100.22")).status, 200);
  assert.equal((await signIn(b, "the-old-password-1979", "198.51.100.23")).status, 429);
});
