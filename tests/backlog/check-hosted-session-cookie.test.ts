// Written by Claude (big run, Nov 30, 2026). Finding: robustness-406.
// npm run test:hosted used to pass its cookie check when any one Set-Cookie
// line had HttpOnly, Secure and SameSite=Lax. A weak session cookie could hide
// behind a strong sibling. The check must look at the session cookie by name,
// and every cookie sent over HTTPS must be Secure.
// Invented fixtures only (Northfield, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { assertSessionCookieAttributes } from "../../scripts/hosted-cookies";

const decoy =
  "northfield_pref=1979; Path=/; HttpOnly; Secure; SameSite=Lax";
const strongSession =
  "__Secure-fsa.session_token=northfield1979; Path=/; HttpOnly; Secure; SameSite=Lax";
const strongDontRemember =
  "__Secure-fsa.dont_remember=true; Path=/; HttpOnly; Secure; SameSite=Lax";

test("[robustness-406] a session cookie without Secure fails even beside a strong decoy", () => {
  assert.throws(() =>
    assertSessionCookieAttributes([
      decoy,
      "fsa.session_token=northfield1979; Path=/; HttpOnly; SameSite=Lax",
    ]),
  );
});

test("[robustness-406] a session cookie without HttpOnly fails", () => {
  assert.throws(() =>
    assertSessionCookieAttributes([
      decoy,
      "__Secure-fsa.session_token=northfield1979; Path=/; Secure; SameSite=Lax",
    ]),
  );
});

test("[robustness-406] a session cookie with SameSite=None fails", () => {
  assert.throws(() =>
    assertSessionCookieAttributes([
      "__Secure-fsa.session_token=northfield1979; Path=/; HttpOnly; Secure; SameSite=None",
      strongDontRemember,
    ]),
  );
});

test("[robustness-406] no session cookie at all fails", () => {
  assert.throws(() => assertSessionCookieAttributes([decoy]));
  assert.throws(() => assertSessionCookieAttributes([]));
});

test("[robustness-406] a sibling cookie without Secure fails", () => {
  assert.throws(() =>
    assertSessionCookieAttributes([
      strongSession,
      "__Secure-fsa.dont_remember=true; Path=/; HttpOnly; SameSite=Lax",
    ]),
  );
});

test("[robustness-406] attribute words inside the value do not count", () => {
  assert.throws(() =>
    assertSessionCookieAttributes([
      "__Secure-fsa.session_token=HttpOnly-Secure-samesite=lax; Path=/",
    ]),
  );
});

test("[robustness-406] guard: a good sign-in still passes", () => {
  assert.doesNotThrow(() =>
    assertSessionCookieAttributes([strongSession, strongDontRemember]),
  );
  assert.doesNotThrow(() =>
    assertSessionCookieAttributes([
      "fsa.session_token=northfield1979; Path=/; httponly; secure; samesite=lax",
    ]),
  );
});

test("[robustness-406] guard: scripts/check-hosted.ts uses the named check", () => {
  const text = readFileSync(
    path.join(__dirname, "..", "..", "scripts", "check-hosted.ts"),
    "utf8",
  );
  assert.match(text, /assertSessionCookieAttributes\(cookies\)/);
  assert.doesNotMatch(text, /cookies\.some\(/);
});
