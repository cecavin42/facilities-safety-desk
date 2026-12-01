// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-short-passages.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-06. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The page's own search must not show page footers or web navigation text as
// "related passages". The documents are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerFromTopics } from "../../src/lib/assistant/answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";

const REAL =
  "The BSFRR is the Building Safety and Fire Readiness Report. Northfield publishes it each October 1 with three years of crime and fire statistics for Example Hall and the other buildings, and the policies behind them.";
const CATALOG = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    {
      id: "nf-bsfrr",
      title: "Northfield Building Safety and Fire Readiness Report",
      owner: "Northfield College (fictional)",
      dated: "2025 · version 1",
      url: "https://example.invalid/nf-bsfrr",
      credit: "Fictional text for tests.",
      origin: "upload",
      scope: "Fictional college report",
    },
  ],
  [
    ...BUILTIN_CATALOG.passages,
    { id: "nf-bsfrr-1", docId: "nf-bsfrr", label: "page 3", text: "Northfield BSFRR 2025 | page 3" },
    { id: "nf-bsfrr-2", docId: "nf-bsfrr", label: "page 4", text: "Northfield BSFRR 2025 | page 4" },
    { id: "nf-bsfrr-3", docId: "nf-bsfrr", label: "page 5", text: REAL },
  ],
);

test("[search-06] related passages under 120 characters are not shown", () => {
  const answer = answerFromTopics("What is the BSFRR?", undefined, CATALOG);
  assert.equal(answer.method, "source-search");
  assert.deepEqual(
    answer.evidence.map((e) => e.id),
    ["nf-bsfrr-3"],
  );
});

test("[search-06] a question that matches only footers gets the honest 'not found'", () => {
  const only = catalogOf(CATALOG.documents, CATALOG.passages.filter((p) => p.id !== "nf-bsfrr-3"));
  const answer = answerFromTopics("What is the BSFRR?", undefined, only);
  assert.equal(answer.evidence.length, 0);
  assert.equal(answer.outcome, "unsupported");
});

// Search by meaning may add passages beside a keyword match, never show them
// on their own. A footer that matched the words is no keyword match.
test("[search-06] a footer-only keyword match does not let passages found by meaning alone through", () => {
  const OTHER =
    "Example Hall keeps two fire extinguishers on every floor. Northfield staff check each one monthly and tag it with the date, and a missing tag is reported to Facilities at 555-0100.";
  const docs = CATALOG.documents;
  const passages = [
    ...CATALOG.passages.filter((p) => p.id !== "nf-bsfrr-3"),
    { id: "nf-bsfrr-9", docId: "nf-bsfrr", label: "page 9", text: OTHER },
  ];
  const answer = answerFromTopics("What is the BSFRR?", undefined, catalogOf(docs, passages), {
    model: "m",
    ids: ["nf-bsfrr-9"],
  });
  assert.deepEqual(answer.evidence.map((e) => e.id), []);
  assert.equal(answer.outcome, "unsupported");
});

test("[search-06] with a real keyword match, passages found by meaning still join it", () => {
  const OTHER =
    "Example Hall keeps two fire extinguishers on every floor. Northfield staff check each one monthly and tag it with the date, and a missing tag is reported to Facilities at 555-0100.";
  const passages = [...CATALOG.passages, { id: "nf-bsfrr-9", docId: "nf-bsfrr", label: "page 9", text: OTHER }];
  const answer = answerFromTopics("What is the BSFRR?", undefined, catalogOf(CATALOG.documents, passages), {
    model: "m",
    ids: ["nf-bsfrr-9"],
  });
  assert.deepEqual(answer.evidence.map((e) => e.id).sort(), ["nf-bsfrr-3", "nf-bsfrr-9"]);
});
