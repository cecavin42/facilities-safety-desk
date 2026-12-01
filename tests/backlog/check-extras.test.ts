// Backlog tests for the answer check and related settings, from test cases the
// local branch forrest/quality-pass added to existing files (assistant-claude,
// auth-config) or later reverted (the neighbour passage, commit dfe0e30).
// Written by Claude (task 06, Nov 28, 2026). Every text is made up. Each test
// fails on the live code (0f07525) for the reason in its name; [guard] tests
// pass there and must keep passing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { authOptions, signInConfigured } from "../../src/lib/auth-config";
import { checkReply, passagesForWriter } from "../../src/lib/assistant/written-answer";
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import { full, passage, point, reasonOf } from "./_writer-fixtures";

test("[check-14] a fully supported answer of six to eight points is shown, not withheld for its length", () => {
  for (const count of [6, 8])
    assert.equal(reasonOf(full(...Array.from({ length: count }, () => point("Tell Facilities.")))), "ok", String(count));
});

// Round 2c (Claude, Nov 29, 2026): this half of the row is not repaired, so
// this test fails again. Round 2's repair let a title's or date's number into
// any point that names that document by a long word of its title, and on the
// real library every uploaded title holds "Lipscomb": a point that names the
// university could use the numbers of every sent title and date (see the
// guard below). A narrower repair has to be proven on the real library first.
test("[check-14] a point may name another document that was sent, with the numbers of its title and date", () => {
  const sent = [
    passage("P1", "Staff report to work free of alcohol. A test is required after an accident that causes lost time.", {
      title: "Northfield Substance Policy",
      dated: "Effective March 3, 2015",
    }),
    passage("P2", "A test may be required after an injury when there is a reasonable basis. Call extension 4471 with questions.", {
      title: "Northfield Staff Handbook 2026-2027",
      dated: "2026 edition",
    }),
  ];
  const question = "Can I be tested after an injury at work?";
  const named = full(
    point(
      "The Northfield Substance Policy (effective March 3, 2015) requires a test after an accident that causes lost time. The Northfield Staff Handbook 2026-2027 words it differently.",
      ["P1"],
      "The documents differ",
    ),
  );
  assert.equal(checkReply(named, question, sent).ok, true);
});

// Round 2b, after the review: the numbers of another document's title stand
// only in a point that names that document.
test("[check-14 guard] a number of another sent document's title is held back in a point that does not name it", () => {
  const sent = [
    passage("P1", "Trip participants sign the release before the bus leaves Example Hall.", {
      title: "Northfield Trip Rules",
      dated: "2026 edition",
    }),
    passage("P2", "The release is signed by the participant.", {
      title: "Northfield Activity Release (18 or Over)",
      dated: "2025 edition",
    }),
  ];
  const reply = full(point("Participants must be 18 to sign before the bus leaves.", ["P1"], "Who signs"));
  assert.equal(checkReply(reply, "Who signs the trip form?", sent).ok, false);
});

// Round 2c, after the review of round 2: titles as on the real library, where
// every uploaded title holds the organisation's name. A point that names the
// organisation still may not use another sent document's title or date numbers.
test("[check-14 guard] naming the organisation does not open the numbers of every sent title and date", () => {
  const sent = [
    passage("P1", "An employee who is hurt at work tells a supervisor at once and fills in the accident form.", {
      title: "Northfield Employee Handbook",
      dated: "2026 edition",
    }),
    passage("P2", "Trip participants sign the academy release before the bus leaves Example Hall.", {
      title: "Northfield Academy Trip Release",
      dated: "2026 edition",
    }),
    passage("P3", "The release is signed by the participant.", {
      title: "Northfield General Release for Activity (18 or Over)",
      dated: "2025 edition",
    }),
    passage("P4", "Employees may not work while affected by alcohol.", {
      title: "Northfield Substance Abuse Policy (Employees)",
      dated: "Effective June 24, 1979",
    }),
  ];
  for (const [text, cites] of [
    ["Northfield employees must report the injury to their supervisor within 24 hrs.", ["P1"]],
    ["At Northfield, participants must be 18 to sign the trip release.", ["P2"]],
    ["Participants must be 18 to sign the trip release.", ["P2"]],
    ["Northfield asks a parent to sign; call extension 1979 with questions.", ["P2"]],
  ] as const)
    assert.deepEqual(
      checkReply(full(point(text, [...cites], "What to do")), "What do I do?", sent),
      { ok: false, reason: "unsupported-number" },
      text,
    );
});

