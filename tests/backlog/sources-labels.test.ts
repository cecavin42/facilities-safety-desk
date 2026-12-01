// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-labels.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: source-07, source-08.
import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages as chunkOnLive } from "../../src/lib/sources";
import { laterArgs } from "./_later";

// Round 2 (Claude, Nov 29, 2026): the repair adds a fourth argument (the kind of file); until then
// it is ignored (see _later.ts). Nothing changes at run time.
const chunkPages = laterArgs(chunkOnLive);
import {
  checkReply,
  type WriterPassage,
} from "../../src/lib/assistant/written-answer";

// Made-up text only: an imaginary "Northfield" organisation.
const line = (n: number) =>
  `Item ${n}: Example Hall store room ${n} holds cleaning supplies for Northfield.`;
const lines = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => line(from + i)).join("\n");

test("[source-07] a text file's passages are labelled with the lines they come from", () => {
  // Two blank lines, lines 3-22, a blank line, lines 24-43.
  const text = `\n\n${lines(3, 22)}\n\n${lines(24, 43)}\n`;
  const passages = chunkPages("doc", "ver", [{ page: 1, text }], "text");
  assert.deepEqual(
    passages.map((p) => p.label),
    ["lines 3-22", "lines 24-43"],
  );
  // Windows line ends count the same lines.
  assert.deepEqual(
    chunkPages(
      "doc",
      "ver",
      [{ page: 1, text: text.replace(/\n/g, "\r\n") }],
      "text",
    ).map((p) => p.label),
    ["lines 3-22", "lines 24-43"],
  );
});

test("[source-07] the pieces of a long text paragraph name the lines of each piece", () => {
  const text = lines(1, 60);
  const passages = chunkPages("doc", "ver", [{ page: 1, text }], "text");
  assert.ok(passages.length >= 3);
  for (const p of passages) {
    const [from, to] = p.label.replace(/^lines? /, "").split("-").map(Number);
    const body = p.text.split("\n\n").at(-1)!;
    const first = Number(body.match(/^Item (\d+)/)?.[1] ?? from);
    assert.ok(
      first >= from && first <= (to ?? from),
      `"${p.label}" does not hold the line its text starts on (${first})`,
    );
  }
  assert.equal(new Set(passages.map((p) => p.label)).size, passages.length);
});

test("[source-07] a passage whose last paragraph repeats an earlier one names all its lines", () => {
  // A Markdown file with rules ("---") between its parts: the last paragraph
  // of the passage is the same text as one near its start.
  const text =
    "# Example Hall\n\n---\n\nFire doors stay closed.\n\n---\n\nCall Northfield Facilities at 555-0100.\n\n---\n";
  const passages = chunkPages("doc", "ver", [{ page: 1, text }], "text");
  assert.deepEqual(
    passages.map((p) => p.label),
    ["lines 1-11"],
  );
});

const MOLD =
  "Report suspected mold to Facilities Services at 555-0100. Facilities inspects a reported area within 2 business days.";
const reasonOf = (body: string, label: string) => {
  const sent: WriterPassage[] = [
    {
      tag: "P1",
      id: "p1",
      title: "Northfield Mold Response Procedure",
      publisher: "Northfield College (fictional)",
      dated: "Adopted March 3, 2025",
      label,
      text: MOLD,
      upload: true,
    },
  ];
  const r = checkReply(
    JSON.stringify({
      supported: "full",
      points: [{ heading: "Mold", text: body, cites: ["P1"] }],
      not_covered: "",
    }),
    "How do I report mold?",
    sent,
  );
  return r.ok ? "ok" : r.reason;
};

test("[source-07] a line label supports the lines, not the same number elsewhere", () => {
  assert.equal(
    reasonOf("The safety office is on floor 24.", "lines 24-43"),
    "unsupported-number",
  );
  assert.equal(reasonOf("See lines 24-43 of the procedure.", "lines 24-43"), "ok");
});

test("[source-08] a PDF passage says its number is the PDF's page, not the printed one", () => {
  const text = `${lines(1, 8)}\nThe Example Hall store room is locked after 22:00.`;
  assert.equal(
    chunkPages("doc", "ver", [{ page: 3, text }])[0].label,
    "PDF page 3",
  );
  const two = chunkPages("doc", "ver", [
    { page: 1, text },
    { page: 2, text: lines(9, 16) },
  ]);
  // Round 2 (Claude, Nov 29, 2026): "PDF pages 1-2" exists only with
  // search-08's page carry, so the second label may name page 2 alone.
  assert.equal(two[0].label, "PDF page 1");
  assert.match(two[1].label, /^PDF pages? (?:1-)?2$/);
});

// Round 2 (Claude, Nov 29, 2026): a test of two rows together, so it carries
// neither row's tag alone. On the live code checkReply accepts a page label's
// number as support anywhere in the reply, which is check-05's problem
// (tested in check-number-words); this test says that the new "PDF page"
// label must also be covered once both repairs are in (the quality pass's
// dd0e4ee adds "(?:pdf )?" to check-05's rule).
test("[source-08 with check-05] a PDF page label supports the page, not the same number elsewhere", () => {
  assert.equal(
    reasonOf("The safety office is on floor 7.", "PDF page 7"),
    "unsupported-number",
  );
  assert.equal(reasonOf("See page 7 of the procedure.", "PDF page 7"), "ok");
  assert.equal(reasonOf("See PDF page 7 of the procedure.", "PDF page 7"), "ok");
});
