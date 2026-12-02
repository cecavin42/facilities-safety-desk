// wiring-206 (big run, Nov 30, 2026), written by Claude. PATCH
// /api/records/[id] checked the report version only with Date.parse, which
// accepts loose text such as "foo 1", "1" or "Tue 1". The text then went to
// the database as $3::timestamptz, PostgreSQL refused the cast, and the
// request answered 503 "Please retry" instead of 400. The database is stood
// in here: every statement is written down, so the test can see that a
// malformed version never reaches the UPDATE. Invented fixtures only
// (Northfield, 1979). [guard] tests pass before and after the repair.
process.env.BETTER_AUTH_SECRET ??= "test-secret-only-".repeat(4);
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";

import { test } from "node:test";
import assert from "node:assert/strict";
import { auth } from "../../src/lib/auth";
import { PATCH } from "../../src/app/api/records/[id]/route";

const manager = {
  id: "manager-northfield",
  name: "Morgan Manager",
  email: "morgan@northfield.example",
  role: "admin",
  banned: false,
  twoFactorEnabled: false,
  mfa_verified: false,
};
const record = {
  id: "record-1979",
  createdAt: "1979-06-14",
  updatedAt: "1979-06-14 09:30:00.123456+00",
  status: "Closed",
};

type Call = { text: string; values: unknown[] };
function standIn() {
  const calls: Call[] = [];
  const query = async (text: string, values: unknown[] = []) => {
    calls.push({ text, values });
    if (/JOIN "session"/.test(text)) return { rows: [manager], rowCount: 1 };
    if (/SELECT role, banned FROM "user"/.test(text))
      return { rows: [{ role: "admin", banned: false }], rowCount: 1 };
    if (/UPDATE incident_records/.test(text))
      return { rows: [{ ...record, status: values[1] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  };
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = {
    query,
    connect: async () => ({ query, release() {} }),
  };
  const api = auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
  api.getSession = async () => ({
    user: { id: manager.id },
    session: { id: "session-northfield", createdAt: new Date() },
  });
  return calls;
}

const patch = (body: unknown) =>
  PATCH(
    new Request(`http://127.0.0.1:3996/api/records/${record.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: record.id }) },
  );
const updated = (calls: Call[]) => calls.some((c) => /UPDATE incident_records/.test(c.text));

for (const version of ["foo 1", "1", "Tue 1", "1979-02-30 09:30:00+00", "1979-06-14 25:00:00+00"]) {
  test(`[wiring-206] a malformed report version (${JSON.stringify(version)}) is refused with 400 before the database`, async () => {
    const calls = standIn();
    const r = await patch({ status: "Closed", expectedUpdatedAt: version });
    const text = await r.text();
    assert.equal(r.status, 400, text);
    assert.doesNotMatch(text, /retry/i);
    assert.equal(updated(calls), false, "the malformed version was sent to the database's timestamp cast");
  });
}

for (const version of [
  record.updatedAt,
  "1979-06-14 09:30:00+00",
  "1979-06-14 03:30:00-06",
  "1979-06-14 15:00:00.5+05:30",
  "1979-06-14T09:30:00.123Z",
]) {
  test(`[wiring-206 guard] the version text the API sends (${JSON.stringify(version)}) still changes the status`, async () => {
    const calls = standIn();
    const r = await patch({ status: "Closed", expectedUpdatedAt: version });
    assert.equal(r.status, 200, await r.text());
    const update = calls.find((c) => /UPDATE incident_records/.test(c.text));
    assert.ok(update, "the status change did not reach the database");
    assert.equal(update.values[2], version, "the version must reach the database unchanged");
  });
}

test("[wiring-206 guard] a missing version or an unknown status is still refused with 400", async () => {
  standIn();
  assert.equal((await patch({ status: "Closed" })).status, 400);
  assert.equal((await patch({ status: "Shredded", expectedUpdatedAt: record.updatedAt })).status, 400);
  assert.equal((await patch({ status: "Closed", expectedUpdatedAt: 297_000_000_000 })).status, 400);
});
