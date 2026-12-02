// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-spec-questions.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: docs-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// tests-docs#12: the spec names docs/test-questions.json as the assistant's
// runnable test set (spec sections on testing), but no test read it: an edit
// there changed nothing. This file runs every case in it, read when the test
// starts, through the assistant's own code with the bundled documents.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { answerFromTopics, scopeGap } from "../../src/lib/assistant/answer";
import type { Later } from "./_later";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import { CASES } from "../assistant-cases";

type SpecCase = {
  id: string;
  question: string;
  expect: "answer" | "decline" | "no-bundled-answer";
  must_contain?: string[];
  cite?: string[];
  doc?: string[];
};
const spec: { cases: SpecCase[] } = JSON.parse(
  readFileSync(path.join(__dirname, "..", "..", "docs", "test-questions.json"), "utf8"),
);

// A "cite" entry names a rule section ("29 CFR 1910.178(l)(4)(ii)"), which
// may be wider or narrower than the passage's label. The Tennessee passages
// are labelled by page, so the Tennessee case cites its page ("page 1").
function cites(cite: string, labels: string[]) {
  const section = cite.replace(/^29 CFR /, "");
  // A page is matched whole: "page 1" is not "page 10".
  if (/^page \d+$/.test(section)) return labels.includes(section);
  return labels.some(
    (label) =>
      section.startsWith(label) ||
      label.startsWith(section) ||
      label.includes(section.replace(/^1910\.178/, "")),
  );
}

test("[docs-04 guard] a page cite matches that page only", () => {
  assert.equal(cites("page 1", ["page 10", "page 11"]), false);
  assert.equal(cites("page 1", ["page 3", "page 1"]), true);
});

test("[docs-04 guard] the spec's test set is not empty and every case says what it expects", () => {
  assert.ok(spec.cases.length > 0);
  for (const c of spec.cases)
    assert.ok(["answer", "decline", "no-bundled-answer"].includes(c.expect), c.id);
});

for (const c of spec.cases)
  // On the live code every case but q3 passes (guards); q3 cites a section label no passage has.
  test(`[docs-04${c.id === "q3-hospitalization-reporting" ? "" : " guard"}] spec case ${c.id} (${c.expect})`, () => {
    const result = answerFromTopics(c.question, undefined, BUILTIN_CATALOG);
    if (c.expect === "decline") {
      assert.equal(result.answered, false, result.message);
      // (Task 06: the quality pass reads its own result.rule here; the live code has scopeGap.)
      // (Round 2: result.rule is typed with _later.ts, since the live answer has no such field.)
      assert.ok((result as Later<typeof result, "rule">).rule ?? scopeGap(c.question, false), `${c.id}: a decline is made by a step-1 rule`);
      return;
    }
    if (c.expect === "no-bundled-answer") {
      assert.equal(result.answered, false, result.message);
      return;
    }
    assert.equal(result.answered, true, result.message);
    const text = [result.message, ...result.sections.map((s) => s.summary)]
      .join(" ")
      .toLowerCase();
    for (const phrase of c.must_contain ?? [])
      assert.ok(text.includes(phrase.toLowerCase()), `${c.id}: missing "${phrase}"`);
    if (c.doc)
      assert.ok(
        result.evidence.some((e) => c.doc!.includes(e.documentId)),
        `${c.id}: no passage from ${c.doc.join(", ")}`,
      );
    if (c.cite)
      assert.ok(
        c.cite.some((cite) => cites(cite, result.evidence.map((e) => e.label))),
        `${c.id}: no passage labelled ${c.cite.join(" or ")}`,
      );
  });

test("[docs-04] npm run test:assistant runs the spec's cases as written", () => {
  for (const c of spec.cases) {
    const runs = CASES.find((x) => x.id === c.id);
    assert.ok(runs, `${c.id} is not in tests/assistant-cases.ts`);
    const supported = c.expect === "answer";
    assert.deepEqual(runs, {
      id: c.id,
      question: c.question,
      supported,
      phrases: supported ? c.must_contain : undefined,
      docs: supported ? c.doc : undefined,
    });
  }
});
