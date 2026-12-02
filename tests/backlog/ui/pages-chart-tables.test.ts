// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-chart-tables.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-18. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "every row of the 'Where incidents happen' table"
// The tables behind the charts: each has a name, each row is named by its
// first cell, and places are told apart from equipment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DataTable } from "../../../src/components/Charts";
import { laterProps } from "../_later";

const reportsPage = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "reports", "page.tsx"),
  "utf8",
);


test("[page-18] the table has a caption and row headers", () => {
  const html = renderToStaticMarkup(
    // (Round 2: "caption" is what the repair adds; typed with _later.ts.)
    createElement(DataTable, laterProps<Parameters<typeof DataTable>[0]>({
      caption: "Where incidents happen",
      head: ["Category", "Count"],
      rows: [["Location: Example Hall", 3]],
    })),
  );
  assert.match(html, /<caption[^>]*>Where incidents happen<\/caption>/);
  assert.match(html, /<th scope="row"[^>]*>Location: Example Hall<\/th>/);
  assert.match(html, /<td[^>]*>3<\/td>/);
  // The three "View exact values" buttons can be told apart.
  assert.match(html, /View exact values as a table[\s\S]*Where incidents happen/);
});

test("[page-18] the reports page names each table and uses the same row labels in the table and the CSV", () => {
  const tables = reportsPage.match(/<DataTable\b[\s\S]*?\/>/g) ?? [];
  assert.equal(tables.length, 3);
  for (const t of tables) assert.match(t, /\bcaption=/);
  assert.equal((reportsPage.match(/whereRows\(byLocation, byEquipment\)/g) ?? []).length, 2);
});
