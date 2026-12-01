// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-platform-thrown-values.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: gate-20. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// What failure() (src/lib/server-access.ts) writes to the server log, and
// tells the person, for faults that are not ordinary Error objects or that
// come from a wrong database address. Made-up values only.
// Run: node --conditions=react-server --import tsx --test <this file>
import { test } from "node:test";
import assert from "node:assert/strict";
import { failure } from "../../src/lib/server-access";

async function answer(error: unknown) {
  const lines: string[] = [];
  const original = console.error;
  console.error = (...parts: unknown[]) => {
    lines.push(parts.map(String).join(" "));
  };
  try {
    const response = failure(error);
    const body = (await response.json()) as { error: string };
    return { status: response.status, text: body.error, lines };
  } finally {
    console.error = original;
  }
}

test("[gate-20] a thrown plain object is logged in full, not as [object Object]", async () => {
  const { lines } = await answer({
    reason: "made-up-fault",
    where: "postgres://app:s3cret@db.example.test/desk",
  });
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /\[object Object\]/);
  assert.match(lines[0], /made-up-fault/);
  assert.doesNotMatch(lines[0], /s3cret/);
});

test("[gate-20] a database host name that does not exist is not answered with 'retry'", async () => {
  const { status, text, lines } = await answer(
    Object.assign(new Error("getaddrinfo ENOTFOUND db.example.test"), {
      code: "ENOTFOUND",
    }),
  );
  assert.equal(status, 500);
  assert.doesNotMatch(text, /retry|try again/i);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /ENOTFOUND/);
});
