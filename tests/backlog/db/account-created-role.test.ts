// Written by Claude (night of Nov 30, 2026). Finding wiring-406, backlog row
// auth-05: the "account created" audit line did not say which role the new
// account was given, so the trail could not answer who was made a manager.
// Runs the app's own route against the throw-away database of _db.ts, with
// made-up Northfield accounts and a stood-in sign-in session.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { account, startDatabase, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { POST as createAccount } from "../../../src/app/api/admin/users/route";

let pool: Pool;
let session: unknown = null;
before(async () => {
  pool = await startDatabase();
  (auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> }).getSession =
    async () => session;
}, { timeout: 120_000 });
after(stopDatabase);

const create = (email: string, role: string) =>
  createAccount(
    new Request("http://127.0.0.1:3996/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify({ name: "Northfield Grounds", email, password: "a-long-test-password-1", role }),
    }),
  );
const createdLine = async (email: string) => {
  const { rows } = await pool.query(
    `SELECT a.actor_id, a.details FROM audit_log a JOIN "user" u ON u.id=a.target_id WHERE a.action='account.created' AND u.email=$1`,
    [email],
  );
  return rows;
};

for (const role of ["admin", "user"]) {
  test(`[wiring-406] the account.created line records the role given (${role})`, async () => {
    session = await account(pool, `manager-406-${role}`, "admin", 1);
    const email = `grounds.406.${role}@northfield.example`;
    const r = await create(email, role);
    assert.equal(r.status, 201, await r.text());
    const rows = await createdLine(email);
    assert.equal(rows.length, 1, "one audit line per new account");
    assert.equal(rows[0].actor_id, `manager-406-${role}`);
    assert.deepEqual(rows[0].details, { role });
  });
}

test("[wiring-406 guard] an employee still cannot create an account, and no line is written", async () => {
  session = await account(pool, "employee-406", "user", 1);
  const email = "grounds.406.refused@northfield.example";
  const r = await create(email, "admin");
  assert.equal(r.status, 403);
  assert.equal((await createdLine(email)).length, 0);
});
