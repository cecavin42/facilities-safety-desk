// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-status-focus.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// review#forms-1: on the register, Save status turned itself off (disabled)
// while it still had keyboard focus, during the save and again once the value
// was saved, so focus fell to the page body and a keyboard user had to start
// again from the top. The button now stays focusable and says it has nothing
// to do with aria-disabled; a press then does nothing. When the saved record
// leaves a filtered list (or is deleted), focus moves to the saved message.
// What still needs a keyboard check in a browser: Tab after saving goes on
// from the button.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = readFileSync(
  path.join(__dirname, "..", "..", "src", "app", "(workspace)", "records", "page.tsx"),
  "utf8",
);
const end = page.search(/Save status\s*<\/button>/);
const button = page.slice(page.lastIndexOf("<button", end), end);

test("[page-10] Save status never turns itself off while it has focus", () => {
  assert.ok(end > 0, "no Save status button");
  assert.ok(!/\sdisabled=\{/.test(button), "Save status is still disabled during or after a save");
  assert.match(button, /aria-disabled=\{busy \|\| chosen === r\.status\}/);
});

test("[page-10] a press with nothing to save, or during a save, does nothing", () => {
  assert.match(button, /if \(busy \|\| chosen === r\.status\) return;/);
});

test("[page-10] when the record's row goes away, focus moves to the saved message", () => {
  assert.match(page, /<p\s+ref=\{messageRef\}\s+tabIndex=\{-1\}\s+role="status"/);
  assert.match(page, /document\.activeElement === document\.body\)\s*messageRef\.current\?\.focus\(\)/);
});
