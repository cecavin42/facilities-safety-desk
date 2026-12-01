// wiring-608: changing the status of a report that does not exist must answer
// 404 "Report not found." (as GET does), not 409 "refresh and retry". Runs the
// app's own PATCH route against the throw-away database of _db.ts, with an
// invented Northfield manager and an invented report. Written by Claude
// (fix-wiring-608, Nov 30, 2026). The [guard] tests pass before and after.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { account, startDatabase, stopDatabase } from "./_db";
import { auth } from "../../../src/lib/auth";
import { GET, PATCH } from "../../../src/app/api/records/[id]/route";

let pool: Pool;
let session: unknown = null;
const api = () => auth().api as unknown as { getSession: (input: unknown) => Promise<unknown> };
before(async () => {
  pool = await startDatabase();
  api().getSession = async () => session;
}, { timeout: 120_000 });
after(stopDatabase);

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (id: string, body: unknown) =>
  PATCH(
    new Request(`http://127.0.0.1:3996/api/records/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify(body),
    }),
    ctx(id),
  );

async function northfieldReport() {
  const { rows: [r] } = await pool.query<{ id: string; updatedAt: string }>(
    `INSERT INTO incident_records (event_date, location, shift, event_type, severity, equipment, description, reporter_name, reporter_email)
     VALUES ('1979-03-14','Loading dock','Day','Near miss','None','Pallet jack','Northfield test: a pallet jack rolled near the dock edge.','Northfield Tester','tester@northfield.example')
     RETURNING id, updated_at::text AS "updatedAt"`,
  );
  return r;
}

test("[wiring-608] PATCH on a report id that does not exist answers 404 'Report not found.', not 409", async () => {
  session = await account(pool, "manager-northfield-608", "admin");
  const r = await patch("R-1979000", { status: "Closed", expectedUpdatedAt: "1979-03-14T00:00:00Z" });
  const body = await r.text();
  assert.equal(r.status, 404, body);
  assert.match(body, /Report not found\./);
  const get = await GET(new Request("http://127.0.0.1:3996/api/records/R-1979000", { headers: { cookie: "fsa.session_token=t" } }), ctx("R-1979000"));
  assert.equal(get.status, 404, "GET and PATCH agree on a missing report");
});

test("[wiring-608 guard] PATCH on an existing report with an old version still answers 409 and changes nothing", async () => {
  session = await account(pool, "manager-northfield-608b", "admin");
  const rec = await northfieldReport();
  const r = await patch(rec.id, { status: "Closed", expectedUpdatedAt: "1979-03-14T00:00:00Z" });
  assert.equal(r.status, 409, await r.text());
  const { rows: [after] } = await pool.query("SELECT status FROM incident_records WHERE id=$1", [rec.id]);
  assert.equal(after.status, "Open");
});

test("[wiring-608 guard] PATCH on an existing report with its current version changes the status", async () => {
  session = await account(pool, "manager-northfield-608c", "admin");
  const rec = await northfieldReport();
  const r = await patch(rec.id, { status: "Under review", expectedUpdatedAt: rec.updatedAt });
  const body = await r.text();
  assert.equal(r.status, 200, body);
  assert.equal(JSON.parse(body).status, "Under review");
});

test("[wiring-608 guard] an Employee is still refused a status change, also on a missing report", async () => {
  session = await account(pool, "employee-northfield-608", "user");
  const r = await patch("R-1979000", { status: "Closed", expectedUpdatedAt: "1979-03-14T00:00:00Z" });
  assert.equal(r.status, 403, await r.text());
});
