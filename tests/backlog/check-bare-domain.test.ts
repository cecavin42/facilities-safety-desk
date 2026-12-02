// Written by Claude (big run fix-answers-206, Nov 30, 2026). Finding: answers-206.
// A web address written without "http" or "www" ("northfield-safety-portal.com/report")
// was never picked out as an address, so a point could give one that no cited
// passage holds, and the note on what is missing could give one too. Made-up
// Northfield addresses only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const reasonOf = (passageText: string, body: string, notCovered = "") => {
  const sent: WriterPassage[] = [
    {
      tag: "P1",
      id: "p1",
      title: "Northfield Incident Reporting",
      publisher: "Northfield College (fictional)",
      dated: "1979 edition",
      label: "page 3",
      text: passageText,
      upload: true,
    },
  ];
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Reporting", text: body, cites: ["P1"] }], not_covered: notCovered }),
    "How do I report a near miss?",
    sent,
  );
  return r.ok ? "ok" : r.reason;
};

const portalOnly = "Report every near miss through the intranet portal within one day, or call 555-0142.";

test("[answers-206] a bare web address that no cited passage holds does not pass", () => {
  assert.equal(reasonOf(portalOnly, "Report online at northfield-safety-portal.com/report."), "unsupported-contact");
  assert.equal(reasonOf(portalOnly, "Report online at northfield-safety-portal.com."), "unsupported-contact");
  assert.equal(reasonOf(portalOnly, "Use the form at reports.example.edu/near-miss within one day."), "unsupported-contact");
});

test("[answers-206] the note on what is missing gives no bare web address either", () => {
  assert.equal(
    reasonOf(portalOnly, "Report every near miss through the intranet portal within one day.", "The passages do not say whether northfield-safety-portal.com takes reports."),
    "unsupported-number",
  );
});

test("[answers-206 guard] a bare web address the cited passage holds still passes", () => {
  const withDomain = "Report every near miss at northfield-safety-portal.com/report within one day.";
  assert.equal(reasonOf(withDomain, "Report online at northfield-safety-portal.com/report."), "ok");
  // The passage gives it with https:// or www.; the point leaves that off.
  assert.equal(reasonOf("Report at https://northfield-safety-portal.com/report within one day.", "Report online at northfield-safety-portal.com/report."), "ok");
  assert.equal(reasonOf("Report at www.northfield-safety-portal.com within one day.", "Report online at northfield-safety-portal.com."), "ok");
  // Only the first part of a longer address does not pass.
  assert.equal(reasonOf(withDomain, "Report online at northfield-safety-portal.com/rep."), "unsupported-contact");
});

test("[answers-206 guard] ordinary text, e-mail and full links are checked as before", () => {
  assert.equal(reasonOf(portalOnly, "Use the intranet portal, e.g. the near-miss form, within one day, i.e. by the next shift."), "ok");
  assert.equal(reasonOf(portalOnly, "Attach the photo as photo.jpg or report.pdf within one day."), "ok");
  assert.equal(reasonOf("Write to safety@northfield.example within one day.", "Write to safety@northfield.example."), "ok");
  assert.equal(reasonOf(portalOnly, "Write to safety@northfield.example."), "unsupported-contact");
  assert.equal(reasonOf(portalOnly, "Report at https://northfield-safety-portal.com/report."), "unsupported-contact");
});
