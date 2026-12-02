// wiring-506 (Claude, Nov 30, 2026): the sign-in library switches two-step
// sign-in on or off first; if a later step in the route (reading the new
// session, marking it verified) throws, the change is already saved. The route
// must still write the audit line and must not tell the user "No change has
// been confirmed". Invented fixtures only (Northfield, 1979). Written by Claude.
process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-the-backlog-tests-0000";
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";

import { test } from "node:test";
import assert from "node:assert/strict";
import { auth } from "../../src/lib/auth";
import { POST } from "../../src/app/api/auth/[...all]/route";

type Call = { text: string; values: unknown[] };
const calls: Call[] = [];
let twoFactorEnabled = true;
const query = async (text: string, values: unknown[] = []) => {
  calls.push({ text, values });
  if (/FROM "user" u JOIN "session" s/.test(text))
    return { rows: [{ id: "northfield-1979", name: "Pat Northfield", email: "pat@northfield.example", role: "user", banned: false, twoFactorEnabled, mfa_verified: true }], rowCount: 1 };
  if (/SELECT "twoFactorEnabled" FROM "user"/.test(text))
    return { rows: [{ twoFactorEnabled }], rowCount: 1 };
  return { rows: [], rowCount: 0 };
};
// database() and auth() are created on first use, so this stand-in is in
// place before the route or the sign-in library reads it.
(globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = { query, connect: async () => ({ query, release() {} }) };

const signedIn = { user: { id: "northfield-1979" }, session: { id: "s-northfield-1979", createdAt: new Date(Date.now() - 60_000) } };
type Api = { getSession: (input: unknown) => Promise<unknown> };
const instance = auth() as unknown as { handler: (r: Request) => Promise<Response>; api: Api };

async function run(route: string, failAfterHandler: boolean) {
  calls.length = 0;
  const savedHandler = instance.handler;
  const savedGetSession = instance.api.getSession;
  let handled = false;
  instance.handler = async () => {
    handled = true;
    return new Response(JSON.stringify({ status: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  instance.api.getSession = async () => {
    // A dropped connection carries ECONNRESET, which failure() (wiring-103)
    // answers with the plain 503 retry message.
    if (handled && failAfterHandler) throw Object.assign(new Error("made-up dropped connection"), { code: "ECONNRESET" });
    return signedIn;
  };
  const logged = console.error;
  console.error = () => {};
  try {
    const r = await POST(new Request(`http://127.0.0.1:3996/api/auth/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify(route === "two-factor/disable" ? { password: "made-up-password-1979" } : { code: "123456", trustDevice: false }),
    }));
    return { status: r.status, text: await r.text() };
  } finally {
    console.error = logged;
    instance.handler = savedHandler;
    instance.api.getSession = savedGetSession;
  }
}
const audits = (action: string) => calls.filter((c) => /INSERT INTO audit_log/.test(c.text) && c.values.includes(action));

test("[wiring-506] switching two-step sign-in off is audited and not reported as unchanged when the follow-up read fails", async () => {
  twoFactorEnabled = true;
  const r = await run("two-factor/disable", true);
  assert.equal(audits("account.mfa_disabled").length, 1, "the switch-off left no audit line");
  assert.doesNotMatch(r.text, /No change has been confirmed/, r.text);
  assert.match(r.text, /changed/i, r.text);
  assert.match(r.text, /sign in again/i, r.text);
  assert.ok(calls.some((c) => /DELETE FROM "session" WHERE "userId"=\$1$/.test(c.text)), "all sessions must still be signed out");
});

test("[wiring-506] switching two-step sign-in on is audited and not reported as unchanged when the follow-up read fails", async () => {
  twoFactorEnabled = false;
  const r = await run("two-factor/verify-totp", true);
  assert.equal(audits("account.mfa_enabled").length, 1, "the enrollment left no audit line");
  assert.doesNotMatch(r.text, /No change has been confirmed/, r.text);
  assert.ok(calls.some((c) => /DELETE FROM "session" WHERE "userId"=\$1$/.test(c.text)), "all sessions must still be signed out");
});

test("[wiring-506 guard] a normal switch-off answers 200, keeps this session, signs out the others, and writes one audit line", async () => {
  twoFactorEnabled = true;
  const r = await run("two-factor/disable", false);
  assert.equal(r.status, 200, r.text);
  assert.equal(audits("account.mfa_disabled").length, 1);
  assert.ok(calls.some((c) => /DELETE FROM "session" WHERE "userId"=\$1 AND id<>\$2/.test(c.text) && c.values[1] === "s-northfield-1979"));
});

test("[wiring-506 guard] a second-factor sign-in (no setting change) that fails afterwards still answers the plain retry message, with no audit line", async () => {
  twoFactorEnabled = true;
  const r = await run("two-factor/verify-totp", true);
  assert.equal(r.status, 503, r.text);
  assert.match(r.text, /No change has been confirmed/, r.text);
  assert.equal(calls.filter((c) => /INSERT INTO audit_log/.test(c.text)).length, 0);
});
