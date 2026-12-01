// Written by Claude (fix-ux-407, Nov 30, 2026). Finding ux-407.
// The chart read-out above the columns must not be a live region: each column
// button already carries the same counts in its name, and the read-out changes
// on every mouse hover, so a live region made a screen reader speak a stream of
// counts (and a keyboard user heard each column twice).
// No DOM library is installed, so this checks the rendered markup, not a hover
// in a browser; screen-reader behaviour itself is untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StackedColumns } from "../../../src/components/Charts";

const html = renderToStaticMarkup(
  createElement(StackedColumns, {
    data: [
      { label: "Week 1 1979", values: [3, 5] },
      { label: "Week 2 1979", values: [2, 4] },
    ],
    names: ["Northfield A", "Northfield B"],
  }),
);

test("[ux-407] the chart read-out is not a live region", () => {
  const readout = html.match(/<p[^>]*chart-instructions[^>]*>/);
  assert.ok(readout, "read-out paragraph is still rendered");
  assert.doesNotMatch(readout[0], /role="status"/);
  assert.doesNotMatch(readout[0], /aria-live=/);
  assert.doesNotMatch(html, /role="status"|aria-live=/);
});

test("[ux-407] guard: the read-out text and the column names still carry the counts", () => {
  assert.match(html, /Select, focus, or hover a column to inspect counts\./);
  assert.match(html, /aria-label="Week 1 1979: Northfield A 3, Northfield B 5"/);
  assert.match(html, /aria-label="Week 2 1979: Northfield A 2, Northfield B 4"/);
  assert.match(html, /role="group" aria-label="Interactive time-series chart"/);
  assert.equal((html.match(/<button type="button"/g) ?? []).length, 2);
});
