// Finding ux-410: the incident register jumped from the page h1 straight to
// one h3 per record, and each h3 was only the bare id ("R-101"). Written by
// Claude (big run, fix-ux-410, Nov 30, 2026). Read from the page source, the
// way pages-chart-tables.test.ts reads the reports page: the page needs the
// Next router and the data store to render, so it is not rendered here
// (screen reader behaviour untested). No record data is used.
// [guard] tests pass before and after the repair and must keep passing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "records", "page.tsx"),
  "utf8",
);

// The branch that shows the list: from "{rows.length ? (" to ") : (".
const listStart = page.indexOf("{rows.length ? (");
const listEnd = page.indexOf(") : (", listStart);
const listBranch = page.slice(listStart, listEnd);
const emptyBranch = page.slice(listEnd, page.indexOf(")}", listEnd + 5) + 2);
const card = page.slice(page.indexOf("function RecordCard"), page.indexOf("</article>"));

test("[ux-410] an h2 comes before the register list, so the levels go h1, h2, h3", () => {
  assert.ok(listStart > 0 && listEnd > listStart, "list branch found");
  const h2 = listBranch.search(/<h2\b/);
  const list = listBranch.indexOf('className="register-list"');
  assert.ok(list > 0, "register list found");
  assert.ok(h2 >= 0 && h2 < list, "an h2 sits before the register list");
});

test("[ux-410] each record heading names the record type, not only the id", () => {
  const h3 = card.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/);
  assert.ok(h3, "record card has an h3");
  assert.match(h3[1], /\{r\.id\}/);
  assert.match(h3[1], /\{r\.eventType\}/);
});

test("[ux-410 guard] the page h1 stays in PageHeader and the empty state keeps its h2", () => {
  assert.match(page, /<PageHeader\b/);
  assert.doesNotMatch(page, /<h1\b/);
  assert.match(emptyBranch, /<h2\b[\s\S]*No matching reports[\s\S]*No reports yet[\s\S]*<\/h2>/);
});

test("[ux-410 guard] the record card keeps one h3, the visible type tag and the details button", () => {
  assert.equal((card.match(/<h3\b/g) ?? []).length, 1);
  assert.doesNotMatch(card, /<h[124-6]\b/);
  assert.match(card, /<small\b[^>]*>\{r\.eventType\}<\/small>/);
  assert.match(card, /aria-label=\{`\$\{expanded \? "Hide" : "View"\} details for \$\{r\.id\}`\}/);
});