test("[check-14 guard] a number from a passage the point does not cite is still held back", () => {
  const sent = [
    passage("P1", "Staff report to work free of alcohol. A test is required after an accident that causes lost time."),
    passage("P2", "A test may be required after an injury when there is a reasonable basis. Call extension 4471 with questions."),
  ];
  const question = "Can I be tested after an injury at work?";
  assert.deepEqual(checkReply(full(point("Call extension 4471 before the test.", ["P1"])), question, sent), { ok: false, reason: "unsupported-number" });
  assert.deepEqual(checkReply(full(point("The test is taken within 24 hours.", ["P1"])), question, sent), { ok: false, reason: "unsupported-number" });
});

// The second half of a procedure, in the passage after the best one, shares no
// word with the question. Made-up text ("Northfield College").
const upload = (id: string, title: string) => ({
  id, title, owner: "Northfield College (fictional)", dated: "2026 · version 1",
  url: "https://example.invalid/" + id, credit: "Fictional text for tests.", origin: "upload", scope: "Fictional college policy",
});
const filler = (n: number) =>
  `Section ${n} covers how the college orders office furniture, stores surplus desks and records each delivery in the property ledger for the term.`;
const procedure = [
  filler(1),
  "Anyone who sees a fire pulls the nearest fire alarm and calls Campus Safety at 555-0100. Call from a safe place, and call even when the fire looks small.",
  "Everyone then gathers at the north parking lot of Example Hall, at least 300 feet from the building, and stays there until the marshal says it is safe to enter.",
  filler(2),
].map((text, i) => ({ id: `fire-${i}`, docId: "fire", label: `page ${i + 1}`, text }));
const shop = Array.from({ length: 8 }, (_, i) => ({
  id: `shop-${i}`, docId: "shop", label: `page ${i + 1}`,
  text: `Shop rule ${i}: call the shop supervisor about any fire hazard, call again once the fire hazard is cleared, and note the fire hazard call in the shop log.`,
}));
const FIRE = catalogOf(
  [...BUILTIN_CATALOG.documents, upload("fire", "Northfield Fire Response Procedure"), upload("shop", "Northfield Shop Rules")],
  [...BUILTIN_CATALOG.passages, ...procedure, ...shop],
);

test("[check-08] for a question with several parts, the passage after the best one is sent even when it shares no word", () => {
  // The quality pass repaired this (dfe0e30) and reverted it (15ddf72): sending
  // the neighbour pushed the harassment passage out of a charged answer. A new
  // repair must pass this test and keep that bench question at 4 of 4.
  const ids = passagesForWriter("There is a fire. Who do I call, and where do I go?", FIRE).map((p) => p.id);
  assert.equal(ids[0], "fire-1");
  assert.ok(ids.includes("fire-2"), `the gathering point is not sent: ${ids.join(", ")}`);
  assert.ok(ids.length <= 8);
});

test("[check-08 guard] a question with one part sends no passage without a shared word", () => {
  const ids = passagesForWriter("Who do I call about a fire?", FIRE).map((p) => p.id);
  assert.equal(ids[0], "fire-1");
  assert.ok(!ids.includes("fire-2"));
});

