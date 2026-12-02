// Written by Claude (fix-rag-402, Nov 30, 2026). Finding rag-402 on backlog
// row source-16: the carried "last sentence" could be 300 characters of list
// items, a second copy of a banned-items list without its lead-in.
// Made-up documents only: an imaginary "Northfield" organisation.
import test from "node:test";
import assert from "node:assert/strict";
import { chunkPages } from "../../src/lib/sources";

const leadIn = "The following items are NOT permitted in the shop:";
const rules = (from: number, count: number) =>
  Array.from(
    { length: count },
    (_, i) =>
      `Northfield rule ${from + i} applies to every worker in the Example Hall shop since 1979.`,
  );
const items = (count: number, word = "gasoline can") =>
  Array.from({ length: count }, (_, i) => `- item${i + 1} ${word}`);
const page = (parts: string[]) => [{ page: 1, text: parts.join("\n\n") }];

test("[rag-402] a list that fits in one passage is not copied into the next without its lead-in", () => {
  const passages = chunkPages(
    "doc",
    "ver",
    page([...rules(1, 14), leadIn, ...items(12), ...rules(15, 6)]),
  );
  assert.ok(passages.length >= 2);
  assert.ok(passages[0].text.includes(leadIn));
  for (const [i, p] of passages.entries())
    assert.ok(
      !p.text.includes("gasoline can") || p.text.includes("NOT permitted"),
      `passage ${i + 1} holds list items without "NOT permitted"`,
    );
  // The rule after the list is still carried into the next passage.
  const last = passages[0].text.split("\n").at(-1)!;
  assert.ok(passages[1].text.startsWith(last));
});

test("[rag-402 guard] a list cut between passages keeps its lead-in", () => {
  const list = items(80);
  const passages = chunkPages(
    "doc",
    "ver",
    page([...rules(1, 3), leadIn, ...list, ...rules(4, 3)]),
  );
  const withItems = passages.filter((p) => p.text.includes("gasoline can"));
  assert.ok(withItems.length >= 2, "the list fits in one passage");
  for (const p of withItems)
    assert.ok(p.text.includes("NOT permitted"), "a piece of the list lost its lead-in");
  assert.ok(withItems[1].text.startsWith(`${leadIn}\n\n- item`));
});

test("[rag-402 guard] a lead-in is not carried into a passage that is not the list", () => {
  // Lead-in and items fill passage 1 almost to 1,600 characters, so the next
  // rule starts passage 2.
  const list: string[] = [];
  for (const item of items(200))
    if ([leadIn, ...list, item].join("\n\n").length <= 1600) list.push(item);
  const long = `Northfield rule 99 asks every worker to sign the shop book before work, ${"and to read it again each month, ".repeat(8)}since 1979.`;
  const passages = chunkPages("doc", "ver", page([leadIn, ...list, long]));
  assert.equal(passages.length, 2);
  assert.ok(passages[0].text.endsWith(list.at(-1)!));
  assert.ok(!passages[1].text.includes("NOT permitted"));
  assert.ok(!passages[1].text.includes("- item"));
});
