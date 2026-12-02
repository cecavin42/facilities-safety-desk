// Backlog row auth-04 (finding ux-510): on My account a password change asks
// the sign-in library to end other sessions; the library then replaces the
// caller's own session with a new one. With two-step sign-in on, that new
// session must keep the caller's two-step proof, or the next click signs the
// person out right after "Other sessions have ended."
// Written by Claude (fix-ux-510, Nov 30, 2026). No server, no database: the
// sign-in library and the database are stood in. Invented fixtures only.
process.env.BETTER_AUTH_SECRET ??= "test-secret-only-".repeat(4);
process.env.BETTER_AUTH_URL ??= "https://desk.example.invalid";

import { test } from "node:test";
import assert from "node:assert/strict";
import { auth } from "../../src/lib/auth";
import { POST } from "../../src/app/api/auth/[...all]/route";

type Session = { id: string; userId: string; mfa_verified: boolean };

// Sessions by cookie token; one Northfield account with two-step sign-in on.
function standIn(oldVerified: boolean, newUserId = "northfield-pat") {
  const sessions = new Map<string, Session>([
    ["old-token", { id: "s-old", userId: "northfield-pat", mfa_verified: oldVerified }],
    ["new-token", { id: "s-new", userId: newUserId, mfa_verified: false }],
  ]);
  const byId = (id: unknown) => [...sessions.values()].find((s) => s.id === id);
  const query = async (text: string, values: unknown[] = []) => {
    if (/FROM "user" u JOIN "session" s/.test(text)) {
      const s = byId(values[1]);
      const rows = s && s.userId === values[0]
        ? [{ id: s.userId, name: "Pat Northfield", email: "pat@northfield.example", role: "user", banned: false, twoFactorEnabled: true, mfa_verified: s.mfa_verified }]
        : [];
      return { rows, rowCount: rows.length };
    }
    if (/^SELECT mfa_verified FROM "session"/.test(text)) {
      const s = byId(values[0]);
      const rows = s && s.userId === values[1] ? [{ mfa_verified: s.mfa_verified }] : [];
      return { rows, rowCount: rows.length };
    }
    if (/^UPDATE "session" SET mfa_verified=true/.test(text)) {
      const s = byId(values[0]);
      if (s && s.userId === values[1]) s.mfa_verified = true;
      return { rows: [], rowCount: s ? 1 : 0 };
    }
    if (/^DELETE FROM "session"/.test(text)) throw new Error(`unexpected delete: ${text}`);
    return { rows: [], rowCount: 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  const instance = auth() as unknown as {
    handler: (r: Request) => Promise<Response>;
    api: { getSession: (input: { headers: Headers }) => Promise<unknown> };
  };
  instance.api.getSession = async ({ headers }) => {
    const token = /fsa\.session_token=([^;]+)/.exec(headers.get("cookie") || "")?.[1];
    const s = token ? sessions.get(token) : undefined;
    return s ? { user: { id: s.userId }, session: { id: s.id, createdAt: new Date() } } : null;
  };
  // The library's change-password: ends every session, hands back a new one.
  instance.handler = async () =>
    new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json", "set-cookie": "fsa.session_token=new-token; Path=/; HttpOnly" },
    });
  return sessions;
}

const changePassword = () =>
  new Request("https://desk.example.invalid/api/auth/change-password", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "fsa.session_token=old-token" },
    body: JSON.stringify({
      currentPassword: "Northfield-old-1979",
      newPassword: "Northfield-new-1979",
      revokeOtherSessions: true,
    }),
  });

test("[auth-04] after a password change with two-step sign-in on, the new session keeps its two-step proof", async () => {
  const sessions = standIn(true);
  const response = await POST(changePassword());
  assert.equal(response.status, 200);
  assert.equal(sessions.get("new-token")!.mfa_verified, true, "the new session has mfa_verified false, so the next click signs the person out");
});

test("[auth-04 guard] a password change never marks a session whose old session had not passed the second step", async () => {
  const sessions = standIn(false);
  // The old session is password-only, so requireUser already refuses it.
  const response = await POST(changePassword());
  assert.equal(response.status, 401);
  assert.equal(sessions.get("new-token")!.mfa_verified, false);
});

test("[auth-04 guard] a new session that belongs to another account is never marked", async () => {
  const sessions = standIn(true, "northfield-other");
  const response = await POST(changePassword());
  assert.equal(response.status, 200);
  assert.equal(sessions.get("new-token")!.mfa_verified, false);
});
