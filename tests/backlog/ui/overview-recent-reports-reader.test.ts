// Written by Claude (night of Nov 30, 2026). Finding ux-408: "Recent reports"
// on the Overview is a table drawn with boxes. A screen reader read the column
// header "Report Location Status" as loose text, then each row as one long
// link name with type, id, date, place and status run together.
// Smallest repair, the look unchanged: the drawn header is hidden from screen
// readers (the section's heading "Recent reports" names the list), and each
// report link gets a name that reads as one sentence, holding the words that
// are shown. Source checks: this project has no component renderer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const dash = () =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", "components", "Dashboard.tsx"), "utf8");
const block = () => {
  const src = dash();
  const start = src.indexOf('<div className="recent-table">');
  return src.slice(start, src.indexOf('<div className="dashboard-empty">', start));
};

test("[ux-408] the drawn column header is hidden from screen readers", () => {
  assert.match(block(), /<div className="recent-table-head" aria-hidden="true">/);
});

test("[ux-408] each recent report link has a name that reads as one sentence", () => {
  assert.match(
    block(),
    /aria-label=\{`\$\{r\.eventType\} \$\{r\.id\}, \$\{r\.eventDate\}, \$\{r\.location\}, \$\{r\.status\}`\}/,
  );
});

test("[ux-408 guard] the link, the order and the look are unchanged", () => {
  const b = block();
  assert.match(b, /href=\{`\/records\?id=\$\{encodeURIComponent\(r\.id\)\}`\}/);
  assert.match(b, /recentlyFiled\(records, 5\)\.map\(/);
  for (const cls of ["recent-row", "recent-report-name", "recent-location"])
    assert.ok(b.includes(`className="${cls}"`), `class ${cls} is gone`);
  assert.match(b, /<StatusBadge status=\{r\.status\} \/>/);
  for (const label of ["Report", "Location", "Status"]) assert.ok(b.includes(`<span>${label}</span>`));
});
