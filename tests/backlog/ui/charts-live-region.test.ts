// Written by Claude (fix-efficiency-305, Nov 30, 2026). Finding efficiency-305:
// the column chart's hint paragraph was a polite live region (role=status) whose
// text changed on every hover and focus, so a screen reader announced each hovered
// column and read every focused column twice (button label, then the live region).
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StackedColumns } from "../../../src/components/Charts";

const data = [
  { label: "1979-01", values: [2, 1] },
  { label: "1979-02", values: [0, 3] },
  { label: "1979-03", values: [4, 0] },
];
const names = ["Northfield A", "Northfield B"];

function render() {
  return renderToStaticMarkup(createElement(StackedColumns, { data, names }));
}

test("[efficiency-305] the column chart has no live region that repeats hovered or focused columns", () => {
  const html = render();
  assert.doesNotMatch(html, /role="status"/);
  assert.doesNotMatch(html, /aria-live=/);
});

test("[efficiency-305] guard: each column still carries its counts in its own label", () => {
  const html = render();
  assert.match(html, /aria-label="1979-01: Northfield A 2, Northfield B 1"/);
  assert.match(html, /aria-label="1979-02: Northfield A 0, Northfield B 3"/);
  assert.match(html, /aria-label="1979-03: Northfield A 4, Northfield B 0"/);
  assert.equal((html.match(/<button type="button"/g) ?? []).length, 3);
});

test("[efficiency-305] guard: the visible hint, scale and chart group stay", () => {
  const html = render();
  assert.match(html, /class="chart-instructions[^"]*"/);
  assert.match(html, /Select, focus, or hover a column to inspect counts\./);
  assert.match(html, /Scale: 0–4 records/);
  assert.match(html, /role="group" aria-label="Interactive time-series chart"/);
});
