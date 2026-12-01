// ux-406 / backlog row page-18 (written by Claude, Nov 30, 2026).
// The three tables and two column charts on Safety insights each need their
// own name, a caption, and row headers, and the "Where incidents happen"
// table must say which rows are places and which are equipment.
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as Charts from "../../../src/components/Charts";
import { laterExport, laterProps } from "../_later";

const { DataTable, StackedColumns } = Charts;
const reportsPage = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
  "utf8",
);

function table(caption: string) {
  return renderToStaticMarkup(
    createElement(DataTable, laterProps<Parameters<typeof DataTable>[0]>({
      caption,
      head: ["Month", "Injury", "Total"],
      rows: [["Jan 1979", 2, 2], ["Feb 1979", 0, 0]],
    })),
  );
}

test("[ux-406] each data table has a caption, its own name and row headers", () => {
  const a = table("Northfield incidents over time");
  const b = table("Northfield assistant coverage");
  assert.match(a, /<caption[^>]*>Northfield incidents over time<\/caption>/);
  assert.match(a, /aria-label="Northfield incidents over time data"/);
  assert.match(b, /aria-label="Northfield assistant coverage data"/);
  assert.doesNotMatch(a + b, /Scrollable chart data/);
  assert.match(a, /<th scope="row"[^>]*>Jan 1979<\/th>/);
  assert.match(a, /<th scope="row"[^>]*>Feb 1979<\/th>/);
  // Guards: column headers stay, numbers stay plain cells, button text stays.
  assert.match(a, /<th scope="col"[^>]*>Injury<\/th>/);
  assert.match(a, /<td[^>]*>2<\/td>/);
  assert.match(a, /View exact values as a table/);
  assert.equal((a.match(/<th scope="row"/g) ?? []).length, 2);
});

test("[ux-406] each column chart group is named after its chart", () => {
  const html = renderToStaticMarkup(
    createElement(StackedColumns, laterProps<Parameters<typeof StackedColumns>[0]>({
      title: "Northfield incidents over time",
      data: [{ label: "Jan 1979", values: [1, 2] }],
      names: ["Injury", "Near miss"],
    })),
  );
  assert.match(html, /role="group" aria-label="Northfield incidents over time chart"/);
  assert.doesNotMatch(html, /Interactive time-series chart/);
  // Guard: each column button keeps its own label.
  assert.match(html, /aria-label="Jan 1979: Injury 1, Near miss 2"/);
});

test("[ux-406] the place/equipment rows say which is which", () => {
  const whereRows = laterExport<
    ((l: { label: string; value: number }[], e: { label: string; value: number }[]) => [string, number][]) | undefined
  >(Charts, "whereRows");
  assert.equal(typeof whereRows, "function");
  assert.deepEqual(
    whereRows!([{ label: "Northfield Hall", value: 3 }], [{ label: "None", value: 4 }]),
    [["Location: Northfield Hall", 3], ["Equipment: None", 4]],
  );
});

test("[ux-406] the reports page names all three tables and both charts", () => {
  const tables = reportsPage.match(/<DataTable\b[\s\S]*?\/>/g) ?? [];
  assert.equal(tables.length, 3);
  const captions = tables.map((t) => /\bcaption="([^"]+)"/.exec(t)?.[1]);
  assert.deepEqual(captions, ["Incidents over time", "Where incidents happen", "Assistant coverage"]);
  const charts = reportsPage.match(/<StackedColumns\b[\s\S]*?\/>/g) ?? [];
  assert.equal(charts.length, 2);
  const titles = charts.map((c) => /\btitle="([^"]+)"/.exec(c)?.[1]);
  assert.deepEqual(titles, ["Incidents over time", "Assistant coverage"]);
  // The table and the CSV summary build the place/equipment rows the same way.
  assert.equal((reportsPage.match(/whereRows\(byLocation, byEquipment\)/g) ?? []).length, 2);
});
