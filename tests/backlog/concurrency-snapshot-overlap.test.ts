// Backlog test for robustness-404: test:concurrency reported
// consistentSnapshotDuringWrites true without showing the snapshot overlapped
// any write. Written by Claude (big run, Nov 30, 2026). Every id is made up
// (Northfield, 1979). Tests marked [guard] describe what must not change.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { snapshotOverlap } from "../../scripts/concurrency-snapshot";

const NEW_IDS = Array.from({ length: 10 }, (_, i) => `northfield-1979-${i}`);
const OLD_IDS = ["northfield-1979-old-a", "northfield-1979-old-b"];

test("robustness-404: a snapshot that saw none of the new records is not an overlap", () => {
  const r = snapshotOverlap(OLD_IDS, NEW_IDS);
  assert.deepEqual(r, { seen: 0, total: 10, overlapped: false });
});

test("robustness-404: a snapshot that saw all new records is not an overlap", () => {
  const r = snapshotOverlap([...OLD_IDS, ...NEW_IDS], NEW_IDS);
  assert.deepEqual(r, { seen: 10, total: 10, overlapped: false });
});

test("robustness-404: a snapshot that saw some new records is an overlap", () => {
  const r = snapshotOverlap([...OLD_IDS, ...NEW_IDS.slice(0, 4)], NEW_IDS);
  assert.deepEqual(r, { seen: 4, total: 10, overlapped: true });
});

test("robustness-404: [guard] no new records means no overlap", () => {
  assert.equal(snapshotOverlap(OLD_IDS, []).overlapped, false);
});

test("robustness-404: the concurrency check no longer hard-codes the snapshot flag", () => {
  const src = readFileSync("scripts/check-concurrency.ts", "utf8");
  assert.doesNotMatch(src, /consistentSnapshotDuringWrites:\s*true/);
  assert.match(src, /snapshotOverlap\(/);
});

test("robustness-404: [guard] the concurrency check still asserts snapshot consistency", () => {
  const src = readFileSync("scripts/check-concurrency.ts", "utf8");
  assert.match(src, /batch\.record_ids\.every\(\(id\) => ids\.has\(id\)\)/);
  assert.match(src, /users\.has\(r\.created_by\)/);
  assert.match(src, /new Set\(created\.flatMap\(\(r\) => r\.data\.ids\)\)\.size, 10/);
});
