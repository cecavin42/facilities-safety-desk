// Written by Claude (big run task fix-ux-404, Nov 30, 2026). Finding: ux-404.
// Stacked columns on Safety insights told the four series apart by hue alone:
// neighbours were 1.09, 1.09 and 1.16:1 in luminance and the segments were
// drawn edge to edge. Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SERIES, StackedColumns, Legend } from "../../../src/components/Charts";

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const names = ["Northfield slips", "Northfield spills", "Northfield fire drills", "Northfield near misses"];
const data = [
  { label: "Jan 1979", values: [2, 3, 1, 4] },
  { label: "Feb 1979", values: [0, 5, 0, 2] },
];

test("[ux-404] neighbouring series differ in lightness (at least 1.5:1), not only in hue", () => {
  assert.equal(SERIES.length, 4);
  for (let i = 1; i < SERIES.length; i++) {
    const c = contrast(SERIES[i - 1], SERIES[i]);
    assert.ok(c >= 1.5, `series ${i - 1} and ${i}: ${c.toFixed(2)}:1`);
  }
});

test("[ux-404] guard: every series keeps at least 3:1 against the white page", () => {
  for (const colour of SERIES) {
    assert.ok(contrast(colour, "#ffffff") >= 3, `${colour} against white`);
  }
});

test("[ux-404] stacked segments are split by a white line, except the bottom one", () => {
  const html = renderToStaticMarkup(createElement(StackedColumns, { data, names }));
  // Jan 1979: four visible segments, three separators. Feb 1979: two visible, one separator.
  const separators = html.match(/box-shadow:inset 0 -1px 0 #fff/g) ?? [];
  assert.equal(separators.length, 3 + 1);
});

test("[ux-404] guard: counts stay in the aria-label and the legend still names every series", () => {
  const html = renderToStaticMarkup(createElement(StackedColumns, { data, names }));
  assert.match(html, /aria-label="Jan 1979: Northfield slips 2, Northfield spills 3, Northfield fire drills 1, Northfield near misses 4"/);
  const legend = renderToStaticMarkup(createElement(Legend, { names }));
  for (const [i, n] of names.entries()) {
    assert.ok(legend.includes(n));
    assert.ok(legend.includes(`background:${SERIES[i]}`));
  }
});
