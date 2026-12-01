// Written by Claude (big run task fix-ux-505, Nov 30, 2026). Finding ux-505.
// After ten minutes the pending two-factor sign-in expires and better-auth
// answers 401 INVALID_TWO_FACTOR_COOKIE, "Invalid two factor cookie". The
// verify page showed that text as is. It must say plainly to start again.
// Invented fixtures only (Northfield, 555-01xx, 1979). Not run in a browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { api, verifyErrorText } from "../../../src/lib/client-api";

const verifyPage = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "verify", "page.tsx"),
  "utf8",
);

async function verifyFailure(status: number, body: Record<string, unknown>) {
  const original = global.fetch;
  try {
    global.fetch = async () => Response.json(body, { status });
    // No window on purpose: a redirect would throw a different error.
    await api(
      "/api/auth/two-factor/verify-totp",
      { method: "POST", body: JSON.stringify({ code: "123456" }) },
      { redirectOnUnauthorized: false },
    );
  } catch (e) {
    return e;
  } finally {
    global.fetch = original;
  }
  throw new Error("expected the verify call to fail");
}

test("[ux-505] an expired pending sign-in reads as plain words, not library jargon", async () => {
  const e = await verifyFailure(401, {
    code: "INVALID_TWO_FACTOR_COOKIE",
    message: "Invalid two factor cookie",
  });
  const text = verifyErrorText(e);
  assert.doesNotMatch(text, /two factor cookie/i);
  assert.match(text, /waited too long/);
  assert.match(text, /Start sign-in again/);
});

test("[ux-505] the verify page shows its errors through verifyErrorText", () => {
  assert.match(verifyPage, /setError\(verifyErrorText\(e\)\)/);
  assert.match(verifyPage, /<a href="\/sign-in"[^>]*>\s*Start sign-in again/);
});

test("[ux-505 guard] a wrong code still shows the server's own message", async () => {
  const e = await verifyFailure(401, {
    code: "INVALID_CODE",
    message: "Invalid verification code",
  });
  assert.equal(verifyErrorText(e), "Invalid verification code");
});

test("[ux-505 guard] other failures keep their message; unknown throws get a fallback", async () => {
  const e = await verifyFailure(429, {
    message: "Too many attempts from Northfield desk 555-0142",
  });
  assert.ok(e instanceof Error);
  assert.equal(
    verifyErrorText(e),
    "Too many attempts from Northfield desk 555-0142",
  );
  assert.equal(verifyErrorText("1979"), "Verification failed.");
});
