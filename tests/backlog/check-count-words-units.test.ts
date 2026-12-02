// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-count-words-units.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// A count of people or places is checked like any plain number: the number has
// to be in the cited passage, whatever noun the reply puts after it ("4
// doctors" on "expanded to 4"). A unit the document abbreviates ("25 ft.",
// "24 hrs") is the same unit spelled out. Made-up text, and the app's own
// guides with their bundled public evidence.
import test from "node:test";
import assert from "node:assert/strict";
import { TOPICS } from "../../src/lib/assistant/topics";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (text: string, tag = "P1"): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title: "Northfield Injury Notice",
  publisher: "Northfield College (fictional)",
  dated: "2026 edition",
  label: "page 1",
  text,
  upload: true,
});
const reasonOf = (body: string, text: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "The panel", text: body, cites: ["P1"] }], not_covered: "" }),
    "How many doctors must the employer offer?",
    [passage(text)],
  );
  return r.ok ? "ok" : r.reason;
};

const EXPANDED =
  "For a back injury the panel of treating physicians the employer offers has been expanded to 4, and the employee picks one of them for the first visit.";
const THREE = "The employer posts a panel of three physicians near the time clock, and the injured employee chooses one of them for treatment.";

test("[check-04] a count stated with another noun than the passage uses passes when the number is the passage's", () => {
  assert.equal(reasonOf("The panel now has 4 doctors.", EXPANDED), "ok");
  assert.equal(reasonOf("The panel now has four doctors.", EXPANDED), "ok");
  assert.equal(reasonOf("A panel of three doctors is posted.", THREE), "ok");
  assert.equal(reasonOf("A panel of 3 providers is posted.", THREE), "ok");
});

test("[check-04 guard] a count the passage does not hold is still held back, in digits or in words", () => {
  assert.equal(reasonOf("The panel now has 5 doctors.", EXPANDED), "unsupported-number");
  assert.equal(reasonOf("The panel now has five doctors.", EXPANDED), "unsupported-number");
  assert.equal(reasonOf("A panel of five clinics is posted.", THREE), "unsupported-number");
  assert.equal(reasonOf("A panel of 6 physicians is posted.", THREE), "unsupported-number");
});

test("[check-04] a unit the document abbreviates supports the same unit spelled out, and no other", () => {
  const forklift = "When the operator is 25 ft. or more away from the truck, the truck is unattended. Logs are kept for 5 yrs. and checks run every 24 hrs.";
  assert.equal(reasonOf("A truck is unattended when the operator is 25 feet or more away.", forklift), "ok");
  assert.equal(reasonOf("A truck is unattended when the operator is 25 ft away.", forklift), "ok");
  assert.equal(reasonOf("Checks run every 24 hours.", forklift), "ok");
  assert.equal(reasonOf("Logs are kept for five years.", forklift), "ok");
  assert.equal(reasonOf("Report within 25 days.", forklift), "unsupported-number");
  assert.equal(reasonOf("Checks run every 24 days.", forklift), "unsupported-number");
  assert.equal(reasonOf("Logs are kept for 5 months.", forklift), "unsupported-number");
  // The other way round: the document spells it out, the reply abbreviates.
  assert.equal(reasonOf("Keep 25 ft. away.", "Everyone keeps at least 25 feet away from a truck that is being loaded, and the driver checks the area first."), "ok");
});

test("[check-04] every prepared guide passes the answer check against its own evidence", () => {
  const byId = new Map(BUILTIN_CATALOG.passages.map((p) => [p.id, p]));
  const docs = new Map(BUILTIN_CATALOG.documents.map((d) => [d.id, d]));
  for (const topic of TOPICS) {
    const sent = topic.evidence.map((id, i) => {
      const p = byId.get(id)!;
      const d = docs.get(p.docId)!;
      return { tag: `P${i + 1}`, id, title: d.title, publisher: d.owner, dated: d.dated, label: p.label, text: p.text, upload: false };
    });
    const r = checkReply(
      JSON.stringify({ supported: "full", points: [{ heading: topic.title, text: topic.summary, cites: sent.map((p) => p.tag) }], not_covered: "" }),
      topic.title,
      sent,
    );
    assert.equal(r.ok ? "ok" : r.reason, "ok", topic.id);
  }
});
