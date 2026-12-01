// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-empty-pages.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as sources from "../../src/lib/sources";

const rule = (n: number) =>
  `Rule ${n}: residents of Example Hall keep corridors and stairways clear at all times.`;

test("[source-03] white space alone is not usable text", () => {
  assert.throws(
    () =>
      sources.chunkPages("doc", "ver", [
        { page: 1, text: " \n".repeat(40) },
      ]),
    /No usable text/,
  );
});

test("[source-03] a scan whose pages hold only a page stamp is not usable text", () => {
  const pages = Array.from({ length: 30 }, (_, i) => ({
    page: i + 1,
    text: `Page ${i + 1} of 30`,
  }));
  assert.throws(() => sources.chunkPages("doc", "ver", pages), /No usable text/);
});

test("[source-03] pages with little or no text are named", () => {
  const named = (sources as Record<string, unknown>).pagesWithoutText as
    | ((pages: { page: number; text: string }[]) => number[])
    | undefined;
  assert.equal(typeof named, "function", "nothing names the empty pages");
  assert.deepEqual(
    named!([
      { page: 1, text: "   " },
      { page: 2, text: rule(2) },
      { page: 3, text: "Northfield Housing Policy\n" },
      { page: 4, text: `${rule(4)}\n${rule(5)}` },
    ]),
    [1, 3],
  );
});

test("[source-03] the upload message names the pages without text", async () => {
  const page = await readFile("src/app/(workspace)/sources/page.tsx", "utf8");
  assert.match(page, /emptyPages/);
});
