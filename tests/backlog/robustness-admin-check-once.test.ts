// Written by Claude (fix-robustness-508, Nov 30, 2026). Finding robustness-508:
// the administrator re-check (role admin, not banned, FOR SHARE) and the source
// id pattern were written out in several files, so a change to one copy could
// miss the others. Every name and value here is made up (Northfield, 1979).
// The first test fails on run/integration; tests marked [guard] say what must
// not change.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(__dirname, "..", "..", "src");
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}
const ADMIN_SQL = /role='admin' AND COALESCE\(banned,false\)=false FOR SHARE/;
const SOURCE_ID_LITERAL =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

test("the admin re-check and the source id pattern are written in one module only", () => {
  const admin: string[] = [];
  const ids: string[] = [];
  for (const file of files(SRC)) {
    const text = readFileSync(file, "utf8");
    const name = relative(SRC, file).replace(/\\/g, "/");
    if (ADMIN_SQL.test(text)) admin.push(name);
    if (text.includes(SOURCE_ID_LITERAL)) ids.push(name);
  }
  assert.deepEqual(admin, ["lib/admin-check.ts"]);
  assert.deepEqual(ids, ["lib/admin-check.ts"]);
});

type Row = { id: string; role: string; banned: boolean | null };
const people: Row[] = [
  { id: "northfield-admin-1979", role: "admin", banned: false },
  { id: "northfield-banned-admin", role: "admin", banned: true },
  { id: "northfield-staff", role: "user", banned: null },
];
const seen: string[] = [];
const client = {
  async query(sql: string, params: unknown[] = []) {
    seen.push(sql);
    const rows = people
      .filter((p) => p.id === params[0] && p.role === "admin" && !p.banned)
      .map((p) => ({ id: p.id }));
    return { rowCount: rows.length, rows };
  },
};

test("[guard] an administrator who is not banned passes, with a share lock", async () => {
  const { requireAdminInTransaction } = await import("../../src/lib/admin-check");
  await requireAdminInTransaction(client as never, "northfield-admin-1979");
  assert.match(seen.at(-1) ?? "", ADMIN_SQL);
});

test("[guard] a banned administrator, a staff member and an unknown id get 403", async () => {
  const { requireAdminInTransaction } = await import("../../src/lib/admin-check");
  for (const id of ["northfield-banned-admin", "northfield-staff", "555-0142"])
    await assert.rejects(requireAdminInTransaction(client as never, id), {
      message: "Administrator access is required.",
      status: 403,
    });
});

test("[guard] source ids: a UUID passes, anything else is refused", async () => {
  const { isSourceId } = await import("../../src/lib/admin-check");
  assert.equal(isSourceId(randomUUID()), true);
  assert.equal(isSourceId(randomUUID().toUpperCase()), true);
  for (const bad of ["", "northfield-1979", "555-0142", `${randomUUID()}x`, `x${randomUUID()}`])
    assert.equal(isSourceId(bad), false, bad);
});

test("[guard] sourceDetail and transitionSource still answer 404 for a bad id", async () => {
  const { sourceDetail, transitionSource } = await import("../../src/lib/sources");
  await assert.rejects(sourceDetail("northfield-1979", true), { status: 404 });
  await assert.rejects(
    transitionSource("northfield-admin-1979", "northfield-1979", "active"),
    { status: 404 },
  );
});
