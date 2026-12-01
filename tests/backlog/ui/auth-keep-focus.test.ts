// Written by Claude (big run, task fix-ux-502, finding ux-502), reusing the
// repair on forrest/quality-pass (13ec791). Backlog row: page-19.
// A focused field that is disabled hands keyboard focus to the page body and
// does not get it back when it is enabled again. Sign in, My account and the
// authenticator form disabled their text fields while a request was on its
// way, so after a wrong password the person typed and nothing happened.
// The fields must be read-only while busy instead. Guards: the submit
// buttons stay disabled while busy, and Sign in still ignores a second send.
// Where focus really lands after a refused sign-in needs a keyboard check in
// a browser (untested here); this test checks the markup that causes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const files = [
  ["app", "sign-in", "page.tsx"],
  ["app", "(workspace)", "account", "page.tsx"],
  ["components", "TwoFactorSettings.tsx"],
];
const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

// Every <input ...> element of a file, as source text.
const inputs = (source: string) => source.match(/<input\b[\s\S]*?\/>/g) ?? [];

for (const parts of files) {
  const name = parts.join("/");
  test(`[page-19] ${name}: no text field is disabled while a request is on its way`, () => {
    const fields = inputs(src(...parts));
    assert.ok(fields.length > 0, "the form has fields");
    for (const field of fields)
      assert.doesNotMatch(field, /disabled=\{busy\}/, field);
    assert.ok(
      fields.some((field) => /readOnly=\{busy\}/.test(field)),
      "busy fields are read-only instead",
    );
  });

  test(`[page-19] guard: ${name} still disables its submit button while busy`, () => {
    assert.match(src(...parts), /<button\b[^>]*disabled=\{busy\}/);
  });
}

test("[page-19] guard: Sign in still ignores a second send while busy", () => {
  assert.match(src("app", "sign-in", "page.tsx"), /if \(busy\) return;/);
});
