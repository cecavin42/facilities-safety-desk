// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-sources-chunks.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog rows: search-08, source-16, search-08 guard.
//
// Round 1 of the overhaul (Claude, Nov 28, 2026), so that each row's tests
// prove that row alone:
// - "carrying a sentence into the next passage adds no passages" checks that a
//   passage inside a page starts with the last sentence of the one before: the
//   source-16 repair (237db64), so it is now named [source-16], not [search-08].
// - the page-break test accepted only the label "PDF pages 1-2", which needs the
//   source-08 repair (PDF page labels, dd0e4ee) as well; it now takes the
//   search-08 repair's own "pages 1-2" too.
import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "../../src/lib/sources";

// Made-up documents only: an imaginary "Northfield" organisation.
const filler = (topic: string, count: number) =>
  Array.from(
    { length: count },
    (_, i) =>
      `Rule ${i + 1} about ${topic} at Example Hall applies to every resident and visitor.`,
  ).join("\n");

test("[search-08] a sentence that runs over a page break is whole in one passage", () => {
  const pages = [
    {
      page: 1,
      text: `${filler("visitors", 30)}\nPortable Lamps\nA desk lamp brought into Example Hall must carry a Northfield inspection tag and be rated`,
    },
    {
      page: 2,
      text: `Northfield Housing Policy, page 2\nfor the bulb it holds. A lamp is never left lit in an empty Example Hall room.\n${filler("quiet hours", 10)}`,
    },
  ];
  const passages = chunkPages("doc", "ver", pages);
  const whole = passages.find(
    (p) =>
      p.text.includes("must carry a Northfield inspection tag and be rated") &&
      p.text.includes("for the bulb it holds"),
  );
  assert.ok(whole, "no passage holds both halves of the sentence");
  assert.match(whole.label, /^(?:PDF )?pages 1-2$/);
});

test("[source-16] a list inside a page keeps the sentence that says what it is", () => {
  const leadIn =
    "The following items are NOT permitted in Example Hall rooms:";
  const intro = Array.from(
    { length: 17 },
    (_, i) =>
      `Residents of Example Hall follow rule ${i + 1} of the Northfield housing policy at all times.`,
  ).join(" ");
  const page = `${intro} ${leadIn}\n\nCandles and incense. Space heaters of any kind. Halogen lamps.\n\nQuestions go to the hall office at 555-0100.`;
  const passages = chunkPages("doc", "ver", [{ page: 1, text: page }]);
  const list = passages.find((p) => p.text.includes("Space heaters"));
  assert.ok(list);
  assert.ok(
    list.text.includes("NOT permitted"),
    "the list reaches the search without its lead-in",
  );
});

test("[source-16] carrying a sentence into the next passage adds no passages", () => {
  const paragraphs = Array.from(
    { length: 12 },
    (_, i) =>
      `${filler(`topic ${i}`, 5).replace(/\n/g, " ")} This closes paragraph ${i + 1}.`,
  ).join("\n\n");
  const passages = chunkPages("doc", "ver", [{ page: 1, text: paragraphs }]);
  // Without the carried sentence the same paragraphs pack into this many.
  const bodies = paragraphs.split("\n\n");
  let count = 0;
  let size = 0;
  for (const p of bodies) {
    if (size && size + p.length > 1600) {
      count++;
      size = 0;
    }
    size += p.length + (size ? 2 : 0);
  }
  assert.equal(passages.length, count + 1);
  for (let i = 1; i < passages.length; i++)
    assert.ok(
      passages[i].text.startsWith(
        passages[i - 1].text.split(/(?<=[.!?])\s+/).at(-1)!,
      ),
      `passage ${i + 1} does not start with the last sentence of the one before`,
    );
});

test("[search-08 guard] carrying text over a page break adds no passages", () => {
  const one = chunkPages("doc", "ver", [
    { page: 1, text: filler("visitors", 30) },
  ]).length;
  const two = chunkPages("doc", "ver", [
    { page: 1, text: filler("visitors", 30) },
    { page: 2, text: filler("quiet hours", 30) },
  ]).length;
  assert.equal(two, 2 * one);
});
