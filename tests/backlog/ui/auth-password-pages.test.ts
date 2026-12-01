// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-auth-password-pages.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-14. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The pages where a person sets a password (My account, Recover) say the
// rule before the button is pressed, and keep the fields usable while a
// request is on its way. What needs a keyboard in a browser is noted where
// it applies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type FunctionComponent, type ReactNode } from "react";
import type { CurrentUser } from "../../../src/lib/access";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionUser } from "../../../src/components/SessionUser";
import AccountPage from "../../../src/app/(workspace)/account/page";

const Provider = SessionUser as FunctionComponent<{
  user: CurrentUser;
  children?: ReactNode;
}>;
const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

test("[page-14] My account states the 15-character rule and ties it to the new-password fields", () => {
  const html = renderToStaticMarkup(
    createElement(
      Provider,
      {
        user: {
          id: "u-1",
          name: "Pat Example",
          email: "pat@northfield.example",
          role: "user",
        },
      },
      createElement(AccountPage),
    ),
  );
  assert.match(html, /<p id="pw-rule"[^>]*>[^<]*at least 15 characters/);
  for (const name of ["newPassword", "confirmation"])
    assert.match(
      html,
      new RegExp(`<input[^>]*name="${name}"[^>]*aria-describedby="pw-rule"|<input[^>]*aria-describedby="pw-rule"[^>]*name="${name}"`),
      name,
    );
  assert.doesNotMatch(
    html,
    /<input[^>]*name="currentPassword"[^>]*aria-describedby="pw-rule"/,
  );
});

test("[page-14] Recover states the 15-character rule and ties it to both password fields", () => {
  const page = src("app", "recover", "page.tsx");
  assert.match(page, /id="pw-rule"[^>]*>\s*[^<]*at least 15 characters/);
  assert.equal(page.match(/aria-describedby="pw-rule"/g)?.length, 2);
});

// Guards (fix-ux-503, written by Claude): the hint only describes the rule;
// the limits themselves must not change on either page.
test("[page-14] guard: the password limits stay 15 to 128 on Recover and My account", () => {
  const recover = src("app", "recover", "page.tsx");
  assert.equal(recover.match(/minLength=\{15\}/g)?.length, 2);
  assert.equal(recover.match(/maxLength=\{128\}/g)?.length, 2);
  assert.equal(recover.match(/autoComplete="new-password"/g)?.length, 2);
  const account = src("app", "(workspace)", "account", "page.tsx");
  assert.match(
    account,
    /minLength=\{name === "currentPassword" \? 1 : 15\}/,
  );
  assert.match(account, /maxLength=\{128\}/);
});
