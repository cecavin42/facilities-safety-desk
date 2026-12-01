// Written by Claude (fix-efficiency-201, Nov 30, 2026). Backlog row: search-10.
// Finding efficiency-201: the store of passages already read word by word was
// emptied at 5,000 entries, so with a larger library every search read the
// whole library again. This test counts reads of each passage's text instead
// of timing, so it does not depend on how fast the PC is.
// All text is made up ("Northfield", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";
import type { Passage } from "../../src/lib/search";

const WORDS = "boiler valve ladder glove helmet badge locker kettle drill hose filter pump vent tank cart".split(" ");

// Passages whose text reads are counted. A passage taken from the store costs
// one read (the check that its text has not changed); reading it word by word
// again costs more.
function library(size: number, prefix: string) {
  let reads = 0;
  const passages = Array.from({ length: size }, (_, i) => {
    const text = `Northfield rule ${i} (1979): the ${WORDS[i % WORDS.length]} in room ${i} is checked by the ${WORDS[(i * 7) % WORDS.length]} crew, call 555-01${String(i % 100).padStart(2, "0")}.`;
    return {
      id: `${prefix}-${i}`,
      docId: `nf-${i % 40}`,
      label: `page ${i + 1}`,
      get text() {
        reads++;
        return text;
      },
    } as Passage;
  });
  return {
    passages,
    take() {
      const n = reads;
      reads = 0;
      return n;
    },
  };
}

test("[search-10] a library above 5,000 passages is not read again on the next search", () => {
  const lib = library(5200, "nf-large");
  retrieveCandidates("Who checks the boiler valve?", 8, lib.passages);
  lib.take();
  retrieveCandidates("Who checks the ladder in room 12?", 8, lib.passages);
  const second = lib.take();
  // About one read per passage (plus the few best passages' excerpts); with
  // the bug nearly every passage is read word by word again (3 reads each).
  assert.ok(second < 5200 * 1.5, `second search read passage text ${second} times for 5,200 passages`);
});

test("[search-10] the word check after a search on a large library uses what was read", () => {
  const lib = library(5200, "nf-check");
  retrieveCandidates("Who checks the boiler valve?", 8, lib.passages);
  lib.take();
  assert.equal(sharesAWord("zeppelin orchestra", lib.passages), false);
  const reads = lib.take();
  assert.ok(reads < 5200 * 1.5, `word check read passage text ${reads} times for 5,200 passages`);
});

test("[search-10] guard: a passage whose text changed under the same id is read again", () => {
  const before = [{ id: "nf-guard-1", docId: "nf-guard", label: "page 1", text: "Northfield boiler inspection, 1979." }] as Passage[];
  assert.equal(retrieveCandidates("boiler", 8, before).length, 1);
  assert.equal(sharesAWord("boiler", before), true);
  const after = [{ ...before[0], text: "Northfield kettle cleaning, 1979." }] as Passage[];
  assert.equal(retrieveCandidates("boiler", 8, after).length, 0);
  assert.equal(retrieveCandidates("kettle", 8, after).length, 1);
  assert.equal(sharesAWord("boiler", after), false);
});

test("[search-10] guard: a small library gives the same results on repeated searches", () => {
  const lib = library(300, "nf-small");
  const first = retrieveCandidates("Who checks the ladder in room 12?", 8, lib.passages).map((p) => p.id);
  const second = retrieveCandidates("Who checks the ladder in room 12?", 8, lib.passages).map((p) => p.id);
  assert.ok(first.length > 0);
  assert.deepEqual(second, first);
});
