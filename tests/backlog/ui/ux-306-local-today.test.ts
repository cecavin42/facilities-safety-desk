// Finding ux-306 (backlog row rec-02): the form's "today" was the UTC date, so
// from 6 pm Central standard time (7 pm daylight time) tomorrow's date passed
// "cannot be in the future", against the hint "Today or a past date within the
// last year." Written by Claude (fix-ux-306, Nov 30, 2026), after the quality
// pass repair cb34343 (tests/app-time.test.ts), cut down to the date rule.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { localDate } from "../../../src/lib/app-time";
import { validateReport } from "../../../src/lib/validation";
import type { ReportInput } from "../../../src/lib/options";

// 7 pm Central on Nov 30 is already Dec 1 by the clock a server keeps (UTC).
const EVENING = new Date("2026-12-01T01:00:00Z");

const report: ReportInput = {
  eventDate: "2026-11-30",
  eventTime: "18:15",
  location: "Loading dock",
  buildingName: "",
  shift: "Evening",
  eventType: "Near miss",
  severity: "None",
  daysAway: "",
  equipment: "Forklift",
  description: "Invented example at Northfield: a pallet slid off the forks while reversing (call 555-0142).",
  immediateAction: "Area cleared.",
  reporterName: "Demo Tester",
  reporterEmail: "demo@example.test",
};

function withClock<T>(now: Date, run: () => T): T {
  mock.timers.enable({ apis: ["Date"], now });
  try {
    return run();
  } finally {
    mock.timers.reset();
  }
}

test("ux-306: the date follows Central time, in winter and in summer", () => {
  assert.equal(localDate(EVENING), "2026-11-30");
  assert.equal(localDate(new Date("2026-07-02T04:30:00Z")), "2026-07-01"); // 11:30 pm daylight time
  assert.equal(localDate(new Date("2026-11-30T18:00:00Z")), "2026-11-30"); // midday: same on both clocks
  assert.equal(localDate(new Date("1979-03-01T05:59:00Z")), "1979-02-28");
});

test("ux-306: in the evening, tomorrow's date is refused and today's is accepted", () => {
  withClock(EVENING, () => {
    assert.equal(validateReport(report).ok, true, "today's date must pass");
    const tomorrow = validateReport({ ...report, eventDate: "2026-12-01" });
    assert.equal(tomorrow.ok, false, "tomorrow's date must not pass at 7 pm Central");
    assert.match(tomorrow.ok ? "" : (tomorrow.errors.eventDate ?? ""), /cannot be in the future/);
  });
});

test("ux-306: the one-year bound counts back from the Central date", () => {
  withClock(EVENING, () => {
    assert.equal(validateReport({ ...report, eventDate: "2025-11-30" }).ok, true, "exactly one year back passes");
    const tooOld = validateReport({ ...report, eventDate: "2025-11-29" });
    assert.equal(tooOld.ok, false);
    assert.match(tooOld.ok ? "" : (tooOld.errors.eventDate ?? ""), /more than 1 year ago/);
  });
});

test("ux-306 guard: an explicit today still wins, and midday behaves as before", () => {
  assert.equal(validateReport({ ...report, eventDate: "2026-12-01" }, "2026-12-01").ok, true);
  assert.equal(validateReport({ ...report, eventDate: "2026-12-02" }, "2026-12-01").ok, false);
  withClock(new Date("2026-11-30T18:00:00Z"), () => {
    assert.equal(validateReport(report).ok, true);
    assert.equal(validateReport({ ...report, eventDate: "2026-12-01" }).ok, false);
  });
});

test("ux-306: the form's date input stops at the local today", () => {
  const form = readFileSync(path.join(__dirname, "..", "..", "..", "src", "components", "IncidentReportForm.tsx"), "utf8");
  const input = form.match(/<input\s+id="f-eventDate"[\s\S]*?\/>/);
  assert.ok(input, "date input found");
  assert.match(input[0], /type="date"/);
  assert.match(input[0], /max=\{localDate\(\)\}/, "the date input has max set to the local today");
});
