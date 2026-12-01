// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-banner.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: priv-06. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The banner on every page tells the truth about the data: the incident
// reports are made up, but the Source library holds real policy documents.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const layout = readFileSync(path.join(__dirname, "..", "..", "src", "app", "layout.tsx"), "utf8");
const banner = layout
  .match(/className="demo-banner[^"]*">([\s\S]*?)<\/div>/)?.[1]
  .replace(/\s+/g, " ")
  .trim();

test("[priv-06] the banner does not call all the data fictional", () => {
  assert.ok(banner, "the demo banner");
  assert.doesNotMatch(banner!, /fictional data/i);
});

test("[priv-06] the banner says which data is made up, and that the site is not official", () => {
  assert.equal(
    banner,
    "Classroom prototype · Made-up incident reports · Not an official university service.",
  );
});
