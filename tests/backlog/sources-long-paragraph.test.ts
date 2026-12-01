// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-long-paragraph.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: source-04, source-05, source-06.
import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "../../src/lib/sources";

// Made-up text only: an imaginary "Northfield" organisation. A PDF page holds
// no blank line, so the whole page is one long paragraph that has to be cut.
const WORDS = [
  "Residents",
  "of",
  "Example",
  "Hall",
  "report",
  "every",
  "blocked",
  "exit",
  "to",
  "the",
  "Northfield",
  "facilities",
  "office",
  "without",
  "delay,",
  "and",
  "inspectors",
  "record",
  "corrective",
  "action.",
];
const words = (length: number) => {
  let text = "";
  for (let i = 0; text.length < length; i++)
    text += `${text ? " " : ""}${WORDS[i % WORDS.length]}-${i}`;
  return text.slice(0, length).trimEnd();
};
const LONE_HALF = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

test("[source-04] a long page is cut between words, never inside one", () => {
  for (const length of [3300, 3301, 3307, 4900]) {
    const page = words(length);
    const passages = chunkPages("doc", "ver", [{ page: 1, text: page }]);
    assert.ok(passages.length >= 2);
    for (const p of passages) {
      const at = page.indexOf(p.text);
      assert.ok(at >= 0, "a passage is not a piece of the page");
      const end = at + p.text.length;
      assert.ok(
        at === 0 || /\s/.test(page[at - 1]),
        `a passage starts inside a word: "${p.text.slice(0, 20)}"`,
      );
      assert.ok(
        end === page.length || /\s/.test(page[end]),
        `a passage ends inside a word: "${p.text.slice(-20)}"`,
      );
    }
  }
});

test("[source-05] no piece of a long page is a pure repeat of the piece before", () => {
  for (const length of [3000, 3150, 4500]) {
    const passages = chunkPages("doc", "ver", [
      { page: 1, text: words(length) },
    ]);
    for (const a of passages)
      for (const b of passages)
        assert.ok(
          a === b || !b.text.includes(a.text),
          `a passage of ${a.text.length} characters lies inside another`,
        );
  }
});

test("[source-06] a character is never cut in half", () => {
  const flame = "\u{1F525}";
  const pages = [
    // The probe of the audit: a character across position 1,600.
    `${words(1599)}${flame}${words(508)}`,
    `${words(1598)} ${flame} ${words(1677)}`,
    // No white space to cut at.
    `${"a".repeat(1599)}${flame}${"b".repeat(1500)}${flame}${"c".repeat(1700)}`,
  ];
  for (const text of pages) {
    const passages = chunkPages("doc", "ver", [{ page: 1, text }]);
    assert.ok(passages.length >= 2);
    for (const p of passages)
      assert.ok(!LONE_HALF.test(p.text), "a passage holds half a character");
    // What the database is sent: JSON writes a lone half as an escape
    // ("\ud83d"), which PostgreSQL refuses (22P02).
    assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify(passages)));
  }
});
