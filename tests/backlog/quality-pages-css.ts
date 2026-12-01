// Copied by Claude (task 06) from forrest/quality-pass:tests/quality-pages-css.ts (a helper of the contrast tests).
// Shared by the quality-pages contrast tests: reads product-design.css and
// works out WCAG 2 contrast ratios. Not a test file itself.
import { readFileSync } from "node:fs";
import path from "node:path";

export const readSrc = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "src", ...parts), "utf8");

const DESIGN = readSrc("app", "product-design.css");

// Every rule as its selectors and body, comments removed. Rules inside a
// media query are read like the others.
const rules = [
  ...DESIGN.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g),
].map((m) => ({ selectors: m[1].split(",").map((s) => s.trim()), body: m[2] }));

export const tokens = new Map(
  rules
    .filter((r) => r.selectors.includes(":root"))
    .flatMap((r) => [...r.body.matchAll(/(--[\w-]+):\s*([^;]+);/g)])
    .map((m) => [m[1], m[2].trim()] as const),
);
const resolve = (value: string) =>
  value.replace(/var\((--[\w-]+)\)/g, (_, name: string) => tokens.get(name) ?? "");

// The last value the style sheet gives a property for this exact selector.
export function declared(selector: string, property: string) {
  let value: string | undefined;
  for (const rule of rules.filter((r) => r.selectors.includes(selector))) {
    for (const m of rule.body.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)) {
      if (m[1] === property) value = resolve(m[2].trim());
    }
  }
  return value;
}
export const colourIn = (value: string | undefined) =>
  value?.match(/#[0-9a-f]{6}\b/i)?.[0];

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const WHITE = "#ffffff";
export const PAGE = "#f5f7f9";
