// Written by Claude (big run, Nov 30, 2026). Finding answers-205.
// A point's phone number must stand whole in a cited passage. Before this
// fix, "555 0199" passed against a passage with 615-555-0100 and room 0199:
// each group of digits was found somewhere, and spaced digits were checked one
// group at a time. Made-up text only ("Northfield College", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Safety Office Guide",
    publisher: "Northfield College (fictional)",
    dated: "1979 edition",
    label: "page 4",
    text: "Call the safety office at 615-555-0100. Room 0199 holds the first aid kit. After hours, call 555.0142. The building opened in 1979 and has 120 rooms.",
    upload: true,
  },
];
const reasonOf = (point: string) => {
  const r = checkReply(
    JSON.stringify({
      supported: "full",
      points: [{ heading: "Safety office", text: point, cites: ["P1"] }],
      not_covered: "",
    }),
    "How do I reach the Northfield safety office?",
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[answers-205] a phone number pieced together from other numbers is refused", () => {
  assert.equal(reasonOf("Call 555 0199 for the safety office."), "unsupported-number");
  assert.equal(reasonOf("Call 555.0199 for the safety office."), "unsupported-number");
  assert.equal(reasonOf("Call 615 555 0199 for the safety office."), "unsupported-number");
  assert.equal(reasonOf("Call 615 555 0142 for the safety office."), "unsupported-number");
});

test("[answers-205 guard] a phone number from the passage passes in any grouping", () => {
  assert.equal(reasonOf("Call the safety office at 615-555-0100."), "ok");
  assert.equal(reasonOf("Call the safety office at 615 555 0100."), "ok");
  assert.equal(reasonOf("Call the safety office at (615) 555-0100."), "ok");
  assert.equal(reasonOf("Call the safety office at 615.555.0100."), "ok");
  assert.equal(reasonOf("After hours, call 555.0142."), "ok");
});

test("[answers-205 guard] other numbers still pass part by part", () => {
  assert.equal(reasonOf("Room 0199 holds the first aid kit."), "ok");
  assert.equal(reasonOf("The building opened in 1979 and has 120 rooms."), "ok");
  assert.equal(reasonOf("The first aid kit is in room 0199, building from 1979."), "ok");
  assert.equal(reasonOf("Call 555-0199 for the safety office."), "unsupported-number");
});
