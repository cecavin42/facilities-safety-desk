// Written by Claude (big run, fix-answers-209, Nov 30, 2026).
// Finding answers-209: full-width or other non-ASCII digits were not read as
// numbers, so a point saying "within ９０ days" passed the number check while
// the reader sees 90. Made-up text: Northfield, 555-01xx, 1979.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SPILL =
  "Report a chemical spill to Northfield Facilities at 555-0142 within 24 hours. The storage room was built in 1979. Keep a 10 foot distance from the spill.";
const sent = (text = SPILL): WriterPassage[] => [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Spill Response Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted March 3, 2025",
    label: "page 2",
    text,
    upload: true,
  },
];
const reasonOf = (body: string, notCovered = "", text?: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Spill", text: body, cites: ["P1"] }], not_covered: notCovered }),
    "How do I report a spill?",
    sent(text),
  );
  return r.ok ? "ok" : r.reason;
};

// Full-width digits (U+FF10 to U+FF19) and Arabic-Indic digits (U+0660 to U+0669).
const wide = (digits: string) => digits.replace(/[0-9]/g, (d) => String.fromCharCode(0xff10 + Number(d)));
const arabic = (digits: string) => digits.replace(/[0-9]/g, (d) => String.fromCharCode(0x0660 + Number(d)));

test("[answers-209] full-width digits the passage does not hold are held back", () => {
  assert.equal(reasonOf(`Report within ${wide("90")} days.`), "unsupported-number");
  assert.equal(reasonOf(`Call Facilities at 555-${wide("0199")}.`), "unsupported-number");
  assert.equal(reasonOf(`The room was built in ${wide("1980")}.`), "unsupported-number");
});

test("[answers-209] other non-ASCII digits the passage does not hold are held back", () => {
  assert.equal(reasonOf(`Report within ${arabic("90")} days.`), "unsupported-number");
});

test("[answers-209] the note on what is missing reads full-width digits too", () => {
  assert.equal(reasonOf("Report within 24 hours.", `The procedure does not cover the first ${wide("90")} days.`), "unsupported-number");
  assert.equal(reasonOf("Report within 24 hours.", `No number is given past the first ${wide("24")} hours.`), "ok");
});

test("[answers-209 guard] digits the passage holds still pass, in any form", () => {
  assert.equal(reasonOf("Report within 24 hours."), "ok");
  assert.equal(reasonOf(`Report within ${wide("24")} hours.`), "ok");
  assert.equal(reasonOf(`Report within ${arabic("24")} hours.`), "ok");
  assert.equal(reasonOf("The storage room dates from 1979."), "ok");
  // A passage printed with full-width digits supports the same number in ASCII.
  assert.equal(reasonOf("Report within 24 hours.", "", `Report a spill within ${wide("24")} hours.`), "ok");
});

test("[answers-209 guard] ASCII numbers the passage does not hold are still held back", () => {
  assert.equal(reasonOf("Report within 90 days."), "unsupported-number");
  assert.equal(reasonOf("Report within 48 hours."), "unsupported-number");
});
