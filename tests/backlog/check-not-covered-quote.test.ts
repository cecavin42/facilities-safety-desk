// Written by Claude (fix-answers-208, Nov 30, 2026). Finding answers-208.
// The note on what is missing ("Not covered: ...") is shown as the app's own
// sentence. A quotation in it reads as the app quoting a document, so the note
// may not quote anything, not even a passage a point cites; only words the
// question itself puts in quotes may come back. Made-up text only.
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const LOCKOUT =
  "Lockout procedure. Before servicing a machine, place your own lock and tag on each energy source. Call the Northfield shop office at 555-0123 before restarting. Revised 1979.";
const passage = (tag: string, text: string, title: string): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title,
  publisher: "Northfield College (fictional)",
  dated: "1979 edition",
  label: "page 4",
  text,
  upload: true,
});
const SENT = [passage("P1", LOCKOUT, "Northfield Lockout Procedure")];
const reasonOf = (note: string, question = "Who may skip lockout for a short job?") => {
  const r = checkReply(
    JSON.stringify({
      supported: "partial",
      points: [{ heading: "Lockout", text: "Place your own lock and tag on each energy source.", cites: ["P1"] }],
      not_covered: note,
    }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[answers-208] a made-up quotation in the note is refused", () => {
  assert.equal(
    reasonOf('The manual also says "supervisors may waive lockout for short jobs".'),
    "unsupported-quote",
  );
});

test("[answers-208] a quotation from the cited passage is refused in the note too", () => {
  assert.equal(
    reasonOf('The procedure says "place your own lock and tag on each energy source".'),
    "unsupported-quote",
  );
});

test("[answers-208 guard] a plain note, a short quoted word, and the question's own quote still pass", () => {
  assert.equal(reasonOf("who may skip lockout for a short job"), "ok");
  assert.equal(reasonOf('what counts as a "short job"'), "ok");
  assert.equal(
    reasonOf(
      'whether "supervisor sign-off" replaces the lock',
      'Does "supervisor sign-off" replace the lock?',
    ),
    "ok",
  );
});

test("[answers-208 guard] the existing note checks still refuse a phone number", () => {
  assert.equal(reasonOf("For anything else, call 555-0123."), "unsupported-number");
});
