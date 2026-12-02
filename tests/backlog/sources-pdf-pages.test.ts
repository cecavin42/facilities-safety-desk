// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-pdf-pages.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: source-08, source-13 guard.
import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages as chunkOnLive, extractPages } from "../../src/lib/sources";
import { laterArgs } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds a fourth argument (the kind of file); until then
// it is ignored (see _later.ts). Nothing changes at run time.
const chunkPages = laterArgs(chunkOnLive);

// A made-up PDF built here, page by page, so that the cutting is tested on
// what the PDF library really returns: pages longer than one passage, a
// sentence over a page break, and the page limit. No real document.
function makePdf(pages: string[][]) {
  const objects: string[] = [];
  const pageIds: number[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  let next = 4;
  for (const lines of pages) {
    const stream = `BT /F1 8 Tf 10 TL 30 810 Td ${lines
      .map((l) => `(${l}) Tj T*`)
      .join(" ")} ET`;
    const contentId = next++;
    const pageId = next++;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`;
    pageIds.push(pageId);
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++)
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const line = (page: number, n: number) =>
  `Rule ${page}.${n}: Example Hall residents keep every corridor and stair clear for Northfield.`;
const fullPage = (page: number) =>
  Array.from({ length: 24 }, (_, n) => line(page, n + 1));

// Round 2 (Claude, Nov 29, 2026): this used to be one source-08 test that
// also needed source-04 (passages cut between words) and search-08 (a
// sentence over a page break kept whole). It is now three tests, one per row.
async function madeUpPdfPassages() {
  const pages = [1, 2, 3].map(fullPage);
  // A sentence that runs over the break between pages 2 and 3.
  pages[1].push("A propped fire door in Example Hall is closed and");
  pages[2].unshift("reported to the Northfield hall office at once.");
  const read = await extractPages(makePdf(pages), "application/pdf");
  assert.equal(read.length, 3);
  for (const p of read) assert.ok(p.text.length > 1600, "a page is too short");
  const passages = chunkPages("doc", "ver", read, "pdf");
  assert.ok(passages.length >= 6);
  return { read, passages };
}

test("[source-08] a made-up PDF's passages are labelled with the PDF's own page numbers", async () => {
  const { passages } = await madeUpPdfPassages();
  for (const p of passages) assert.match(p.label, /^PDF pages? \d(-\d)?$/);
  for (const n of [1, 2, 3])
    assert.ok(passages.some((p) => new RegExp(`^PDF pages? (?:\\d-)?${n}$`).test(p.label)), `no passage is labelled with PDF page ${n}`);
});

test("[source-04] a made-up PDF of full pages is cut between words", async () => {
  const { read, passages } = await madeUpPdfPassages();
  const all = read.map((p) => p.text).join("\n");
  for (const p of passages) {
    // Every passage starts and ends with a whole word of the document.
    const words = p.text.split(/\s+/).filter(Boolean);
    for (const word of [words[0], words.at(-1)!])
      assert.ok(
        new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(all),
        `"${word}" is not a whole word of the document (${p.label})`,
      );
  }
});

test("[search-08] a sentence over a PDF page break is kept whole in one passage", async () => {
  const { passages } = await madeUpPdfPassages();
  const whole = passages.find(
    (p) => p.text.includes("is closed and") && p.text.includes("reported to the"),
  );
  assert.ok(whole, "the sentence over the page break is not whole");
  assert.match(whole.label, /pages 2-3$/);
});

test("[source-13 guard] a PDF of more than 100 pages is refused, one of 100 is read", async () => {
  const short = (n: number) =>
    Array.from({ length: n }, (_, i) => [`Example Hall notice ${i + 1}.`]);
  await assert.rejects(
    extractPages(makePdf(short(101)), "application/pdf"),
    /100 pages or fewer/,
  );
  const read = await extractPages(makePdf(short(100)), "application/pdf");
  assert.equal(read.length, 100);
});

test("[source-13 guard] text over 200,000 characters is refused before it is cut", () => {
  const page = (n: number) => ({ page: n, text: "Example Hall rule. ".repeat(2100) });
  assert.throws(
    () => chunkPages("doc", "ver", Array.from({ length: 6 }, (_, i) => page(i + 1))),
    /too large/,
  );
  assert.ok(
    chunkPages("doc", "ver", Array.from({ length: 5 }, (_, i) => page(i + 1))).length > 0,
  );
});
