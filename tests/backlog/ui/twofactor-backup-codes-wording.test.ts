// Written by Claude (fix-ux-512, Nov 30, 2026). Finding ux-512.
// The authenticator set-up says "backup codes" in the box, the checkbox and
// on the sign-in page, but the success message said "recovery codes".
// "Recovery" is the name of the administrator's one-time recovery link
// (the Recover page), so the authenticator text must use "backup codes" only.
// The success message appears only after the set-up request succeeds, so it
// is checked in the component source; the visual check in a browser is untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

const settings = src("components", "TwoFactorSettings.tsx");
const verify = src("app", "verify", "page.tsx");
const recover = src("app", "recover", "page.tsx");

test("[ux-512] set-up success message tells people to save the backup codes", () => {
  assert.match(
    settings,
    /Authenticator protection is enabled\. Save the backup codes privately before leaving this page\./,
  );
});

test("[ux-512] no authenticator text calls the backup codes 'recovery codes'", () => {
  assert.doesNotMatch(settings, /recovery codes?/i);
  assert.doesNotMatch(verify, /recovery codes?/i);
});

test("[ux-512] guard: existing backup-code wording stays the same", () => {
  assert.match(settings, /Backup codes — save privately/);
  assert.match(settings, /I have saved my backup codes/);
  assert.match(settings, /an unused backup code\./);
  assert.match(verify, /Use a backup code/);
  assert.match(verify, /Enter one unused backup code\./);
});

test("[ux-512] guard: the administrator recovery page keeps its own name", () => {
  assert.match(recover, /Recover your account/);
});
