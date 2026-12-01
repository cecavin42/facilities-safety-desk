// Written by Claude (big run, task fix-ux-601, Nov 30, 2026).
// Finding ux-601, backlog row page-05. WCAG 1.4.3 (contrast, AA) and readable size.
// product-design.css is not in a CSS layer, so its .page-header rules beat the
// Tailwind classes PageHeader asks for. Whatever product-design.css says is what
// people see: the page description must be at least 13px and reach 4.5:1 on the
// page background, the eyebrow at least 11px and 4.5:1, on desktop and on phones.
// Read from the files themselves: no browser. Fixtures are invented (Northfield).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PageHeader from "../../../src/components/PageHeader";
import { PAGE, colourIn, declared, ratio, readSrc } from "../quality-pages-css";

const DESIGN = readSrc("app", "product-design.css").replace(/\/\*[\s\S]*?\*\//g, "");
const px = (value: string | undefined) => Number(value?.match(/^(\d+(?:\.\d+)?)px$/)?.[1] ?? NaN);

// Every font-size this sheet gives a selector, media queries included.
function sizesFor(selector: string) {
  return [...DESIGN.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(",").map((s) => s.trim()).includes(selector))
    .flatMap((m) => [...m[2].matchAll(/font-size\s*:\s*([^;]+)/g)].map((f) => f[1].trim()));
}

const DESCRIPTION = [".page-header p", ".page-header p:last-child", ".page-header > div > p:last-child"];
const EYEBROW = [".page-header p:first-child"];

test("[ux-601] page description is at least 13px on every screen size", () => {
  const sizes = DESCRIPTION.flatMap(sizesFor);
  assert.ok(sizes.length > 0, "the sheet sets a size for the description");
  for (const size of sizes) assert.ok(px(size) >= 13, `description font-size ${size} is under 13px`);
});

test("[ux-601] page eyebrow is at least 11px", () => {
  const sizes = EYEBROW.flatMap(sizesFor);
  assert.ok(sizes.length > 0, "the sheet sets a size for the eyebrow");
  for (const size of sizes) assert.ok(px(size) >= 11, `eyebrow font-size ${size} is under 11px`);
});

for (const selector of [".page-header p", ".page-header p:first-child"]) {
  test(`[ux-601] ${selector} text reaches 4.5:1 on the page background`, () => {
    const colour = colourIn(declared(selector, "color"));
    assert.ok(colour, `${selector} needs a text colour`);
    const r = ratio(colour!, PAGE);
    assert.ok(r >= 4.5, `${colour} on ${PAGE} is ${r.toFixed(2)}:1`);
  });
}

// Guards: what must not change.
test("[ux-601 guard] header layout rules stay as they are", () => {
  assert.equal(declared(".page-header p", "max-width"), "700px");
  assert.equal(declared(".page-header p", "line-height"), "1.8");
  assert.equal(declared(".page-header > div:first-child", "max-width"), "720px");
  assert.equal(declared(".page-header > div > p:last-child", "margin-top"), "10px");
  assert.equal(declared(".app-main h1", "font-size"), "27px");
});

test("[ux-601 guard] PageHeader still renders eyebrow, title and description in order", () => {
  const html = renderToStaticMarkup(
    createElement(PageHeader, {
      eyebrow: "Northfield safety desk",
      title: "Records since 1979",
      description: "Call 555-0142 for the Northfield site office.",
    }),
  );
  assert.match(html, /^<header class="page-header">/);
  const order = ["Northfield safety desk", "Records since 1979", "Call 555-0142"].map((t) => html.indexOf(t));
  assert.ok(order.every((i, k) => i >= 0 && (k === 0 || i > order[k - 1])), html);
  assert.equal((html.match(/<p /g) ?? []).length, 2, "eyebrow and description are the two paragraphs");
  assert.doesNotMatch(html, /no-print/, "no actions block without children");
});
