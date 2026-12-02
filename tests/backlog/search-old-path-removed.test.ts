// Written by Claude (fix-rag-105, Nov 30, 2026). Finding rag-105.
// The old search path (ask, bm25, coverage, idf, bestExcerpt, declineMessage,
// MIN_COVERAGE) in src/lib/search.ts had no caller, yet it read every passage
// of the bundled library each time the module loaded. It must be gone; the
// live path (retrieveCandidates, sharesAWord) and the evaluation copy in
// tests/baseline-search.ts must keep working. All text is made up
// ("Northfield", 555-0142, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as search from "../../src/lib/search";
import * as baseline from "../baseline-search";

const source = readFileSync(
  new URL("../../src/lib/search.ts", import.meta.url),
  "utf8",
);

test("rag-105: the unused old search path is not exported any more", () => {
  assert.equal("ask" in search, false);
});

test("rag-105: loading the module does not index the bundled library", () => {
  // The old path built its word index at module level from PASSAGES.
  assert.doesNotMatch(source, /^const indexed = PASSAGES\.map/m);
  for (const name of ["bm25", "coverage", "idf", "bestExcerpt", "declineMessage"])
    assert.doesNotMatch(source, new RegExp(`^function ${name}\\(`, "m"), name);
  assert.doesNotMatch(source, /MIN_COVERAGE/);
});

const PASSAGES = [
  {
    id: "nf-1",
    docId: "nf-safety",
    label: "page 1",
    text: "Northfield forklifts are inspected daily before each shift by the operator, as required since 1979.",
  },
  {
    id: "nf-2",
    docId: "nf-safety",
    label: "page 2",
    text: "Report an injury to your supervisor at once, or call the Northfield safety office at 555-0142.",
  },
  ...Array.from({ length: 12 }, (_, i) => ({
    id: `nf-x${i}`,
    docId: "nf-safety",
    label: `page ${i + 3}`,
    text: `Northfield room ${i} holds shelving, tables and chairs for general storage.`,
  })),
];

test("rag-105 guard: retrieveCandidates still finds the passage", () => {
  const found = search.retrieveCandidates(
    "How often are forklifts inspected?",
    3,
    PASSAGES,
  );
  assert.equal(found[0]?.id, "nf-1");
  const contact = search.retrieveCandidates(
    "Who do I call about an injury?",
    3,
    PASSAGES,
  );
  assert.equal(contact[0]?.id, "nf-2");
});

test("rag-105 guard: sharesAWord still works", () => {
  assert.equal(search.sharesAWord("forklift inspection", PASSAGES), true);
  assert.equal(search.sharesAWord("zebra", PASSAGES), false);
});

test("rag-105 guard: the evaluation baseline keeps its own ask", () => {
  assert.equal(typeof baseline.ask, "function");
});
