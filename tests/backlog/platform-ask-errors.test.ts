// Written by Claude (fix-wiring-103, Nov 30, 2026). Finding wiring-103,
// backlog row gate-20. The question route (src/app/api/ask/route.ts) sends
// every throw to failure() in src/lib/server-access.ts. Before this fix an
// unexpected fault there (a code error, a database rule) was logged nowhere
// and was always shown as 503 "Please retry". Made-up values only.
// Run: node --conditions=react-server --import tsx --test <this file>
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

test("[wiring-103] a fault while answering a question is logged once with a short tag", async () => {
  const { status, text, lines } = await answer(
    new Error("boom while ranking Northfield passages (1979)"),
  );
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^\[api\] unexpected error/);
  assert.match(lines[0], /Error: boom while ranking Northfield/);
  assert.notEqual(status, 503);
  assert.doesNotMatch(text, /retry/i);
  assert.doesNotMatch(text, /Northfield|boom/);
});

test("[wiring-103 guard] a refusal from the question route keeps its words, status and is not logged", async () => {
  for (const [message, status] of [
    ["Send JSON data.", 415],
    ["Request is too large.", 413],
    ["Sign in to continue.", 401],
  ] as const) {
    const result = await answer(new HttpError(message, status));
    assert.equal(result.status, status, message);
    assert.equal(result.text, message);
    assert.equal(result.lines.length, 0, message);
  }
});

test("[wiring-103 guard] a database that cannot be reached for a moment still says retry", async () => {
  const { status, text, lines } = await answer(
    Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), {
      code: "ECONNREFUSED",
    }),
  );
  assert.equal(status, 503);
  assert.match(text, /retry/i);
  assert.equal(lines.length, 1);
});
