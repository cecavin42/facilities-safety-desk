// Written by Claude (big run, task fix-efficiency-404, Nov 30, 2026).
// Finding efficiency-404: src/lib/import-limits.ts says the browser preview and
// the server must agree on import bounds, but the import route used typed-in
// numbers (recordRequest(raw, 5000) and readBody's default 3_500_000) instead
// of MAX_IMPORT_ROWS and MAX_JSON_BYTES. A later change to import-limits.ts
// would move only the preview, and the two sides would drift apart silently.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { MAX_IMPORT_ROWS, MAX_JSON_BYTES } from "../../src/lib/import-limits";
import { recordRequest } from "../../src/lib/record-request";

const routeSource = readFileSync(
  path.join(process.cwd(), "src/app/api/import/route.ts"),
  "utf8",
);
const accessSource = readFileSync(
  path.join(process.cwd(), "src/lib/server-access.ts"),
  "utf8",
);
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";

test("efficiency-404: the import route takes its bounds from import-limits", () => {
  assert.match(
    routeSource,
    /import\s*\{[^}]*\bMAX_IMPORT_ROWS\b[^}]*\}\s*from\s*["']@\/lib\/import-limits["']/,
  );
  assert.match(
    routeSource,
    /import\s*\{[^}]*\bMAX_JSON_BYTES\b[^}]*\}\s*from\s*["']@\/lib\/import-limits["']/,
  );
  assert.match(routeSource, /recordRequest\(\s*raw\s*,\s*MAX_IMPORT_ROWS\s*\)/);
  assert.match(routeSource, /readBody\(\s*request\s*,\s*MAX_JSON_BYTES\s*\)/);
  // No typed-in copy of either number is left in the route.
  assert.doesNotMatch(routeSource, /\b5_?000\b/);
  assert.doesNotMatch(routeSource, /3_?500_?000/);
});

test("guard: the shared bounds themselves are unchanged", () => {
  assert.equal(MAX_IMPORT_ROWS, 5000);
  assert.equal(MAX_JSON_BYTES, 3_500_000);
});

test("guard: readBody's default for the other JSON routes is unchanged", () => {
  assert.match(accessSource, /limit\s*=\s*3_500_000/);
});

test("guard: one row over MAX_IMPORT_ROWS is still refused with the cap named", () => {
  const records = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => ({
    description: "Northfield dock spill, call 555-0142 (1979 pallet)",
  }));
  assert.throws(
    () => recordRequest({ requestId: REQUEST_ID, records }, MAX_IMPORT_ROWS),
    (error: Error) =>
      error.message === `Send between 1 and ${MAX_IMPORT_ROWS} valid reports.`,
  );
});
