// Finding robustness-405 (backlog row gate-23). Written by Claude, Nov 30, 2026.
// scripts/check-assistant-api.ts scored each out-of-scope case as passed on
// any answered:false, so an empty or broken library passed all five. Every
// text here is made up (Northfield, 1979). The [robustness-405] test fails
// while such a scoring line is in scripts/; the [guard] test must keep passing.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { answerFromTopics } from "../../src/lib/assistant/answer";
import { catalogOf } from "../../src/lib/source-types";

const scripts = path.join(__dirname, "..", "..", "scripts");
const question =
  "What is the Northfield deadline for reporting an injury under Nevada law in 1979?";

test("[robustness-405] no script counts a bare answered:false as a correct out-of-scope refusal", () => {
  // An empty library also answers answered:false, so this scoring cannot
  // tell a refusal from a failure.
  const empty = answerFromTopics(question, undefined, catalogOf([], []));
  assert.equal(empty.answered, false);
  const loose = readdirSync(scripts)
    .filter((name) => /\.(ts|mjs|js)$/.test(name))
    .filter((name) =>
      /unsupported\s*\?\s*!\s*\w+\.answered\b/.test(
        readFileSync(path.join(scripts, name), "utf8"),
      ),
    );
  assert.deepEqual(loose, []);
});

test("[guard] an empty library still refuses with outcome unsupported and says so", () => {
  const empty = answerFromTopics(question, undefined, catalogOf([], []));
  assert.equal(empty.outcome, "unsupported");
  assert.equal(empty.answered, false);
  assert.match(empty.message, /no active sources/i);
  assert.deepEqual(empty.evidence, []);
});
