// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-unknown-words.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-01. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search for the model: a question word that occurs in no passage (a
// typo, a word the documents never use) does not outweigh the words that do.
// All text is made up ("Northfield", "Example Hall", 555-0100).
import test from "node:test";
import assert from "node:assert/strict";
import { passagesForWriter } from "../../src/lib/assistant/written-answer";
import { retrieveCandidates } from "../../src/lib/search";
import { catalogOf } from "../../src/lib/source-types";

const MOLD =
  "Report suspected mold in any room to Northfield Facilities at 555-0100. Facilities inspects the area within two business days. Do not disturb visible mold or try to clean it yourself.";
const OTHERS = Array.from({ length: 20 }, (_, i) => ({
  id: `other-${i}`,
  docId: "nf-hall",
  label: `page ${i + 2}`,
  text: `Example Hall rule ${i}: the custodial staff clean room ${i} every evening, and keys ${i < 3 ? "you find " : ""}are returned to the front desk before the building closes for the night.`,
}));
const PASSAGES = [
  { id: "mold", docId: "nf-mold", label: "page 1", text: MOLD },
  ...OTHERS,
];
const TYPO = "What do I do if I find mold in my offce?";

test("[search-01 guard] unknown words: the default keyword match is unchanged", () => {
  // The page (no model to judge) keeps the strict rule.
  assert.deepEqual(retrieveCandidates(TYPO, 8, PASSAGES, 0.5), []);
});

test("[search-01] unknown words: for the model, a typo does not hide the passage that answers", () => {
  const found = retrieveCandidates(
    TYPO,
    8,
    PASSAGES,
    0.34,
    undefined,
    false,
    true,
  ).map((p) => p.id);
  assert.equal(found[0], "mold");
  // A question made mostly of words the library never uses still finds
  // nothing: one common word ("room") does not stand for the question.
  for (const question of ["Zxqv offce?", "Is a pistol or a handgun okay in my room?"])
    assert.deepEqual(
      retrieveCandidates(question, 8, PASSAGES, 0.34, undefined, false, true),
      [],
      question,
    );
});

test("[search-01] unknown words: passagesForWriter sends the mold passage for the typo question", () => {
  const catalog = catalogOf(
    [
      {
        id: "nf-mold",
        title: "Northfield Mold Procedure",
        owner: "Northfield (fictional)",
        dated: "2026",
        url: "https://example.invalid/mold",
        credit: "Fictional text for tests.",
        origin: "upload",
        scope: "Fictional procedure",
      },
      {
        id: "nf-hall",
        title: "Example Hall Rules",
        owner: "Northfield (fictional)",
        dated: "2026",
        url: "https://example.invalid/hall",
        credit: "Fictional text for tests.",
        origin: "upload",
        scope: "Fictional rules",
      },
    ],
    PASSAGES,
  );
  const sent = passagesForWriter(TYPO, catalog).map((p) => p.id);
  assert.equal(sent[0], "mold");
});
