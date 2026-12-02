// Written by Claude (fix-wiring-609, Nov 30, 2026). Finding wiring-609.
// The workspace layout and AdminOnly both call pageUser() while one manager
// page renders (/admin, /reports, /upload; /assistant does the same from its
// page). Without React cache() each call runs its own getSession (cookie cache
// off) and its own user/session query. pageUser must be wrapped in cache() so
// one render reuses one lookup. The checks themselves must not change.
// Invented fixtures only (organisation Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const flat = (text: string) => text.replace(/\s+/g, " ");

test("[wiring-609] pageUser is wrapped in React cache() so one render looks the user up once", async () => {
  const code = flat(await readFile("src/lib/server-access.ts", "utf8"));
  assert.match(
    code,
    /import \{[^}]*\bcache\b[^}]*\} from "react"/,
    "server-access does not import cache from react",
  );
  assert.match(
    code,
    /export const pageUser = cache\(\s*async \(\) => currentUser\(await headers\(\)\),?\s*\)/,
    "pageUser is not wrapped in cache(), so each caller in one render runs its own sign-in lookup",
  );
});

test("[wiring-609] guard: currentUser and requireUser stay uncached, one check per request", async () => {
  const code = flat(await readFile("src/lib/server-access.ts", "utf8"));
  assert.match(code, /export async function currentUser\( requestHeaders: Headers, \)/);
  assert.match(code, /export async function requireUser\(request: Request, adminOnly = false\)/);
  assert.match(code, /export async function requireFreshAdmin\(/);
  // The session is still read fresh from the database, never from the cookie cache.
  assert.match(code, /disableCookieCache: true/);
  // A password-only session is still refused once MFA is on.
  assert.match(code, /if \(user\.twoFactorEnabled && !user\.mfa_verified\) return null;/);
});

test("[wiring-609] guard: the layout still sends a signed-out visitor away and AdminOnly still needs admin", async () => {
  const layout = flat(await readFile("src/app/(workspace)/layout.tsx", "utf8"));
  assert.match(layout, /const user = await pageUser\(\); if \(!user\) redirect\("\/sign-in"\);/);
  const adminOnly = flat(await readFile("src/components/AdminOnly.tsx", "utf8"));
  assert.match(adminOnly, /const user = await pageUser\(\); return user\?\.role === "admin" \?/);
  assert.match(adminOnly, /Administrator access required/);
});

test("[wiring-609] guard: without a cookie the visitor is signed out, no lookup at all", async () => {
  const access = await import("../../src/lib/server-access");
  assert.equal(typeof access.pageUser, "function");
  const visitor = new Headers({
    "user-agent": "Northfield kiosk 1979",
    "x-northfield-desk": "555-0142",
  });
  assert.equal(await access.currentUser(visitor), null);
});
