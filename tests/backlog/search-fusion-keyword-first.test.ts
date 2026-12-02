// search-14 / rag-203: the fusion of keyword and meaning rankings reorders the
// list before it is cut, so it does not "only add" to keyword search. The
// header of semantic.ts must say so. The other tests guard what must not
// change. Invented fixtures: Northfield, phone 555-0142, built 1979.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { retrieveCandidates } from "../../src/lib/search";

const passage = (id: string, text: string) => ({ id, docId: "northfield", label: id, text });
// 30 passages that match "boiler room" with falling strength (more mentions
// in the first ones), and 200 that do not match at all.
const BOILER = Array.from({ length: 30 }, (_, i) =>
  passage(
    `boiler-${i + 1}`,
    `Northfield Hall (built 1979), note ${i + 1}: ${"the boiler room ".repeat(Math.max(1, 6 - Math.floor(i / 6)))}` +
      `is kept locked; staff call 555-0142 and log entry number ${i + 1} ${"in the visitor book ".repeat(1 + (i % 7))}.`,
  ),
);
const OTHERS = Array.from({ length: 200 }, (_, i) =>
  passage(`desk-${i}`, `The Northfield front desk keeps key ${i} for office ${i} and records who takes it.`),
);
const PASSAGES = [...BOILER, ...OTHERS];
const question = "Who may enter the boiler room?";
const keywordOrder = () => retrieveCandidates(question, 50, PASSAGES, 0).map((p) => p.id);

test("search-14: the header of semantic.ts does not claim the fusion only adds", () => {
  const source = readFileSync(new URL("../../src/lib/assistant/semantic.ts", import.meta.url), "utf8");
  assert.ok(!/only ever adds/.test(source), "semantic.ts still says the result only ever adds to keyword search");
  assert.match(source, /first keyword passage can drop out/);
});

test("search-14: the behaviour the comment describes (keyword #1 can drop out of 3)", () => {
  const k = keywordOrder();
  assert.equal(k.length, 30, "all 30 boiler passages match by keyword");
  const meaning = [k[29], k[24], k[19], k[14], k[11], k[9], "desk-1", "desk-2"];
  const fused = retrieveCandidates(question, 3, PASSAGES, 0, { model: "stand-in", ids: meaning }).map((p) => p.id);
  assert.deepEqual(fused, [k[9], k[11], k[14]]);
  assert.ok(!fused.includes(k[0]));
});

test("guard: keyword #1 stays first when it is also close in meaning", () => {
  const k = keywordOrder();
  const meaning = [k[0], k[24], k[19], k[14], k[11], k[9], "desk-1", "desk-2"];
  const fused = retrieveCandidates(question, 3, PASSAGES, 0, { model: "stand-in", ids: meaning }).map((p) => p.id);
  assert.equal(k.length, 30);
  assert.equal(fused[0], k[0]);
});

test("guard: without a meaning ranking the keyword order is unchanged", () => {
  const k = keywordOrder();
  assert.equal(k.length, 30);
  assert.deepEqual(retrieveCandidates(question, 3, PASSAGES, 0).map((p) => p.id), k.slice(0, 3));
});

test("guard: passages found only by meaning are never shown on their own", () => {
  const ranking = { model: "stand-in", ids: ["desk-1", "desk-2"] };
  assert.deepEqual(retrieveCandidates("parking permit fees", 3, PASSAGES, 0, ranking), []);
});
