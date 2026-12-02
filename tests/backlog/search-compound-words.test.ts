// Written by Claude (big run, fix-rag-102, Nov 30, 2026).
// Finding rag-102: a compound written apart ("lock out", "fork lift",
// "e-mail") must meet the same word written together ("lockout",
// "forklift", "email"), both ways. All text is made up ("Northfield").
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates, sharesAWord } from "../../src/lib/search";

const holder = (text: string) => [{ id: "x", docId: "x", label: "page 1", text }];

const filler = Array.from({ length: 30 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Northfield hall rule ${i}: the custodial staff clean room ${i} every evening and return the keys to the front desk before the building closes.`,
}));
const lockout = {
  id: "lockout",
  docId: "nf-loto",
  label: "page 1",
  text: "Apply your lockout device and tagout tag before servicing the press.",
};
const lockApart = {
  id: "lock-apart",
  docId: "nf-loto2",
  label: "page 1",
  text: "Lock out and tag out the press before servicing it.",
};
const forklift = {
  id: "forklift",
  docId: "nf-yard",
  label: "page 1",
  text: "Only certified drivers may operate a forklift in the Northfield yard.",
};
const email = {
  id: "email",
  docId: "nf-report",
  label: "page 1",
  text: "Send an email to the Northfield safety office within one day of a near miss.",
};
const library = [...filler, lockout, forklift, email];
const find = (q: string, lib = library) =>
  retrieveCandidates(q, 3, lib, 0.5).map((p) => p.id);

test("[rag-102] 'lock out' finds the lockout passage, like 'lockout'", () => {
  assert.deepEqual(find("How do I do lockout on the press?"), ["lockout"]);
  assert.deepEqual(find("How do I lock out the press?"), ["lockout"]);
  assert.deepEqual(find("How do I lock-out the press?"), ["lockout"]);
});

test("[rag-102] a passage written apart is found by the joined word", () => {
  assert.deepEqual(find("What is the lockout and tagout rule for the press?", [...filler, lockApart]), [
    "lock-apart",
  ]);
});

test("[rag-102] 'fork lift' and 'fork-lift' find the forklift passage", () => {
  assert.deepEqual(find("Who may drive a forklift in the yard?"), ["forklift"]);
  assert.deepEqual(find("Who may drive a fork lift in the yard?"), ["forklift"]);
  assert.deepEqual(find("Who may drive a fork-lift in the yard?"), ["forklift"]);
});

test("[rag-102] 'e-mail' finds the email passage", () => {
  assert.deepEqual(find("Do I send an email about a near miss?"), ["email"]);
  assert.deepEqual(find("Do I send an e-mail about a near miss?"), ["email"]);
  // The word itself must meet, not only the words around it.
  assert.equal(sharesAWord("e-mail", holder("Send an email to the office.")), true);
  assert.equal(sharesAWord("email", holder("Send an e-mail to the office.")), true);
  assert.equal(sharesAWord("lock out", holder("Apply your lockout device.")), true);
  assert.equal(sharesAWord("fork lifts", holder("Operate a forklift.")), true);
});

test("[rag-102 guard] words near the compounds keep their own meaning", () => {
  // "out" alone, "lock" alone and "fork" alone do not become the compound.
  assert.equal(sharesAWord("lock", holder("Apply your lockout device.")), false);
  assert.equal(sharesAWord("fork", holder("Only certified drivers may operate a forklift.")), false);
  assert.equal(sharesAWord("mail", holder("Send an email to the office.")), false);
  // "truck" still reaches the forklift family, as before.
  assert.equal(sharesAWord("truck", holder("Only certified drivers may operate a forklift.")), true);
});
