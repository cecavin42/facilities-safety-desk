// Written by Claude (robustness-403, Nov 30, 2026). test:sources printed
// "Text PDFs extract with page references" after checking only the status and
// that there were at least three passages; no page reference was read. These
// tests show what the old check let through and that the new check
// (scripts/page-references.ts, used by scripts/check-sources.ts) catches it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chunkPages, extractPages } from "../../src/lib/sources";
import { pageReferenceProblems } from "../../scripts/page-references";

// What test:sources checked before: at least three passages.
const oldCheckPasses = (passages: unknown[]) => passages.length >= 3;

// Invented fixture: Northfield, phone 555-0142, since 1979.
const northfield = (page: number, label = `page ${page}`) => ({
  label,
  text: `Northfield fixture page ${page}. Call 555-0142 for the binder kept since 1979.`,
});

test("[robustness-403] a parser that drops page numbers passed the old check and fails the new one", () => {
  const everyPageOne = [1, 2, 3].map((page) => northfield(page, "page 1"));
  assert.equal(oldCheckPasses(everyPageOne), true);
  assert.notDeepEqual(pageReferenceProblems(everyPageOne, 3), []);
});

test("[robustness-403] passages with no page label or swapped labels fail", () => {
  const unlabelled = [1, 2, 3].map((page) => northfield(page, ""));
  assert.equal(oldCheckPasses(unlabelled), true);
  assert.ok(pageReferenceProblems(unlabelled, 3).length >= 3);
  const swapped = [northfield(2, "page 1"), northfield(1, "page 2"), northfield(3)];
  assert.deepEqual(pageReferenceProblems(swapped, 3), [
    "passage 1 is labelled page 1 but its text is from page 2",
    "passage 2 is labelled page 2 but its text is from page 1",
  ]);
  assert.deepEqual(pageReferenceProblems([...swapped, northfield(4)], 3), [
    "passage 1 is labelled page 1 but its text is from page 2",
    "passage 2 is labelled page 2 but its text is from page 1",
    "page 4 is outside the document's 3 pages",
  ]);
});

// Guard: what must not change. Correct labels pass, and the real parser on the
// real fixture PDF gives passages that pass.
test("[robustness-403] correct page references pass, also from the fixture PDF", async () => {
  assert.deepEqual(pageReferenceProblems([1, 2, 3].map((p) => northfield(p)), 3), []);
  const pdf = new Uint8Array(await readFile("tests/fixtures/source-document.pdf"));
  const pages = await extractPages(pdf, "application/pdf");
  const passages = chunkPages("doc", "version", pages);
  assert.ok(passages.length >= 3);
  assert.deepEqual(pageReferenceProblems(passages, 3), []);
});
