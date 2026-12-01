// Written by Claude (fix-ux-504, Nov 30, 2026). Finding ux-504.
// The sign-in page said "Wait 15 minutes" on every 429, also when the
// library's 1-minute limiter answered (X-Retry-After in seconds). Invented
// fixtures only (Northfield).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { signInErrorMessage } from "../../../src/lib/sign-in-message";

const page = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "sign-in", "page.tsx"),
  "utf8",
);
const reply = (status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ message: "Too many requests." }), {
    status,
    headers,
  });

test("[ux-504] the sign-in page takes its error text from the shared helper, not a fixed 15 minutes", () => {
  assert.ok(/signInErrorMessage\(response\)/.test(page), "page does not use signInErrorMessage(response)");
  assert.ok(!/Wait 15 minutes/.test(page), "page still hard-codes 'Wait 15 minutes'");
});

test("[ux-504] a library 429 with X-Retry-After: 40 says about 1 minute, not 15", () => {
  const text = signInErrorMessage(reply(429, { "X-Retry-After": "40" }));
  assert.doesNotMatch(text, /15 minutes/);
  assert.match(text, /about 1 minute\./);
});

test("[ux-504] guard: the per-address lock (Retry-After 900) still says 15 minutes", () => {
  assert.match(
    signInErrorMessage(reply(429, { "Retry-After": "900" })),
    /about 15 minutes/,
  );
});

test("[ux-504] guard: a 429 without a readable wait keeps the cautious 15-minute text", () => {
  const cases: Record<string, string>[] = [{}, { "Retry-After": "soon" }, { "X-Retry-After": "0" }];
  for (const headers of cases)
    assert.equal(
      signInErrorMessage(reply(429, headers)),
      "Too many attempts. Wait 15 minutes before trying again.",
    );
});

test("[ux-504] guard: wrong password and server errors keep their old text", () => {
  assert.equal(
    signInErrorMessage(reply(401)),
    "Unable to sign in. Check your email and password, or ask an administrator about access.",
  );
  assert.equal(
    signInErrorMessage(reply(503)),
    "Sign-in is not available. Ask the administrator to check the server setup.",
  );
});
