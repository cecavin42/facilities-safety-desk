// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-seed-buildings.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-13. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// records#14: the demo incidents named two buildings of a real university
// campus, whose documents the app no longer uses. New demo data names only
// made-up buildings; databases that already hold the demo rows are not
// changed here. The test lists the made-up names allowed, so the real names
// are not written into the repository again.
import test from "node:test";
import assert from "node:assert/strict";
import { seedRecords } from "../../src/lib/seed";

const MADE_UP = new Set([
  "Main Library",
  "Science Hall",
  "Student Union",
  "Example Hall",
  "Recreation Center",
  "Engineering Annex",
]);

test("[rec-13] the demo incidents name only made-up buildings", () => {
  const records = seedRecords(new Date("2026-11-26T12:00:00Z"));
  const buildings = new Set(records.map((r) => r.buildingName).filter(Boolean));
  assert.ok(buildings.size > 0, "the demo data has no building at all");
  for (const name of buildings)
    assert.ok(MADE_UP.has(name), `demo data names a building not on the made-up list: ${name}`);
});

test("[rec-13 guard] only the names change: the same rows still name a building", () => {
  const records = seedRecords(new Date("2026-11-26T12:00:00Z"));
  assert.equal(records.length, 150);
  assert.equal(records.filter((r) => r.buildingName).length, 7);
});
