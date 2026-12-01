// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-large-library.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search on a library larger than 5,000 passages: what was read for
// one question is kept for the next. All text is made up ("Northfield").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates } from "../../src/lib/search";

const WORDS = "boiler valve ladder glove helmet badge locker kettle drill hose filter pump vent tank cart".split(" ");
const PASSAGES = Array.from({ length: 6000 }, (_, i) => ({
  id: `large-${i}`,
  docId: `nf-${i % 40}`,
  label: `page ${i + 1}`,
  text: `Northfield rule ${i}: the ${WORDS[i % WORDS.length]} in room ${i} is checked by the ${WORDS[(i * 7) % WORDS.length]} crew every ${WORDS[(i * 3) % WORDS.length]} shift, item ${i * 13}.`,
}));

test("[search-10] large library: the second search does not read the library again", () => {
  const time = (question: string) => {
    const start = performance.now();
    retrieveCandidates(question, 8, PASSAGES);
    return performance.now() - start;
  };
  const first = time("Who checks the boiler valve?");
  const second = time("Who checks the ladder in room 12?");
  assert.ok(second < first / 4, `first ${first.toFixed(0)} ms, second ${second.toFixed(0)} ms`);
});
