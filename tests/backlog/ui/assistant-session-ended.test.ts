// Written by Claude (big run, task fix-ux-203, part 1), after QP 8d00cc9.
// Backlog row page-12, finding ux-203: when the sign-in ended while the
// assistant page was open, /api/ask answered 401 "Sign in to continue." and the
// page showed only that, with a "Retry question" that sent the same request
// again with no session. Invented fixtures only (Northfield).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { askFailure, SESSION_ENDED } from "../../../src/components/SafetyAssistant";

const source = readFileSync(path.join(__dirname, "..", "..", "..", "src", "components", "SafetyAssistant.tsx"), "utf8");

test("[page-12] a 401 says the session has ended and offers sign-in in a new tab", () => {
  const failure = askFailure(401, { error: "Sign in to continue." });
  assert.equal(failure.message, SESSION_ENDED);
  assert.match(failure.message, /session has ended/i);
  assert.match(failure.message, /new tab/i);
  assert.match(failure.message, /Retry question/);
  assert.equal(failure.signIn, true);
});

test("[page-12] a 401 with no readable body still says the session has ended", () => {
  assert.equal(askFailure(401, undefined).signIn, true);
  assert.equal(askFailure(401, null).message, SESSION_ENDED);
});

test("[page-12] guard: other failures keep their own words and offer no sign-in", () => {
  assert.deepEqual(askFailure(429, { error: "Northfield asked too many questions this hour." }), {
    message: "Northfield asked too many questions this hour.",
    signIn: false,
  });
  assert.deepEqual(askFailure(500, {}), { message: "The assistant could not complete this request.", signIn: false });
  assert.deepEqual(askFailure(403, { error: 1979 }), { message: "The assistant could not complete this request.", signIn: false });
});

test("[page-12] the failed turn links to /sign-in in a new tab, and Retry stays", () => {
  assert.match(source, /turn\.signIn &&[^\n]*href="\/sign-in"[^\n]*target="_blank"[^\n]*rel="noopener noreferrer"/);
  assert.match(source, /opens in a new tab/);
  assert.match(source, /Retry question<\/button>/);
});
