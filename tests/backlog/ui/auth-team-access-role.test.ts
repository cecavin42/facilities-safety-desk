// Written by Claude (big run, task fix-wiring-605, Nov 30, 2026), reusing the
// repair from forrest/quality-pass 7ca7fbd. Backlog row: auth-10; finding wiring-605.
// Team access > Create account: a new account starts as Employee. Typing an
// address on the listed school domain may suggest Safety manager in words,
// but never sets the role by itself. Typing into the form in a browser is untested here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const adminDir = path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "admin");
const page = readFileSync(path.join(adminDir, "page.tsx"), "utf8");

test("[auth-10] typing an e-mail address does not change the role of the new account", () => {
  const emailInput = page.slice(page.indexOf('name="email"'), page.indexOf('name="password"'));
  assert.ok(emailInput.length > 0, "the e-mail field is on the page");
  assert.doesNotMatch(emailInput, /setRole\(/, "the e-mail field must not set the role");
  assert.doesNotMatch(page, /roleTouched/);
  assert.match(page, /name="role"[\s\S]{0,80}defaultValue="user"/, "the role select starts at Employee");
});

test("[auth-10] the team's suggestion stays, as words only", async () => {
  const { roleSuggestion, ADMIN_EMAIL_DOMAINS } = await import("../../../src/app/(workspace)/admin/role-suggestion");
  // Invented person "pat"; the domains are read from the module, not spelled here.
  assert.ok(ADMIN_EMAIL_DOMAINS.length > 0, "the team rule lists at least one domain");
  for (const domain of ADMIN_EMAIL_DOMAINS) {
    assert.match(roleSuggestion(`pat@${domain}`), /Suggested for this address: Safety manager \/ admin/);
    assert.match(roleSuggestion(` Pat@${domain.toUpperCase()} `), /stays Employee/);
  }
  assert.equal(roleSuggestion("pat@northfield.example"), "");
  assert.equal(roleSuggestion(""), "");
  assert.match(page, /aria-describedby="role-suggestion"/);
});

test("[auth-10] guard: both roles can still be chosen and are sent as before", () => {
  const select = page.slice(page.indexOf('name="role"'), page.indexOf("</select>", page.indexOf('name="role"')));
  assert.match(select, /<option value="user">Employee<\/option>/);
  assert.match(select, /<option value="admin">Safety manager \/ admin<\/option>/);
  assert.match(page, /body: JSON\.stringify\(Object\.fromEntries\(data\)\)/);
});
