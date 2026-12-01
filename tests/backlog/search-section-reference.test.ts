// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-section-reference.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-13. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: a section reference read under an answer ("1910.178(m)(4)")
// finds the passage that carries that label. The bundled passages are the
// public federal forklift standard; the made-up ones say "Northfield".
import test from "node:test";
import assert from "node:assert/strict";
import data from "../../src/data/documents.json";
import { retrieveCandidates, type Passage } from "../../src/lib/search";

const BUNDLED = data.passages as Passage[];

test("[search-13] section reference: the passage labelled with it comes first", () => {
  for (const minCoverage of [0, 0.34, 0.5]) {
    const found = retrieveCandidates("What does 1910.178(m)(4) say?", 1, BUNDLED, minCoverage);
    assert.equal(found[0]?.label, "1910.178(m)(4)", `coverage ${minCoverage}`);
  }
  const deeper = retrieveCandidates("What does 1910.178(c)(2)(iii) require?", 1, BUNDLED, 0.5);
  assert.equal(deeper[0]?.label, "1910.178(c)(2)(iii)");
});

test("[search-13] section reference: a reference in a passage's text is found too", () => {
  const filler = Array.from({ length: 20 }, (_, i) => ({
    id: `filler-${i}`,
    docId: "nf",
    label: `page ${i + 1}`,
    text: `Northfield rule 12.${i}(a) covers room ${i} of Example Hall and the keys kept at the front desk.`,
  }));
  const target = {
    id: "target",
    docId: "nf",
    label: "page 30",
    text: "As rule 12.4(b)(2) says, ladders are checked before each use and tagged when damaged.",
  };
  const found = retrieveCandidates("What is in 12.4(b)(2)?", 1, [...filler, target], 0.5);
  assert.equal(found[0]?.id, "target");
});

test("[search-13 guard] section reference: words and labels of other passages score as before", () => {
  // "page 3" is not a reference: a label without one adds nothing.
  const passages = [
    { id: "a", docId: "nf", label: "page 3", text: "Ladders in Example Hall are checked every month by the Northfield crew." },
    { id: "b", docId: "nf", label: "page 4", text: "The front desk of Example Hall keeps the keys." },
  ];
  assert.deepEqual(
    retrieveCandidates("page 3 ladders", 2, passages, 0).map((p) => p.id),
    ["a"],
  );
});
