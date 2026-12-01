// Written by Claude (fix-ux-706, big run, Nov 30, 2026). Finding ux-706,
// backlog row page-14: the Recover page states the 15 to 128 character
// password rule before the person types, and both password fields point to
// it with aria-describedby. The form only shows once a token is read from
// the address in the browser, so this checks the page source; how a screen
// reader announces the fields is untested here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "recover", "page.tsx"),
  "utf8",
);
const inputs = page.match(/<input[\s\S]*?\/>/g) ?? [];

test("[ux-706] Recover states the 15 to 128 character rule inside the form", () => {
  const form = page.slice(page.indexOf("<form"), page.indexOf("</form>"));
  const hint = form.match(/<p id="pw-rule"[^>]*>([^<]*)<\/p>/);
  assert.ok(hint, "no hint with id pw-rule inside the form");
  assert.match(hint[1], /15 characters/);
  assert.match(hint[1], /128/);
  assert.ok(
    form.indexOf('id="pw-rule"') < form.indexOf("<input"),
    "the rule must come before the first field",
  );
});

test("[ux-706] both password fields point to the rule", () => {
  const pw = inputs.filter((i) => /type="password"/.test(i));
  assert.equal(pw.length, 2);
  for (const i of pw) assert.match(i, /aria-describedby="pw-rule"/);
});

test("[ux-706] guard: the field limits, labels and wording stay as they were", () => {
  const pw = inputs.filter((i) => /type="password"/.test(i));
  for (const i of pw) {
    assert.match(i, /minLength=\{15\}/);
    assert.match(i, /maxLength=\{128\}/);
    assert.match(i, /autoComplete="new-password"/);
    assert.match(i, /\brequired\b/);
  }
  assert.match(page, /New password\s*<input/);
  assert.match(page, /Confirm new password\s*<input/);
  assert.match(page, /Set password and sign out other sessions/);
  assert.match(page, /The passwords do not match\./);
});
