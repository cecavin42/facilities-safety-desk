// Written by Claude (big run, Nov 30, 2026). Finding cost-203.
// "Recent reports" on the Overview must list the reports filed most recently,
// not the ones with the newest event date: a report filed today about an
// injury three weeks ago must not drop off behind five newer-dated ones.
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { IncidentRecord } from "../../../src/lib/options";
import * as view from "../../../src/lib/record-view";

const src = (...parts: string[]) =>
  readFileSync(path.join(__dirname, "..", "..", "..", "src", ...parts), "utf8");

function record(id: string, eventDate: string, createdAt: string): IncidentRecord {
  return {
    id,
    eventDate,
    createdAt,
    status: "Open",
    eventTime: "09:00",
    location: "Northfield Plant",
    buildingName: "Northfield Building 1979",
    shift: "Day",
    eventType: "Injury",
    severity: "Minor",
    daysAway: 0,
    equipment: "",
    description: "Invented test report",
    immediateAction: "",
    reporterName: "Test Reporter",
    reporterEmail: "reporter@northfield.example",
  } as unknown as IncidentRecord;
}

// As the server sends them: ORDER BY event_date DESC, created_at DESC.
const serverOrder = [
  record("R-0005", "1979-03-30", "1979-03-30"),
  record("R-0004", "1979-03-29", "1979-03-29"),
  record("R-0003", "1979-03-28", "1979-03-28"),
  record("R-0002", "1979-03-27", "1979-03-27"),
  record("R-0001", "1979-03-26", "1979-03-26"),
  // Filed today (Mar 31) about an injury three weeks earlier.
  record("R-0006", "1979-03-10", "1979-03-31"),
];

test("[cost-203] a late-filed injury report shows first in Recent reports", () => {
  const recent = (view as Record<string, unknown>).recentlyFiled as
    | ((r: IncidentRecord[], n?: number) => IncidentRecord[])
    | undefined;
  assert.equal(typeof recent, "function", "record-view has no recentlyFiled helper");
  const ids = recent!(serverOrder, 5).map((r) => r.id);
  assert.deepEqual(ids, ["R-0006", "R-0005", "R-0004", "R-0003", "R-0002"]);
});

test("[cost-203] reports filed the same day keep filing order (newest id first)", () => {
  const recent = (view as Record<string, unknown>).recentlyFiled as
    | ((r: IncidentRecord[], n?: number) => IncidentRecord[])
    | undefined;
  assert.equal(typeof recent, "function");
  const sameDay = [
    record("R-0009", "1979-04-02", "1979-04-02"),
    record("R-0010", "1979-03-15", "1979-04-02"),
    record("R-0008", "1979-04-01", "1979-04-02"),
  ];
  assert.deepEqual(recent!(sameDay).map((r) => r.id), ["R-0010", "R-0009", "R-0008"]);
});

test("[cost-203] the Overview list uses the filing-order helper", () => {
  const dash = src("components", "Dashboard.tsx");
  assert.match(dash, /recentlyFiled\(records, 5\)/);
  assert.doesNotMatch(dash, /records\.slice\(0, 5\)/);
});

// Guards: what must not change.
test("[cost-203 guard] the helper does not reorder the shared records list", () => {
  const recent = (view as Record<string, unknown>).recentlyFiled as
    | ((r: IncidentRecord[], n?: number) => IncidentRecord[])
    | undefined;
  assert.equal(typeof recent, "function");
  const copy = [...serverOrder];
  recent!(copy, 5);
  assert.deepEqual(copy.map((r) => r.id), serverOrder.map((r) => r.id));
  assert.equal(recent!([], 5).length, 0);
});

test("[cost-203 guard] the Records page 'newest' sort still goes by event date", () => {
  const ids = view.sortRecords(serverOrder, "newest").map((r) => r.id);
  assert.deepEqual(ids, ["R-0005", "R-0004", "R-0003", "R-0002", "R-0001", "R-0006"]);
});
