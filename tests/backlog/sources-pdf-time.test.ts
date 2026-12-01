// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-pdf-time.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: source-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extractPages as extractOnLive } from "../../src/lib/sources";
import { laterArgs } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds a third argument (the time limit); until then
// it is ignored (see _later.ts). Nothing changes at run time.
const extractPages = laterArgs(extractOnLive);

const pdf = async () =>
  new Uint8Array(await readFile("tests/fixtures/source-document.pdf"));
// The PDF library as the app loads it (only when a PDF is uploaded).
const library = async () => (await import("pdf-parse")).PDFParse.prototype;

// The PDF library runs on the server's main thread, so a timer racing it
// never gets a turn: the limit has to be checked by the reading itself. Here
// each page takes a made-up second, so a limit of 1.5 seconds must stop the
// reading after the second of the fixture's three pages.
test("[source-02] the time limit on reading a PDF stops the reading part way", async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, "now", () => now);
  const proto = await library();
  const read = proto.getText;
  const getText = t.mock.method(
    proto,
    "getText",
    async function (this: typeof proto, ...args: Parameters<typeof read>) {
      const result = await read.apply(this, args);
      now += 1000;
      return result;
    },
  );
  await assert.rejects(
    extractPages(await pdf(), "application/pdf", 1500),
    /PDF extraction took too long/,
  );
  assert.equal(getText.mock.callCount(), 2, "the reading did not stop part way");
});

// Between two pages the rest of the server must get a turn (one round of the
// event loop), not only when the whole document has been read.
test("[source-02] the rest of the server gets a turn between the pages of a PDF", async (t) => {
  let turns = 0;
  let reading = true;
  const tick = () => {
    turns++;
    if (reading) setImmediate(tick);
  };
  setImmediate(tick);
  const proto = await library();
  const read = proto.getText;
  const marks: { start: number; end: number }[] = [];
  t.mock.method(
    proto,
    "getText",
    async function (this: typeof proto, ...args: Parameters<typeof read>) {
      const mark = { start: turns, end: turns };
      marks.push(mark);
      const result = await read.apply(this, args);
      mark.end = turns;
      return result;
    },
  );
  const pages = await extractPages(await pdf(), "application/pdf");
  reading = false;
  assert.ok(pages.length >= 3);
  assert.equal(marks.length, pages.length, "the PDF was not read page by page");
  for (let i = 1; i < marks.length; i++)
    assert.ok(
      marks[i].start > marks[i - 1].end,
      `no turn for the rest of the server before page ${i + 1}`,
    );
});

test("[source-02 guard] a PDF within the limit is read page by page, numbered from 1", async () => {
  const pages = await extractPages(await pdf(), "application/pdf");
  assert.deepEqual(
    pages.map((p) => p.page),
    pages.map((_, i) => i + 1),
  );
  assert.ok(pages.some((p) => p.text.trim().length > 0));
});
