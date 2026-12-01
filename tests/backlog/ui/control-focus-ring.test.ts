// Written by Claude (fix-ux-604, big run Nov 30, 2026). Backlog row page-01, finding ux-604.
// Every select and text field uses .control. globals.css gives it a 2px teal
// focus ring; product-design.css loads after it (layout.tsx) and must not take
// that ring away, because the border tint and the faint halo it leaves are
// below the 3:1 a focus indicator needs (WCAG 1.4.11, 2.4.7).
// Read from the style sheets themselves: no browser needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ratio, WHITE } from "../quality-pages-css";

const app = (name: string) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", "app", name), "utf8");

// Every plain rule as its selectors and body, comments removed.
const rules = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(",").map((s) => s.trim()),
    body: m[2],
  }));

// The value that wins for one selector and property when the sheets load in
// this order (later sheet, later rule wins; same specificity).
function winning(sheets: string[], selector: string, property: string) {
  let value: string | undefined;
  for (const css of sheets) {
    for (const rule of rules(css).filter((r) => r.selectors.includes(selector))) {
      for (const m of rule.body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)) {
        if (m[1] === property) value = m[2].trim();
      }
    }
  }
  return value;
}

// A ring that shows: a width above zero, a style other than none, and a colour
// at 3:1 or more against a white field.
function visibleRing(outline: string | undefined) {
  if (!outline) return false;
  const width = outline.match(/(\d+(?:\.\d+)?)px/);
  const colour = outline.match(/#[0-9a-f]{6}\b/i)?.[0];
  return (
    !!width &&
    Number(width[1]) >= 2 &&
    !/\bnone\b/.test(outline) &&
    !!colour &&
    ratio(colour, WHITE) >= 3
  );
}

// The order layout.tsx imports them in.
const layout = app("layout.tsx");
const order = [...layout.matchAll(/import\s+"\.\/([\w-]+\.css)";/g)].map((m) => m[1]);
const SHEETS = order.map(app);

test("[page-01] guard: the cascade reader picks the later sheet (invented Northfield fixture)", () => {
  const base = ".control:focus { outline: 2px solid #0f766e; }";
  const later = "/* Northfield sample, 1979 */ .control:focus { outline: 0; }";
  assert.equal(winning([base, later], ".control:focus", "outline"), "0");
  assert.equal(visibleRing(winning([base, later], ".control:focus", "outline")), false);
  assert.equal(winning([base], ".control:focus", "outline"), "2px solid #0f766e");
  assert.equal(visibleRing("2px solid #0f766e"), true);
  // A faint ring (about 2.6:1, like the border tint) does not count.
  assert.equal(visibleRing("2px solid #5cae9f"), false);
});

test("[page-01] guard: layout.tsx loads globals.css before product-design.css", () => {
  assert.deepEqual(order, ["globals.css", "product-design.css"]);
});

test("[page-01] guard: globals.css still gives .control:focus the 2px teal ring", () => {
  assert.equal(winning([app("globals.css")], ".control:focus", "outline"), "2px solid #0f766e");
  assert.equal(winning([app("globals.css")], ".control:focus", "outline-offset"), "2px");
});

test("[page-01] ux-604: after both sheets load, a focused field still shows a ring of 3:1 or more", () => {
  const outline = winning(SHEETS, ".control:focus", "outline");
  assert.ok(visibleRing(outline), `.control:focus outline after the cascade: ${outline}`);
});

test("[page-01] guard: the border tint and halo of a focused field stay as they were", () => {
  assert.equal(winning(SHEETS, ".control:focus", "border-color"), "#5cae9f");
  assert.equal(winning(SHEETS, ".control:focus", "box-shadow"), "0 0 0 3px #16877612");
});
