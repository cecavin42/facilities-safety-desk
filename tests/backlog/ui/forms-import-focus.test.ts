// Backlog tests for finding ux-309 (import page focus), written by Claude
// (fix-ux-309, Nov 30, 2026). Source checks: they read the page code (no
// browser) and say "(source check)". The [ux-309] tests fail on run/integration
// for the reason in their name; [guard] tests pass there and must keep passing.
// Fixture words in the comments only: an invented Northfield CSV of 1979
// reports with phone 555-0142; no real data is read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..");
const page = readFileSync(path.join(root, "src", "app", "(workspace)", "upload", "page.tsx"), "utf8");
const css = readFileSync(path.join(root, "src", "app", "globals.css"), "utf8");

// The <button ...> tag whose onClick is importNow, and the container that
// holds it (from the nearest <div before it to the end of the preview section).
function importButton() {
  const at = page.indexOf("onClick={importNow}");
  assert.ok(at > 0, "the Import button is missing");
  const start = page.lastIndexOf("<button", at);
  const end = page.indexOf(">", at);
  return page.slice(start, end + 1);
}
function importContainer() {
  const at = page.indexOf("onClick={importNow}");
  return page.slice(page.lastIndexOf("<div", at), page.indexOf("</section>", at));
}
function importNowBody() {
  const at = page.indexOf("async function importNow(");
  assert.ok(at > 0, "importNow is missing");
  return page.slice(at, page.indexOf("\n  return (", at));
}

test("[ux-309] the Import button keeps focus while saving: saving does not set disabled, it sets aria-disabled (source check)", () => {
  const button = importButton();
  const disabled = button.match(/\sdisabled=\{([^}]*)\}/)?.[1] ?? "";
  assert.doesNotMatch(disabled, /\bsaving\b/, "disabled={... saving ...} takes the focused button out of the tab order, so focus drops to the page body");
  assert.match(button, /aria-disabled=\{[^}]*\bsaving\b[^}]*\}/, "while saving the button should say aria-disabled so it stays focusable");
});

test("[ux-309] after a successful import focus moves to the completed heading (source check)", () => {
  const completed = page.slice(page.indexOf("{completed ? ("), page.indexOf(") : (", page.indexOf("{completed ? (")));
  const heading = completed.match(/<h2[^>]*>/)?.[0] ?? "";
  assert.match(heading, /tabIndex=\{-1\}/, "the completed heading needs tabIndex={-1} to take focus");
  const ref = heading.match(/ref=\{(\w+)\}/)?.[1];
  assert.ok(ref, "the completed heading has no ref to focus");
  assert.match(page, new RegExp(`${ref}\\.current\\?*\\.focus\\(`), "nothing calls focus() on the completed heading");
});

test("[ux-309] an import failure is shown next to the Import button, not at the top of the page (source check)", () => {
  assert.match(importContainer(), /role="alert"/, "the import failure is a role=alert far above the button");
  const body = importNowBody();
  const catchPart = body.slice(body.indexOf("catch"));
  assert.doesNotMatch(catchPart.slice(0, catchPart.indexOf("finally")), /setMessage\(/, "the import failure still goes to the top-of-page message");
});

test("[guard] importNow still refuses a second import while one is saving", () => {
  assert.match(importNowBody(), /if \([^)]*\bsaving\b[^)]*\) return;/);
});

test("[guard] the Import button is still disabled with no rows, before data is ready, and while a file is read", () => {
  const disabled = importButton().match(/\sdisabled=\{([^}]*)\}/)?.[1] ?? "";
  for (const word of ["!ready", "!count", "loading"]) assert.ok(disabled.includes(word), `disabled lost ${word}`);
});

test("[guard] a file that cannot be read is still told in a role=alert, and success is still announced (role=status)", () => {
  assert.match(page, /The file could not be read\./);
  assert.match(page, /\{message && \(\s*<p\s+role="alert"/);
  // run/integration announces success through the one lasting status region (page-11).
  assert.match(page, /<p role="status" className="sr-only">\s*\{importStatus\(\{[^}]*\bcompleted\b/);
});

test("[ux-309] a button marked aria-disabled looks disabled like a disabled one", () => {
  assert.match(css, /button\[aria-disabled="true"\]/);
});