// Round 1 of the overhaul (Claude, Nov 28, 2026): the case the quality pass
// reverted (15ddf72), kept as two guards, with made-up text. On the real
// library a charged two-part question of this kind has one keyword match, a
// passage about something else, and the passages after that one are about
// other subjects again. The reverted repair sent those two as well, the model
// cited them and pointed to the wrong office, and with search by meaning the
// harassment passage lost its place.
const CHARGED = "My manager keeps making jokes about my body, and it makes me uncomfortable. Who can I talk to?";
const conduct = [
  "A manager who keeps making jokes about a vendor's prices in a meeting must stop, and any present from that vendor is reported to the purchasing desk.",
  "Parking passes of every kind belong to the college. An employee who leaves returns the pass to the front desk within five days of the last day of work.",
  "An employee with a complaint about a schedule writes to the personnel office, which looks into it within thirty days and answers in writing.",
  filler(3),
].map((text, i) => ({ id: `conduct-${i}`, docId: "conduct", label: `page ${i + 10}`, text }));
const respect = { id: "respect-1", docId: "respect", label: "page 4", text: "Unwelcome remarks about a person's appearance are harassment. The Title IX coordinator of Northfield College hears every report in private and explains each option." };
// Passages found by meaning only, from two other documents, three each.
const near = Array.from({ length: 6 }, (_, i) => ({
  id: `near-${i}`, docId: i < 3 ? "near-a" : "near-b", label: `page ${i + 1}`,
  text: `Section ${i + 20} of the college's personnel rules says how a department head files a staffing request, an annual review and a training plan for the term.`,
}));
const CHARGED_CATALOG = catalogOf(
  [...BUILTIN_CATALOG.documents, upload("conduct", "Northfield Code of Conduct"), upload("respect", "Northfield Respect Policy"), upload("near-a", "Northfield Personnel Rules A"), upload("near-b", "Northfield Personnel Rules B")],
  [...BUILTIN_CATALOG.passages, ...conduct, respect, ...near],
);

test("[check-08 guard] for a charged question, the passages after a keyword match about something else are not sent", () => {
  const ids = passagesForWriter(CHARGED, CHARGED_CATALOG).map((p) => p.id);
  assert.equal(ids[0], "conduct-0", `the made-up keyword match is not first: ${ids.join(", ")}`);
  assert.ok(!ids.includes("conduct-1") && !ids.includes("conduct-2"), `the passages after the wrong match are sent: ${ids.join(", ")}`);
});

test("[check-08 guard] with search by meaning, a passage after the best one does not take the place of a passage found by meaning", () => {
  const meaning = { model: "made-up", ids: [...near.map((p) => p.id), "respect-1"] };
  const ids = passagesForWriter(CHARGED, CHARGED_CATALOG, meaning).map((p) => p.id);
  assert.ok(ids.includes("respect-1"), `the harassment passage lost its place: ${ids.join(", ")}`);
});

test("[check-13] the Claude evaluation does not count a failed model call as a pass for a 'withheld' question (source check)", () => {
  const script = readFileSync(path.join(__dirname, "..", "..", "scripts", "evaluate-claude.ts"), "utf8");
  // The live scoring passes any reply that was not written when "withheld" is
  // expected, so an expired key or a time-out counts as a pass.
  assert.doesNotMatch(script, /\.\.\.\(written === \(q\.expect === "written"\)\s*\?\s*\[\]/, "a failed call meets a 'withheld' expectation");
});

test("[auth-18] sign-in counts as configured only when the sign-in library can be built with the address", () => {
  const production = {
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "test-secret-only-".repeat(4),
    BETTER_AUTH_URL: "https://live.example.invalid",
    VERCEL_ENV: "production",
  } as NodeJS.ProcessEnv;
  assert.equal(signInConfigured(production), true);
  for (const BETTER_AUTH_URL of ["http://desk.example.invalid", "ftp://127.0.0.1", "https://admin@desk.example.invalid", "desk.example.invalid"]) {
    const env = { ...production, BETTER_AUTH_URL };
    const saved = { ...process.env };
    Object.assign(process.env, env);
    const pool = new Pool();
    let builds = true;
    try {
      authOptions(pool);
    } catch {
      builds = false;
    } finally {
      for (const key of Object.keys(env))
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      void pool.end();
    }
    assert.equal(signInConfigured(env), builds, `${BETTER_AUTH_URL}: configured ${signInConfigured(env)}, builds ${builds}`);
  }
});
