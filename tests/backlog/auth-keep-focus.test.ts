// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-auth-keep-focus.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-19. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A focused field that is disabled loses keyboard focus to the page body,
// and does not get it back when it is enabled again. The sign-in, My account
// and authenticator forms disabled their fields while a request was on its
// way, so after a wrong password the person typed and nothing happened.
// Fields are now read-only while busy (the button stays disabled, so a
// second send is still stopped). Typing after a refused sign-in needs a
// keyboard check in a browser; this test checks the markup that causes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const files = [
  ["app", "sign-in", "page.tsx"],
  ["app", "(workspace)", "account", "page.tsx"],
  ["components", "TwoFactorSettings.tsx"],
];

// Every <input ...> element of a file, as source text.
function inputs(source: string) {
  return source.match(/<input\b[\s\S]*?\/>/g) ?? [];
}

for (const parts of files)
  test(`[page-19] ${parts.join("/")}: no text field is disabled while a request is on its way`, () => {
    const source = readFileSync(
      path.join(__dirname, "..", "..", "src", ...parts),
      "utf8",
    );
    const fields = inputs(source);
    assert.ok(fields.length > 0);
    for (const field of fields) {
      assert.doesNotMatch(field, /disabled=\{busy\}/, field);
    }
    assert.ok(
      fields.some((field) => /readOnly=\{busy\}/.test(field)),
      "busy fields are read-only instead",
    );
  });
