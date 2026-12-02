// Written by Claude (night of Nov 30, 2026). Finding ux-310: with "Import
// duplicates as separate incidents" ticked, the button said "Import 3
// reports" while the preview said "Showing 2 of 2 new valid reports": the
// preview kept listing only the new rows. The preview now lists and counts the
// same rows the button imports. The efficiency-402 guard (one memoised
// planImport, the button's count) stays as it is.
// Source checks: this project has no component renderer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = () =>
  readFileSync(
    path.join(__dirname, "..", "..", "..", "src", "app", "(workspace)", "upload", "page.tsx"),
    "utf8",
  );

test("[ux-310] with duplicates allowed, the preview lists every row the button imports", () => {
  const src = page();
  assert.match(
    src,
    /const preview = allowDuplicates\s*\?\s*\(checked\?\.good \?\? \[\]\)\s*:\s*plan\.records;/,
  );
  assert.match(src, /preview\.slice\(0, 5\)\.map\(/);
  assert.doesNotMatch(src, /plan\.records\.slice\(0, 5\)/, "the preview still lists only the new rows");
});

test("[ux-310] the preview's 'of' number is the button's number", () => {
  const src = page();
  const line = src.slice(src.indexOf("Showing {"), src.indexOf("</p>", src.indexOf("Showing {")));
  assert.match(line, /Showing \{Math\.min\(5, preview\.length\)\} of\{" "\}\s*\{count\}/);
  assert.doesNotMatch(line, /plan\.records\.length/, "the preview counts other rows than the button");
});

test("[ux-310 guard] the button still imports count reports, and the plan is still memoised once", () => {
  const src = page();
  assert.match(src, /`Import \$\{count\} \$\{count === 1 \? "report" : "reports"\}`/);
  assert.match(
    src.replace(/\s+/g, " "),
    /const count = allowDuplicates \? \(checked\?\.good\.length \?\? 0\) : plan\.records\.length;/,
  );
  assert.equal(src.match(/planImport\(/g)?.length, 1);
  // Without duplicates allowed the wording is as before.
  assert.match(src, /new valid reports\./);
});
