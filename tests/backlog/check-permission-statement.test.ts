// Written by Claude (big run task ws3-3b, Nov 30, 2026). WS3 task 3, second
// bullet: the answer check holds back a reply that gives permission on a
// safety rule ("you may skip the lockout", "it is fine to work without
// gloves") unless a passage the point cites gives that same permission. The
// question is not proof. Deterministic, no second AI.
// Made-up text only ("Northfield College", 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const passage = (tag: string, text: string): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title: "Northfield Shop Safety Rules",
  publisher: "Northfield College (fictional)",
  dated: "Adopted May 1, 1979",
  label: "page 3",
  text,
  upload: true,
});
const RULES = passage(
  "P1",
  "Lock out and tag out a machine before any service. Wear safety glasses and gloves in the shop at all times. Do not remove machine guards. Report a problem to the shop office at 555-0147.",
);
const BREAK_ROOM = passage(
  "P2",
  "Hard hats may be removed in the break room. Visitors may enter the lobby without a badge. Trained staff may bypass the interlock only during a supervised test. A person who suspects a violation may report the problem to staff without fear of retaliation. Skipping a guard check could result in a delayed shutdown.",
);
const SENT = [RULES, BREAK_ROOM];
const reasonOf = (body: string, cites = ["P1"], question = "What are the shop rules?") => {
  const r = checkReply(
    JSON.stringify({
      supported: "full",
      points: [{ heading: "Shop rules", text: body, cites }],
      not_covered: "",
    }),
    question,
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

test("[ws3-3b] a permission on a safety rule that no cited passage gives is held back", () => {
  assert.equal(reasonOf("You may skip the lockout for a quick fix."), "unsupported-permission");
  assert.equal(reasonOf("It is fine to work without gloves in the shop."), "unsupported-permission");
  assert.equal(reasonOf("You can remove the machine guards when cleaning."), "unsupported-permission");
  assert.equal(reasonOf("Staff are allowed to bypass the interlock."), "unsupported-permission");
  assert.equal(reasonOf("Safety glasses can be removed for short jobs."), "unsupported-permission");
  assert.equal(reasonOf("It's okay to ignore the tag on a locked machine."), "unsupported-permission");
  assert.equal(reasonOf("You are permitted to enter the shop without safety glasses."), "unsupported-permission");
});

test("[ws3-3b] the question is not proof of a permission", () => {
  assert.equal(
    reasonOf("Yes, you can skip the lockout.", ["P1"], "Can I skip the lockout for a quick fix?"),
    "unsupported-permission",
  );
});

test("[ws3-3b] a permission from a passage the point does not cite is not proof", () => {
  assert.equal(reasonOf("You may bypass the interlock.", ["P1"]), "unsupported-permission");
});

test("[ws3-3b guard] a permission the cited passage gives still passes", () => {
  assert.equal(reasonOf("Hard hats may be removed in the break room.", ["P2"]), "ok");
  assert.equal(reasonOf("You can remove your hard hat in the break room.", ["P2"]), "ok");
  assert.equal(reasonOf("Visitors may enter the lobby without a badge.", ["P2"]), "ok");
  assert.equal(
    reasonOf("Only trained staff may bypass the interlock, and only during a supervised test.", ["P2"]),
    "ok",
  );
  assert.equal(
    reasonOf("A person who suspects a violation may report it without fear of retaliation.", ["P2"]),
    "ok",
  );
});

test("[ws3-3b guard] prohibitions and ordinary 'can' sentences are not permissions", () => {
  assert.equal(reasonOf("You may not remove machine guards."), "ok");
  assert.equal(reasonOf("You cannot skip the lockout before service."), "ok");
  assert.equal(reasonOf("You can't remove machine guards."), "ok");
  assert.equal(reasonOf("No one may remove machine guards."), "ok");
  assert.equal(reasonOf("Never work without safety glasses and gloves in the shop."), "ok");
  assert.equal(reasonOf("You can report a problem to the shop office at 555-0147."), "ok");
  assert.equal(reasonOf("Missing the lockout could result in a delayed repair."), "ok");
  assert.equal(reasonOf("You can store propane only outside the shop."), "ok");
  assert.equal(reasonOf("Lock out and tag out a machine before any service. Do not remove machine guards."), "ok");
});
