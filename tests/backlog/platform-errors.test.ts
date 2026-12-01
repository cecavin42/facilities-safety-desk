// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-platform-errors.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: gate-20. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// What a person is told, and what the server log gets, when a request fails
// for a reason the app did not expect. Before November 26, 2026 every such
// fault (a code error, a database rule, a missing setting) answered 503 "The
// service is unavailable... Please retry", though only a busy or unreachable
// database is helped by a retry, and the log line could carry a connection
// string from the error text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { failure, HttpError } from "../../src/lib/server-access";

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

const withCode = (message: string, code: string) =>
  Object.assign(new Error(message), { code });

test("[gate-20] a code fault says something went wrong and was recorded, not 'retry'", async () => {
  const { status, text, lines } = await answer(
    new TypeError("Cannot read properties of undefined (reading 'id')"),
  );
  assert.equal(status, 500);
  assert.match(text, /went wrong/i);
  assert.match(text, /recorded/i);
  assert.doesNotMatch(text, /retry|try again/i);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /TypeError/);
});

test("[gate-20] a database rule that refuses the data is not answered with 'retry'", async () => {
  for (const code of ["23514", "22P02", "23503"]) {
    const { status, text, lines } = await answer(
      withCode("new row violates check constraint", code),
    );
    assert.equal(status, 500, code);
    assert.doesNotMatch(text, /retry|try again/i, code);
    assert.equal(lines.length, 1, code);
    assert.match(lines[0], new RegExp(code), code);
  }
});

test("[gate-20] a missing setting is a fault to record, not a reason to retry", async () => {
  const { status, text } = await answer(
    new Error("DATABASE_URL is not configured"),
  );
  assert.equal(status, 500);
  assert.doesNotMatch(text, /retry|try again/i);
});

test("[gate-20] a busy or unreachable database still answers 503 and asks for a retry", async () => {
  for (const error of [
    withCode("connect ECONNREFUSED 127.0.0.1:5432", "ECONNREFUSED"),
    new Error("timeout exceeded when trying to connect"),
    new Error("Connection terminated unexpectedly"),
    withCode("the database system is starting up", "57P03"),
    withCode("too many connections for role", "53300"),
    withCode("canceling statement due to statement timeout", "57014"),
    withCode("could not serialize access", "40001"),
    withCode("deadlock detected", "40P01"),
    withCode("server closed the connection", "08006"),
  ]) {
    const { status, text, lines } = await answer(error);
    assert.equal(status, 503, error.message);
    assert.match(text, /retry/i, error.message);
    assert.equal(lines.length, 1, error.message);
  }
});

test("[gate-20] the log line never carries a connection string", async () => {
  const { lines } = await answer(
    withCode(
      "connect failed for postgres://app:s3cret@db.example.test/desk",
      "23514",
    ),
  );
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /postgres(ql)?:\/\//i);
  assert.doesNotMatch(lines[0], /s3cret/);
});

test("[gate-20 guard] an expected refusal keeps its own status and words and is not logged", async () => {
  const { status, text, lines } = await answer(
    new HttpError("Sign in to continue.", 401),
  );
  assert.equal(status, 401);
  assert.equal(text, "Sign in to continue.");
  assert.equal(lines.length, 0);
});
