// Written by Claude (big run, fix-ux-802, Nov 30, 2026). Backlog row: page-17.
// Finding ux-802: product-design.css styled `.page-header p` as plain CSS outside
// any @layer. Tailwind v4 puts its utilities in `@layer utilities`, and a rule
// outside every layer beats a layered one whatever its specificity, so the
// intro of every page header (text-base text-slate-600) and its label
// (text-xs text-teal-800) came out 12px #778b94 and 9px #248778 instead.
// Read from the style sheets with postcss: no browser (a look in a browser is
// still untested).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss, { type AtRule, type Rule } from "postcss";

const root = path.join(__dirname, "..", "..", "..");
const read = (...p: string[]) => readFileSync(path.join(root, ...p), "utf8");

const design = postcss.parse(read("src", "app", "product-design.css"));

// The cascade layer a rule sits in ("" = outside every layer).
function layerOf(rule: Rule) {
  for (let n = rule.parent; n && n.type !== "root"; n = n.parent) {
    if (n.type === "atrule" && (n as AtRule).name === "layer") return (n as AtRule).params.trim();
  }
  return "";
}
const rulesFor = (selector: string) => {
  const found: Rule[] = [];
  design.walkRules((r) => {
    if (r.selectors.map((s) => s.trim()).includes(selector)) found.push(r);
  });
  return found;
};
const decl = (r: Rule, prop: string) => {
  let v: string | undefined;
  r.walkDecls(prop, (d) => {
    v = d.value;
  });
  return v;
};

// Tailwind's layer order, as declared first in the page (globals.css is
// imported before product-design.css).
const TW_ORDER = read("node_modules", "tailwindcss", "index.css")
  .match(/@layer\s+([\w\s,-]+);/)![1]
  .split(",")
  .map((s) => s.trim());

// Which declaration wins between a product-design rule and a Tailwind utility:
// outside every layer wins; otherwise the later layer wins.
function utilityWinsOver(designLayer: string) {
  if (designLayer === "") return false;
  return TW_ORDER.indexOf("utilities") > TW_ORDER.indexOf(designLayer);
}

// Invented page header: a Northfield intro paragraph written with the same
// utility classes PageHeader and IncidentReportForm use.
const INTRO = { text: "Northfield site walk notes from 1979; call 555-0142 for keys.", classes: ["text-base", "text-slate-600"] };
const EYEBROW = { text: "Northfield", classes: ["text-xs", "text-teal-800"] };

for (const [selector, el, props] of [
  [".page-header p", INTRO, ["font-size", "color"]],
  [".page-header p:first-child", EYEBROW, ["font-size", "color"]],
  [".page-header > div > p:last-child", INTRO, ["margin-top"]],
  [".page-header p:last-child", INTRO, ["font-size"]],
] as const) {
  test(`[page-17] ${selector} does not override the utility classes on "${el.text.slice(0, 20)}…"`, () => {
    const rules = rulesFor(selector);
    assert.ok(rules.length > 0, `${selector} rule is missing`);
    for (const r of rules) {
      for (const p of props) {
        if (decl(r, p) === undefined) continue;
        assert.ok(
          utilityWinsOver(layerOf(r)),
          `${selector} sets ${p}: ${decl(r, p)} in layer "${layerOf(r) || "(none)"}", so ${el.classes.join(" ")} lose`,
        );
      }
    }
  });
}

// Where no utility is given, the layered defaults still have to be readable.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
for (const selector of [".page-header p", ".page-header p:first-child"]) {
  test(`[page-17] ${selector} default colour reaches 4.5:1 on #f5f7f9`, () => {
    const colour = rulesFor(selector).map((r) => decl(r, "color")).filter(Boolean).pop()!;
    assert.ok(colour, `${selector} needs a default colour`);
    const r = ratio(colour, "#f5f7f9");
    assert.ok(r >= 4.5, `${colour} on #f5f7f9 is ${r.toFixed(2)}:1`);
  });
}
test("[page-17] the page-header label default is at least 11px", () => {
  const size = rulesFor(".page-header p:first-child").map((r) => decl(r, "font-size")).filter(Boolean).pop()!;
  assert.ok(parseFloat(size) >= 11, `label is ${size}`);
});

// Guards: what must not change.
test("[page-17 guard] Tailwind declares components before utilities, and globals.css loads first", () => {
  assert.ok(TW_ORDER.indexOf("components") < TW_ORDER.indexOf("utilities"), TW_ORDER.join(", "));
  assert.match(read("src", "app", "globals.css"), /^@import "tailwindcss";/);
  const layout = read("src", "app", "layout.tsx");
  assert.ok(layout.indexOf('"./globals.css"') < layout.indexOf('"./product-design.css"'));
});
test("[page-17 guard] the page-header flex layout and heading rules stay as they were (unlayered)", () => {
  const box = rulesFor(".app-main .page-header");
  assert.equal(box.length, 1);
  assert.equal(layerOf(box[0]), "");
  assert.equal(decl(box[0], "display"), "flex");
  assert.equal(decl(box[0], "justify-content"), "space-between");
  const h1 = rulesFor(".page-header h1");
  assert.ok(h1.length >= 1);
  for (const r of h1) assert.equal(layerOf(r), "");
});
test("[page-17 guard] PageHeader and the report header keep their intro utility classes", () => {
  const ph = read("src", "components", "PageHeader.tsx");
  assert.match(ph, /className="mt-3 text-base leading-7 text-slate-600"/);
  assert.match(ph, /className="text-xs font-bold uppercase tracking-widest text-teal-800"/);
  const form = read("src", "components", "IncidentReportForm.tsx");
  assert.match(form, /className="max-w-3xl text-base leading-7 text-slate-600"/);
});
