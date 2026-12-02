// robustness-105 / rec-02: "today" is the organisation's date, not the UTC date.
// Written by Claude (Nov 30, 2026). Every value is made up (Northfield, 555-01xx).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { localDate } from "../src/lib/app-time";
import { validateReport } from "../src/lib/validation";

// 11:30 pm Central on January 14 (standard time, six hours behind) is January 15 in UTC.
const EVENING = new Date("2026-01-14T23:30:00-06:00");

const report = {
  eventDate: "2026-01-14",
  eventTime: "22:45",
  location: "Loading dock",
  buildingName: "Northfield Annex",
  shift: "Night",
  eventType: "Near miss",
  severity: "None",
  daysAway: "",
  equipment: "Forklift",
  description: "Made-up example: a pallet slid near the Northfield dock door; call 555-0142.",
  immediateAction: "Area cleared.",
  reporterName: "Demo Tester",
  reporterEmail: "demo@example.test",
};

function atEvening<T>(fn: () => T): T {
  mock.timers.enable({ apis: ["Date"], now: EVENING });
  try {
    return fn();
  } finally {
    mock.timers.reset();
  }
}

test("[robustness-105] at 11:30 pm Central, tomorrow's date is refused as in the future", () => {
  const result = atEvening(() => validateReport({ ...report, eventDate: "2026-01-15" }));
  assert.equal(result.ok, false, "a report dated January 15 is accepted on the evening of January 14");
  assert.match(result.ok ? "" : (result.errors.eventDate ?? ""), /cannot be in the future/);
});

test("[robustness-105 guard] at 11:30 pm Central, today's date is accepted", () => {
  const result = atEvening(() => validateReport(report));
  assert.ok(result.ok, JSON.stringify(result.ok ? {} : result.errors));
});

test("[robustness-105] the one-year window counts back from the local date", () => {
  atEvening(() => {
    assert.ok(validateReport({ ...report, eventDate: "2025-01-14" }).ok, "exactly one year back is allowed");
    assert.equal(validateReport({ ...report, eventDate: "2025-01-13" }).ok, false);
  });
});

test("[robustness-105 guard] an explicit today still wins, and the date follows Central time in summer too", () => {
  assert.ok(validateReport({ ...report, eventDate: "2026-01-15" }, "2026-01-15").ok);
  assert.equal(validateReport({ ...report, eventDate: "1979-06-01" }, "2026-01-15").ok, false);
  // 11:30 pm on July 1 (daylight time, five hours behind UTC).
  assert.equal(localDate(new Date("2026-07-02T04:30:00Z")), "2026-07-01");
  assert.equal(localDate(new Date("2026-01-14T18:00:00Z")), "2026-01-14");
  assert.equal(localDate(EVENING, "UTC"), "2026-01-15");
});
