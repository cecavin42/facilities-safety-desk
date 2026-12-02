// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/style-contract.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: page-01, page-02, page-04.
// Rules for the style sheets that a keyboard or zoom user depends on. Read from
// the files themselves: no browser needed. WCAG 2.4.7 (focus visible), 2.4.11
// (focus not hidden), 1.4.10 (reflow).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (name: string) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", "app", name), "utf8");
const DESIGN = read("product-design.css");
// Every rule as [selector, body], comments removed.
const rules = (css: string) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    (m) => [m[1].trim(), m[2]] as const,
  );

test("[page-01] no focus style takes the focus ring away", () => {
  const removed = rules(DESIGN).filter(
    ([selector, body]) => /:focus/.test(selector) && /outline:\s*(?:0|none)\b/.test(body),
  );
  assert.deepEqual(removed.map(([s]) => s), []);
});

test("[page-01] the two search boxes show where the keyboard is", () => {
  for (const box of [".global-search", ".filter-search"]) {
    const ring = rules(DESIGN).find(
      ([selector, body]) =>
        selector.split(",").some((s) => s.trim() === `${box}:focus-within`) &&
        /outline:\s*2px solid/.test(body),
    );
    assert.ok(ring, `${box}:focus-within needs a 2px outline`);
  }
});

test("[page-02] on a short window the side menu scrolls inside the window, so Sign out can be reached", () => {
  const menu = rules(DESIGN).find(([selector]) => selector === ".sidenav");
  assert.ok(menu);
  assert.doesNotMatch(menu![1], /min-height:\s*\d+px/);
});

test("[page-04] what the browser scrolls to is not hidden under the sticky top bar", () => {
  const html = rules(DESIGN).find(([selector]) => selector === "html");
  assert.ok(html, "an html rule with scroll-padding-top");
  const padding = html![1].match(/scroll-padding-top:\s*(\d+(?:\.\d+)?)(rem|px)/);
  assert.ok(padding, "scroll-padding-top");
  const pixels = Number(padding![1]) * (padding![2] === "rem" ? 16 : 1);
  // The top bar is 74 pixels high.
  assert.ok(pixels >= 74, String(pixels));
});

test("[page-04] guard: the top bar stays sticky at the top and no taller than the scroll padding", () => {
  const all = rules(DESIGN);
  const bar = all.find(([selector]) => selector === ".workspace-topbar");
  assert.ok(bar);
  assert.match(bar![1], /position:\s*sticky/);
  assert.match(bar![1], /top:\s*0\b/);
  const html = all.find(([selector]) => selector === "html");
  const padding = html![1].match(/scroll-padding-top:\s*(\d+(?:\.\d+)?)(rem|px)/);
  const pixels = Number(padding![1]) * (padding![2] === "rem" ? 16 : 1);
  // Every min-height the bar gets (also inside media queries) fits under the padding.
  const heights = all
    .filter(([selector]) => selector.split(",").some((s) => s.trim() === ".workspace-topbar"))
    .flatMap(([, body]) => [...body.matchAll(/min-height:\s*(\d+)px/g)].map((m) => Number(m[1])));
  assert.ok(heights.length > 0, "the bar's min-height was found");
  for (const h of heights) assert.ok(h <= pixels, `${h}px bar under ${pixels}px padding`);
});
