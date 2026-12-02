// Finding ux-707 (backlog row page-19), written by Claude, Nov 30, 2026.
// Sign in: the e-mail and password fields had disabled={busy}. A focused
// field that becomes disabled hands focus to the page body and does not get
// it back, so after a refused sign-in (example: facilities@northfield.test,
// wrong password, Enter) the person typed again and nothing happened.
// The fields are now read-only while busy, so focus stays where it was.
// Guards: the submit button stays disabled while busy, a second send is
// still ignored, and the error still reaches screen readers.
// What this checks is the markup; the focus itself in a real browser is
// untested here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const source = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "sign-in", "page.tsx"),
  "utf8",
);

function input(id: string) {
  const match = source.match(
    new RegExp(`<input\\b(?:(?!/>)[\\s\\S])*?id="${id}"[\\s\\S]*?/>`),
  );
  assert.ok(match, `field ${id} is on the page`);
  return match[0];
}

for (const id of ["signin-email", "signin-password"])
  test(`[ux-707] sign-in field ${id} keeps keyboard focus while signing in`, () => {
    const field = input(id);
    assert.doesNotMatch(field, /\sdisabled=/, `${id} is still disabled while busy`);
    assert.match(field, /readOnly=\{busy\}/, `${id} is read-only while busy`);
  });

test("[ux-707] guard: the submit button stays disabled while signing in", () => {
  const button = source.match(/<button className="btn-primary signin-submit"[^>]*>/);
  assert.ok(button, "submit button is on the page");
  assert.match(button[0], /disabled=\{busy\}/);
});

test("[ux-707] guard: a second send while busy is still ignored", () => {
  const guard = source.indexOf("if (busy) return;");
  const start = source.indexOf("setBusy(true);");
  assert.ok(guard > 0 && start > guard, "busy check comes before setBusy(true)");
});

test("[ux-707] guard: a refused sign-in is still announced", () => {
  assert.match(source, /<p role="alert" className="signin-error">/);
});
