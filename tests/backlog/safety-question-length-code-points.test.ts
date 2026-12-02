// WS3 task 5, part 1 (ws3-5b): /api/ask counts the question's length in
// Unicode code points, not in UTF-16 units. A letter outside the basic plane
// (an emoji, a rare CJK letter, a math letter) is one character to the person
// typing it but two UTF-16 units, so a 300-character question with such letters
// was refused as "more than 500 characters". Written by Claude (Nov 30, 2026).
// The route runs for real; only the sign-in session and the database are stood
// in, and the stand-in database stops the request right after the length check.
// [guard] tests pass before and after the change and must keep passing.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { auth } from "../../src/lib/auth";
import { POST as ask } from "../../src/app/api/ask/route";

process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-the-backlog-tests-0000";
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";
// The sign-in library needs an address to set itself up; nothing connects to
// it, because both the session lookup and the app's database are stood in.
process.env.DATABASE_URL ??= "postgresql://none:none@127.0.0.1:9/none";

const state = globalThis as typeof globalThis & { safetyDeskPool?: unknown };
const api = () =>
  auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
let originalPool: unknown;
let originalGetSession: (input: unknown) => Promise<unknown>;
// Set when the request gets past the length check (the next step reads the
// active sources from the database).
let pastLengthCheck = false;

before(() => {
  originalPool = state.safetyDeskPool;
  originalGetSession = api().getSession;
  api().getSession = async () => ({
    user: { id: "northfield-employee-1979" },
    session: { id: "northfield-session-1979" },
  });
  state.safetyDeskPool = {
    query: async (sql: string) => {
      if (/FROM "user"/.test(sql))
        return {
          rows: [
            {
              id: "northfield-employee-1979",
              name: "Northfield Employee",
              email: "employee@northfield.example",
              role: "user",
              banned: false,
              twoFactorEnabled: false,
              mfa_verified: false,
            },
          ],
        };
      pastLengthCheck = true;
      throw new Error("stand-in database: stop after the length check");
    },
  };
});
after(() => {
  state.safetyDeskPool = originalPool;
  api().getSession = originalGetSession;
});

async function send(question: string) {
  pastLengthCheck = false;
  const response = await ask(
    new Request("http://127.0.0.1:3996/api/ask", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: "fsa.session_token=t",
      },
      body: JSON.stringify({ question }),
    }),
  );
  const text = await response.text();
  return {
    status: response.status,
    lengthRefusal: /1 to 500 characters/.test(text),
    pastLengthCheck,
  };
}

// U+1D400 MATHEMATICAL BOLD CAPITAL A: one code point, two UTF-16 units.
const wide = "\u{1D400}";

test("[ws3-5b] a 300-character question with letters outside the basic plane is not refused as too long", async () => {
  const question = `Northfield ${wide.repeat(289)}`;
  assert.equal([...question].length, 300);
  assert.ok(question.length > 500, "fixture must be over 500 UTF-16 units");
  const r = await send(question);
  assert.equal(r.lengthRefusal, false, `refused as too long (status ${r.status})`);
  assert.equal(r.pastLengthCheck, true);
});

test("[ws3-5b] exactly 500 code points with wide letters passes the length check", async () => {
  const r = await send(wide.repeat(500));
  assert.equal(r.lengthRefusal, false);
  assert.equal(r.pastLengthCheck, true);
});

test("[ws3-5b guard] 501 code points with wide letters is still refused", async () => {
  const r = await send(wide.repeat(501));
  assert.equal(r.status, 400);
  assert.equal(r.lengthRefusal, true);
  assert.equal(r.pastLengthCheck, false);
});

test("[ws3-5b guard] 501 plain letters are refused; 500 plain letters pass", async () => {
  const over = await send("a".repeat(501));
  assert.equal(over.status, 400);
  assert.equal(over.lengthRefusal, true);
  assert.equal(over.pastLengthCheck, false);
  const limit = await send("Call 555-0142 about the Northfield dock. ".padEnd(500, "x"));
  assert.equal(limit.lengthRefusal, false);
  assert.equal(limit.pastLengthCheck, true);
});

test("[ws3-5b guard] an empty or blank question is still refused", async () => {
  for (const question of ["", "   \n\t  "]) {
    const r = await send(question);
    assert.equal(r.status, 400);
    assert.equal(r.lengthRefusal, true);
    assert.equal(r.pastLengthCheck, false);
  }
});

test("[ws3-5b guard] spaces around a question do not count toward its length", async () => {
  const r = await send(`   ${"a".repeat(500)}   `);
  assert.equal(r.lengthRefusal, false);
  assert.equal(r.pastLengthCheck, true);
});
