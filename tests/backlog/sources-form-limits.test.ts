// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-form-limits.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-12. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { chunkPages } from "../../src/lib/sources";

// The upload form names every limit an upload can meet, so that a manager
// does not learn about the text limit only after the upload. Made-up text.
const page = readFileSync(
  path.join(__dirname, "..", "..", "src", "app", "(workspace)", "sources", "page.tsx"),
  "utf8",
);
const sentence =
  "Example Hall residents keep corridors clear and report blocked exits to Northfield. ";
const text = (length: number) =>
  sentence.repeat(Math.ceil(length / sentence.length)).slice(0, length);

test("[source-12] the upload form names the text limit the library enforces", () => {
  const stated = page.match(/([\d,]+)\s+characters\s+of\s+text/);
  assert.ok(stated, "the form does not name the text limit");
  const limit = Number(stated[1].replace(/,/g, ""));
  assert.doesNotThrow(() =>
    chunkPages("doc", "ver", [{ page: 1, text: text(limit) }]),
  );
  assert.throws(
    () => chunkPages("doc", "ver", [{ page: 1, text: text(limit + 1) }]),
    /too large/,
  );
  // Full PDF pages hold about 2,600 characters: the form does not promise
  // 100 such pages.
  assert.match(page, /about\s+70\s+full\s+pages/);
});
