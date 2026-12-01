// safety-504 / auth-03: the activity log (who changed access, who issued a
// recovery link, which reports changed) must be reachable past the newest 100
// entries. Written by Claude (fix-safety-504, Nov 30, 2026) for run/integration,
// adapted from forrest/quality-pass 8b68f84 (paging part only; the "what
// changed" line is auth-05 and is not part of this fix). Invented fixtures:
// organisation Northfield, year 1979. No server, no database: the query is
// answered by a stand-in that reads it the way PostgreSQL would.
import { test } from "node:test";
import assert from "node:assert/strict";
import { auditPage } from "../../src/app/api/admin/audit/list";
import { AUDIT_PAGE_SIZE } from "../../src/lib/access";
import { HttpError } from "../../src/lib/server-access";

type Entry = { id: string; action: string; targetId: string; occurredAt: string };

// One account access change at Northfield in 1979, then `reports` newer report
// entries on top of it.
function northfieldLog(reports: number) {
  const entries: Entry[] = [
    { id: "1", action: "account.access_changed", targetId: "Northfield Dispatcher", occurredAt: "1979-03-01T09:00:00Z" },
  ];
  for (let i = 0; i < reports; i++)
    entries.push({ id: String(i + 2), action: "report.created", targetId: `Northfield report ${i + 1}`, occurredAt: "1979-03-02T09:00:00Z" });
  const seen: { text: string; values: unknown[] }[] = [];
  async function query(text: string, values: unknown[] = []) {
    seen.push({ text, values });
    const limit = Number(/LIMIT (\d+)/.exec(text)?.[1]);
    const before = /a\.id < \$1/.test(text) && values[0] != null ? Number(values[0]) : Infinity;
    return {
      rows: entries
        .filter((e) => Number(e.id) < before)
        .sort((x, y) => Number(y.id) - Number(x.id))
        .slice(0, limit),
    };
  }
  return { query, seen };
}

test("[safety-504] an access change pushed out by 100 newer reports is reached on the next page", async () => {
  const log = northfieldLog(100);
  const first = await auditPage(log.query, null);
  assert.equal(first.length, AUDIT_PAGE_SIZE);
  assert.ok(!first.some((e) => e.action === "account.access_changed"), "fixture: the first page holds only the newest 100");
  const second = await auditPage(log.query, String(first.at(-1)!.id));
  assert.deepEqual(
    second.map((e) => e.action),
    ["account.access_changed"],
    "the page after the newest 100 must hold the older access change, and only it",
  );
  assert.deepEqual(log.seen.at(-1)!.values, ["2"]);
});

test("[safety-504 guard] without a page start the answer is the newest 100, newest first, as before", async () => {
  const log = northfieldLog(150);
  const first = await auditPage(log.query, null);
  assert.equal(AUDIT_PAGE_SIZE, 100);
  assert.equal(first.length, 100);
  assert.equal(first[0].id, "151");
  assert.equal(first.at(-1)!.id, "52");
  const text = log.seen.at(-1)!.text;
  assert.match(text, /ORDER BY a\.id DESC LIMIT 100$/, "one fixed page size, newest first");
  assert.match(text, /\$1/, "the page start is a bound value, never pasted into the text");
});

test("[safety-504 guard] a page start that is not an entry number is refused with 400", async () => {
  const log = northfieldLog(3);
  for (const bad of ["", "abc", "-1", "0", "1.5", "1;DROP", "1979 OR 1=1", "9".repeat(20)])
    await assert.rejects(auditPage(log.query, bad), (error: unknown) => {
      assert.ok(error instanceof HttpError);
      assert.equal(error.status, 400);
      return true;
    });
  assert.equal(log.seen.length, 0, "a refused page start never reaches the database");
});
