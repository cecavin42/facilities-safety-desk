// Written by Claude (big run, fix-ux-102, Nov 30, 2026). Backlog row page-01, finding ux-102.
// The top-bar search box (form.global-search) hides its field's own outline
// (.global-search input { outline: none }), and nothing drew a focus sign in its
// place, so a keyboard user tabbing into it (say a Northfield worker looking up
// "eyewash 1979") saw no focus at all. WCAG 2.4.7, focus visible.
// Read from the style sheet itself: no browser needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const DESIGN = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "product-design.css"),
  "utf8",
);
// Every rule as [selector, body], comments removed.
const rules = [...DESIGN.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
  (m) => [m[1].trim(), m[2]] as const,
);
const hasSelector = (selector: string, wanted: string) =>
  selector.split(",").some((s) => s.trim() === wanted);

test("[page-01][ux-102] the top-bar search box draws a 2px ring while its field has focus", () => {
  const ring = rules.find(
    ([selector, body]) =>
      hasSelector(selector, ".global-search:focus-within") &&
      /outline:\s*2px solid\s*#[0-9a-f]{3,8}/i.test(body),
  );
  assert.ok(ring, ".global-search:focus-within needs a 2px solid outline");
  assert.match(ring![1], /outline-offset:\s*2px/);
});

test("[page-01][ux-102] guard: the focus ring is not taken away again by a later rule", () => {
  const removed = rules.filter(
    ([selector, body]) =>
      selector.split(",").some((s) => s.trim().startsWith(".global-search")) &&
      /:focus/.test(selector) &&
      /outline:\s*(?:0|none)\b/.test(body),
  );
  assert.deepEqual(removed.map(([s]) => s), []);
});

test("[page-01][ux-102] guard: the box itself and the records filter search keep their look", () => {
  const box = rules.find(([selector]) => selector === ".global-search");
  assert.ok(box);
  assert.match(box![1], /border:\s*1px solid #e4e9ec/);
  assert.match(box![1], /height:\s*38px/);
  const filterTint = rules.find(
    ([selector, body]) => selector === ".filter-search:focus-within" && /border-color:\s*#75b6aa/.test(body),
  );
  assert.ok(filterTint, "the filter search keeps its border tint");
});
