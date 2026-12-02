// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-whole-address.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-01. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// An address passes only when the cited passage holds that whole address. A
// passage that wraps "campus." and "safety@example.edu" across a line holds
// the longer address, so the shorter one does not pass; nor does the first
// part of a longer address. Made-up addresses only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const reasonOf = (passageText: string, body: string) => {
  const sent: WriterPassage[] = [
    {
      tag: "P1",
      id: "p1",
      title: "Northfield Records Procedure",
      publisher: "Northfield College (fictional)",
      dated: "2026 edition",
      label: "page 2",
      text: passageText,
      upload: true,
    },
  ];
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Copies", text: body, cites: ["P1"] }], not_covered: "" }),
    "Where do I ask for a copy of the record?",
    sent,
  );
  return r.ok ? "ok" : r.reason;
};

test("[check-01] the tail of an address wrapped across a line does not pass", () => {
  const wrapped = "Ask for a copy of the record by writing to campus.\nsafety@example.edu at Example Hall.";
  assert.equal(reasonOf(wrapped, "Write to safety@example.edu."), "unsupported-contact");
  assert.equal(reasonOf(wrapped, "Write to campus.safety@example.edu."), "ok");
  const hyphen = "Ask for a copy of the record by writing to records-\noffice@example.edu at Example Hall.";
  assert.equal(reasonOf(hyphen, "Write to office@example.edu."), "unsupported-contact");
});

test("[check-01] the first part of a longer address does not pass", () => {
  const longer = "Ask for a copy of the record by writing to safety@example.edu.au at Example Hall.";
  assert.equal(reasonOf(longer, "Write to safety@example.edu."), "unsupported-contact");
  assert.equal(reasonOf(longer, "Write to safety@example.edu.au."), "ok");
});

test("[check-01 guard] an address on its own still passes, wrapped or at a sentence end", () => {
  assert.equal(reasonOf("Ask for a copy of the record by writing to\nsafety@example.edu at Example Hall.", "Write to safety@example.edu."), "ok");
  assert.equal(reasonOf("Ask for a copy of the record at safety@example.edu. Then wait for a reply.", "Write to safety@example.edu."), "ok");
  assert.equal(reasonOf("Ask for a copy of the record (safety@example.edu) at Example Hall.", "Write to safety@example.edu."), "ok");
});

test("[check-01] a web address after a sentence end, or an address after a dash standing alone, still passes", () => {
  // A web address cannot continue the word before it: "online." and
  // "https://..." are two things, wrapped or not.
  const url = "https://northfield.example/records/form";
  assert.equal(reasonOf(`Ask for a copy of the record online. ${url} is the form.`, `Use ${url} to ask.`), "ok");
  assert.equal(reasonOf(`Ask for a copy of the record online.\n${url} is the form.`, `Use ${url} to ask.`), "ok");
  assert.equal(reasonOf("Ask for a copy of the record online. www.northfield.example/records is the page.", "Use www.northfield.example/records to ask."), "ok");
  // A dash with a space on each side joins nothing.
  assert.equal(reasonOf("Records office - safety@example.edu - answers requests for a copy.", "Write to safety@example.edu."), "ok");
  // A dash or dot attached to the word before still joins across a line.
  assert.equal(reasonOf("Ask for a copy of the record by writing to records-\noffice@example.edu at Example Hall.", "Write to office@example.edu."), "unsupported-contact");
  assert.equal(reasonOf("Ask for a copy of the record by writing to campus.\nsafety@example.edu at Example Hall.", "Write to safety@example.edu."), "unsupported-contact");
});
