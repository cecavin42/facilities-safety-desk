// wiring-505 / backlog row auth-13: one six-digit authenticator code must
// sign in once only. The sign-in library accepts a code for about 90 seconds
// (one 30-second step either side) and keeps no record of codes used.
// This test runs the real sign-in route and the real sign-in library against
// a throw-away database (embedded PostgreSQL on a free local port), with a
// made-up Northfield account. Nothing leaves this PC. Written by Claude
// (Nov 30, 2026).
process.env.BETTER_AUTH_SECRET = "test-only-secret-for-the-totp-replay-test-1979";
process.env.BETTER_AUTH_URL = "http://127.0.0.1:3996";
process.env.AUTH_MFA_ENABLED = "1";
delete process.env.ASSISTANT_CLAUDE_API_KEY;
delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { rmSync } from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";
import { migrate } from "../scripts/database";
import { auth } from "../src/lib/auth";
import { POST } from "../src/app/api/auth/[...all]/route";

const ORIGIN = process.env.BETTER_AUTH_URL!;
const dir = path.resolve(`.test-db/totp-replay-${randomUUID()}`);
let server: EmbeddedPostgres;
let pool: Pool;

function totp(uri: string, at = Date.now()) {
  const secret = new URL(uri).searchParams.get("secret")!;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=/g, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const off = h[19] & 15;
  return ((h.readUInt32BE(off) & 0x7fffffff) % 1000000).toString().padStart(6, "0");
}

// A browser stand-in: keeps cookies and sends each request to the route.
class Browser {
  jar = new Map<string, string>();
  async post(route: string, body: unknown) {
    const response = await POST(
      new Request(`${ORIGIN}/api/auth/${route}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
        },
        body: JSON.stringify(body),
      }),
    );
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(";", 1)[0];
      const i = pair.indexOf("=");
      if (pair.slice(i + 1)) this.jar.set(pair.slice(0, i), pair.slice(i + 1));
      else this.jar.delete(pair.slice(0, i));
    }
    const text = await response.text();
    return { status: response.status, data: text ? JSON.parse(text) : null, cookies: response.headers.getSetCookie() };
  }
}

const email = "pat.rivera@northfield.example";
const password = "northfield-1979-test-only-password";
let uri = "";

before(async () => {
  const socket = createServer();
  await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("No local port");
  const port = address.port;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  server = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "test-only", port, persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
  });
  await server.initialise();
  await server.start();
  pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${port}/postgres`);
  await migrate(pool);
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = pool;
  // A made-up account with a password, created directly in the database.
  const id = `northfield-${randomUUID()}`;
  const hash = await (await auth().$context).password.hash(password);
  await pool.query(
    `INSERT INTO "user"(id,name,email,"emailVerified",role,banned,"createdAt","updatedAt") VALUES($1,'Pat Rivera',$2,true,'user',false,now(),now())`,
    [id, email],
  );
  await pool.query(
    `INSERT INTO account(id,"accountId","providerId","userId",password,"createdAt","updatedAt") VALUES($1,$2,'credential',$2,$3,now(),now())`,
    [`a-${id}`, id, hash],
  );
  // Set up the authenticator: sign in, switch two-step on, confirm a code.
  const owner = new Browser();
  assert.equal((await owner.post("sign-in/email", { email, password })).status, 200);
  const enabled = await owner.post("two-factor/enable", { password });
  assert.equal(enabled.status, 200, JSON.stringify(enabled.data));
  uri = enabled.data.totpURI;
  assert.equal((await owner.post("two-factor/verify-totp", { code: totp(uri) })).status, 200);
}, { timeout: 120_000 });

after(async () => {
  await pool?.end().catch(() => {});
  await server?.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
});

async function passwordStep() {
  // The library allows three second-step tries in ten seconds; this test is
  // about used codes, not that limit.
  await pool.query('DELETE FROM "rateLimit"');
  const b = new Browser();
  const first = await b.post("sign-in/email", { email, password });
  assert.equal(first.status, 200);
  assert.equal(first.data.twoFactorRedirect, true);
  return b;
}

test("[wiring-505] the same six digits sign in once: a second sign-in with them is refused", async () => {
  // Use a code from the next step, so the set-up code does not get in the way.
  const code = totp(uri, Date.now() + 30_000);
  const owner = await passwordStep();
  const ok = await owner.post("two-factor/verify-totp", { code });
  assert.equal(ok.status, 200);
  assert.ok(owner.jar.get("fsa.session_token"));

  const replay = await passwordStep();
  const again = await replay.post("two-factor/verify-totp", { code });
  assert.equal(again.status, 401, "a code that was already used must be refused");
  assert.match(again.data.error, /already used/i);
  // No session cookie goes back, and no session from the replay stays.
  assert.ok(!again.cookies.some((c) => /^fsa\.session_token=[^;]+/.test(c)));
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM "session" s JOIN "user" u ON u.id=s."userId" WHERE u.email=$1`,
    [email],
  );
  assert.equal(rows[0].n, 2, "the set-up session and the first sign-in only");
  // The code itself is not stored.
  const stored = await pool.query("SELECT * FROM used_totp_codes");
  assert.ok(!JSON.stringify(stored.rows).includes(code));
});

test("[wiring-505 guard] a different valid code still signs in", async () => {
  const code = totp(uri, Date.now() - 30_000);
  const b = await passwordStep();
  const ok = await b.post("two-factor/verify-totp", { code });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.ok(ok.cookies.some((c) => /^fsa\.session_token=[^;]+/.test(c)));
});

test("[wiring-505 guard] a wrong code is still refused", async () => {
  const b = await passwordStep();
  const bad = await b.post("two-factor/verify-totp", { code: "000000" === totp(uri) ? "111111" : "000000" });
  assert.notEqual(bad.status, 200);
});
