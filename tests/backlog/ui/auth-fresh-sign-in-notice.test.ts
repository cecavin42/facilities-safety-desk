// Written by Claude (big run, task fix-ux-511, Nov 30, 2026). Finding: ux-511.
// The authenticator form asked for the current password, and only after the
// person typed it and pressed the button did the server answer 403: "Sign out
// and sign in again before changing authenticator settings." (the sign-in must
// be from the last 15 minutes). The page now learns this up front from
// /api/account/security ("fresh") and says "For safety, sign in again first"
// with a sign-out button, instead of the password form.
// Guards: the server rule itself is unchanged (15 minutes, 403 on enable and
// disable). Invented fixtures only (Northfield, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FRESH_SIGN_IN_MS,
  signedInRecently,
} from "../../../src/lib/session-freshness";
import { SignInAgainNotice } from "../../../src/components/TwoFactorSettings";

const root = path.join(__dirname, "..", "..", "..");
const read = (...parts: string[]) =>
  readFileSync(path.join(root, ...parts), "utf8");

// A Northfield safety manager signed in at 09:00 on 12 March 1979.
const signedInAt = new Date("1979-03-12T09:00:00Z");
const minutesLater = (m: number) => signedInAt.getTime() + m * 60_000;

test("[ux-511] a sign-in 20 minutes old is not fresh, so the page can say so before the password", () => {
  assert.equal(signedInRecently(signedInAt, minutesLater(20)), false);
  assert.equal(signedInRecently(signedInAt.toISOString(), minutesLater(20)), false);
});

test("[ux-511] a sign-in 5 minutes old, or exactly 15, is still fresh (same edge as the server)", () => {
  assert.equal(signedInRecently(signedInAt, minutesLater(5)), true);
  assert.equal(signedInRecently(signedInAt, minutesLater(15)), true);
});

test("[ux-511] guard: the window stays 15 minutes, and an unreadable time is not fresh", () => {
  assert.equal(FRESH_SIGN_IN_MS, 15 * 60_000);
  assert.equal(signedInRecently("not a date", minutesLater(1)), false);
});

test("[ux-511] the notice says to sign in again first and offers a sign-out button", () => {
  const html = renderToStaticMarkup(createElement(SignInAgainNotice));
  assert.match(html, /For safety, sign in again first/);
  assert.match(html, /15 minutes/);
  assert.match(html, /<button[^>]*>Sign out<\/button>/);
});

test("[ux-511] /api/account/security reports whether the sign-in is fresh", () => {
  const route = read("src", "app", "api", "account", "security", "route.ts");
  assert.match(route, /fresh/);
  assert.match(route, /signedInRecently\(/);
  assert.match(route, /requireUser\(request\)/, "guard: still signed-in only");
});

test("[ux-511] the authenticator form is replaced by the notice when the sign-in is not fresh", () => {
  const settings = read("src", "components", "TwoFactorSettings.tsx");
  assert.match(settings, /r\.fresh !== false/);
  assert.match(settings, /!fresh[\s\S]{0,80}<SignInAgainNotice \/>/);
  assert.match(settings, /!setup && !loading && fresh && \(/);
});

test("[ux-511] guard: enable and disable still refuse a sign-in older than 15 minutes on the server", () => {
  const access = read("src", "lib", "server-access.ts");
  const fn = access.slice(access.indexOf("export async function requireFreshUser"));
  assert.match(fn.slice(0, 700), /signedInRecently\(|15 \* 60_000/);
  assert.match(fn.slice(0, 700), /Sign out and sign in again before changing authenticator settings\.",\s*403/);
  const auth = read("src", "app", "api", "auth", "[...all]", "route.ts");
  assert.match(
    auth,
    /route === "two-factor\/enable" \|\| route === "two-factor\/disable"\)\s*securityUserId = \(await requireFreshUser\(request\)\)\.id/,
  );
});
