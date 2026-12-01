// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-overview.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-16. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "before the first good load the footer"
// Left out here (needs a helper the quality pass created; the row has other proof): "after a good load the footer gives the time"
// The Overview's footer says when the records on screen came from the server,
// not the day a server instance happened to start.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");



test("[page-16] the Overview page no longer stamps the server's start date", () => {
  const page = src("app", "(workspace)", "page.tsx");
  assert.doesNotMatch(page, /new Date\(/);
  assert.doesNotMatch(page, /lastUpdated/);
});

// Round 2 (Claude, Nov 29, 2026): split in two. Keeping the time after a
// failed refresh needs page-09's repair too (a failed refresh keeps the last
// good records on screen), so that part is a test of the two rows together and
// carries neither row's tag alone; the quality pass's page-16 commit (5484b78)
// still cleared the time on a failure.
test("[page-16] the data store keeps the time of its last good load", () => {
  const store = src("lib", "store.ts");
  assert.match(store, /setLoadedAt\(new Date\(\)\)/);
  assert.match(store, /\bloadedAt,/);
});

test("[page-16 with page-09] after a failed refresh the store keeps the time of the last good load", () => {
  const store = src("lib", "store.ts");
  assert.match(store, /if \(change\.data\) \{\s*setData\(change\.data\);\s*setLoadedAt\(new Date\(\)\);/);
  assert.doesNotMatch(store, /setLoadedAt\(null\)/);
});
