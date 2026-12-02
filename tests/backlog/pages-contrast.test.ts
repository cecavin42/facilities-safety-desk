// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-contrast.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-06. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// WCAG 1.4.11 (non-text contrast): the edge of a field, an icon that is the only
// sign of a button, and the mark that shows which choice is on must each reach
// 3 to 1 against the colours beside them. Read from the files: no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE, WHITE, colourIn, declared, ratio, readSrc, tokens } from "./quality-pages-css";

// [what, selector, property, the colours it sits next to]
const pairs: [string, string, string, string[]][] = [
  ["edge of every .control field", ".control", "border-color", [WHITE, PAGE, "#f9fbfb"]],
  ["edge of the top search box", ".global-search", "border", [WHITE, "#fafbfc"]],
  ["edge of the register search box", ".filter-search", "border", [WHITE, "#fcfdfd"]],
  ["arrow that opens a record", ".row-toggle", "color", [WHITE, "#f7faf9"]],
  ["show-password eye", ".password-control button", "color", [WHITE]],
  ["edge of a pressed filter button", '.btn-secondary[aria-pressed="true"]', "border-color", [WHITE, "#e5f3ef"]],
  ["bar on the chosen row", ".chosen-row", "box-shadow", [WHITE, "#f0fdfa"]],
];

for (const [what, selector, property, backgrounds] of pairs) {
  test(`[page-06] ${what} reaches 3:1 (${selector} ${property})`, () => {
    const colour = colourIn(declared(selector, property));
    assert.ok(colour, `${selector} needs a ${property} colour`);
    for (const bg of backgrounds) {
      const r = ratio(colour!, bg);
      assert.ok(r >= 3, `${colour} on ${bg} is ${r.toFixed(2)}:1`);
    }
  });
}

test("[page-06] a pressed filter button has a 2px edge, not a tint alone", () => {
  const shadow = declared('.btn-secondary[aria-pressed="true"]', "box-shadow") ?? "";
  assert.match(shadow, /inset 0 0 0 1px #[0-9a-f]{6}/i);
});

test("[page-06] report-form fields and the assistant's question box use the field edge colour", () => {
  const field = tokens.get("--field-border");
  assert.ok(field && ratio(field, WHITE) >= 3, `--field-border is ${field}`);
  const form = readSrc("components", "IncidentReportForm.tsx").match(/const control =\s*"([^"]+)"/);
  assert.ok(form);
  assert.match(form![1], /\bborder-\(--field-border\)/);
  const box = readSrc("components", "SafetyAssistant.tsx").match(/<textarea[^\n]*?className="([^"]+)"/);
  assert.ok(box);
  assert.match(box![1], /\bborder-\(--field-border\)/);
});

test("[page-06] the chosen source is marked by the chosen-row bar", () => {
  const sources = readSrc("app", "(workspace)", "sources", "page.tsx");
  assert.match(sources, /selected\?\.id === r\.id \? "[^"]*\bchosen-row\b/);
});
