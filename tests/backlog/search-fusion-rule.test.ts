// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-fusion-rule.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-14. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Hybrid search: the rule of the fusion, stated as tests. A passage found by
// meaning can take a place of a keyword passage in the list; whether there is
// anything to show stays a keyword decision. Made-up text ("Example Hall").
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { retrieveCandidates } from "../../src/lib/search";

const passage = (id: string, text: string) => ({ id, docId: "nf", label: id, text });
const KEYWORD = [1, 2, 3, 4, 5].map((i) =>
  passage(`ladder-${i}`, `Ladder rule ${i}: ladders in Example Hall are checked ${"before use ".repeat(i)}and tagged when damaged.`),
);
const OTHERS = Array.from({ length: 20 }, (_, i) =>
  passage(`other-${i}`, `The front desk of Example Hall keeps key ${i} for room ${i} and logs who takes it.`),
);
const PASSAGES = [...KEYWORD, ...OTHERS];
const question = "How are ladders checked?";

test("[search-14 guard] fusion: a passage found by meaning can replace a keyword passage", () => {
  const keyword = retrieveCandidates(question, 3, PASSAGES, 0).map((p) => p.id);
  assert.equal(keyword.length, 3);
  const fused = retrieveCandidates(question, 3, PASSAGES, 0, {
    model: "stand-in",
    ids: ["other-7"],
  }).map((p) => p.id);
  // First on both lists ties; the keyword passage goes first on a tie.
  assert.deepEqual(fused, [keyword[0], "other-7", keyword[1]]);
});

test("[search-14 guard] fusion: passages found by meaning are never shown on their own", () => {
  const ranking = { model: "stand-in", ids: ["other-1", "other-2"] };
  assert.deepEqual(retrieveCandidates("parking permit fees", 3, PASSAGES, 0, ranking), []);
});

test("[search-14] fusion: the comment in semantic.ts says what the fusion does", () => {
  const source = readFileSync(new URL("../../src/lib/assistant/semantic.ts", import.meta.url), "utf8");
  assert.ok(!/only ever adds/.test(source), "semantic.ts still says the fusion only adds");
});
