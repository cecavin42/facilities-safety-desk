// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-search-contact-verb.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: search-02. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Keyword search: in "Who do I contact about X?" the subject is X. The verb
// ("contact", "call", "reach") is already a preference for passages that give
// a phone number or an address, and does not also count as a subject word.
// All text is made up ("Northfield", "Example Hall", 555-0100).
import test from "node:test";
import assert from "node:assert/strict";
import { retrieveCandidates } from "../../src/lib/search";

const OFFICES = ["parking", "library", "housing", "catering", "printing", "athletics", "mailroom", "bookstore", "chapel"];
const CONTACTS = OFFICES.map((office, i) => ({
  id: `contact-${office}`,
  docId: "nf-directory",
  label: `page ${i + 1}`,
  text: `Questions about ${office}: contact the Northfield ${office} office at 555-01${String(i).padStart(2, "0")}. Contact them on weekdays.`,
}));
const FILLER = Array.from({ length: 30 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "nf-hall",
  label: `page ${i + 1}`,
  text: `Example Hall rule ${i}: the custodial staff clean room ${i} every evening and return the keys to the front desk before the building closes.`,
}));
const SABBATICAL = {
  id: "sabbatical",
  docId: "nf-handbook",
  label: "page 45",
  text: "Faculty members become eligible for a sabbatical after six full years on the faculty. The request goes to the department chair by October 1 of the year before the sabbatical, with a plan of the work to be done.",
};
// The subject is named in a few passages, as a real handbook does.
const MORE_SABBATICAL = [
  "A sabbatical is paid at full salary for one semester or at half salary for a full year, and benefits continue during the leave.",
  "After the sabbatical the faculty member sends a short summary of the project to the department chair and the dean.",
].map((text, i) => ({ id: `sabbatical-${i + 2}`, docId: "nf-handbook", label: `page ${46 + i}`, text }));
const PASSAGES = [...CONTACTS, ...FILLER, SABBATICAL, ...MORE_SABBATICAL];

test("[search-02] contact questions: the subject outranks passages that only say 'contact'", () => {
  for (const question of [
    "Who do I contact about a sabbatical?",
    "Who do I call about a sabbatical?",
    "How do I reach someone about my sabbatical?",
  ]) {
    const found = retrieveCandidates(question, 8, PASSAGES, 0.34).map((p) => p.id);
    assert.ok(found[0]?.startsWith("sabbatical"), `${question}: ${found.join(", ")}`);
  }
});

test("[search-02] contact questions: a passage with the subject and a phone number still comes first", () => {
  const withPhone = {
    ...SABBATICAL,
    id: "sabbatical-phone",
    text: SABBATICAL.text + " Questions go to the Northfield faculty office at 555-0100.",
  };
  const found = retrieveCandidates(
    "Who do I contact about a sabbatical?",
    8,
    [...PASSAGES, withPhone],
    0.34,
  ).map((p) => p.id);
  assert.equal(found[0], "sabbatical-phone");
});

test("[search-02 guard] contact questions: a question that is only the verb keeps it", () => {
  const found = retrieveCandidates("Who do I contact?", 8, PASSAGES, 0.34).map((p) => p.id);
  assert.ok(found.length > 0 && found.every((id) => id.startsWith("contact-")));
});
