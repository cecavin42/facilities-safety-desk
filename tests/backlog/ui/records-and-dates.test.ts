// Backlog tests for incident reports: dates and times a spreadsheet writes,
// "today" in the evening, and the Safety insights list. Written by Claude
// (task 06, Nov 28, 2026) from test cases of forrest/quality-pass (csv.test.ts,
// app-quality.test.ts at 6b4ec1f), rewritten for the live code (0f07525).
// Every value is made up. Each test fails on the live code for the reason in
// its name; [guard] tests pass there and must keep passing.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { toCsv } from "../../../src/lib/csv";
import { checkIncidentCsv } from "../../../src/lib/incident-import";
import { FORM_FIELDS } from "../../../src/lib/options";
import { validateReport } from "../../../src/lib/validation";
import { assistantWindow } from "../../../src/lib/analytics";

const recent = new Date(Date.now() - 20 * 86_400_000);
const recentIso = recent.toISOString().slice(0, 10);
const values = [
  recentIso, "09:00", "Loading dock", "", "Day", "Near miss", "None", "", "Forklift",
  "Synthetic example: a blocked aisle was cleared.", "Area cleared.", "Demo Tester", "demo@example.test",
];
function withDateAndTime(date: string, time: string) {
  const row = [...values];
  row[0] = date;
  row[1] = time;
  return checkIncidentCsv("sheet.csv", toCsv([...FORM_FIELDS], [row]));
}
const report = (eventDate: string) =>
  Object.fromEntries(FORM_FIELDS.map((f, i) => [f, i === 0 ? eventDate : values[i]])) as Record<string, string>;

test("[rec-01] a file saved by a spreadsheet program imports: month/day/year dates become YYYY-MM-DD", () => {
  const [month, day, year] = [recent.getUTCMonth() + 1, recent.getUTCDate(), recent.getUTCFullYear()];
  for (const date of [`${month}/${day}/${year}`, `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`, `${month}/${day}/${String(year).slice(2)}`]) {
    const checked = withDateAndTime(date, "09:00");
    assert.deepEqual(checked.bad.map((b) => b.reasons.join(" ")), [], `${date} should be accepted`);
    assert.equal(checked.good[0]?.eventDate, recentIso);
  }
});

test("[rec-01] a file saved by a spreadsheet program imports: clock times become 24-hour HH:MM", () => {
  for (const [typed, stored] of [["8:30", "08:30"], ["14:30:00", "14:30"], ["8:30:00 AM", "08:30"], ["2:30 PM", "14:30"], ["12:05 AM", "00:05"]]) {
    const checked = withDateAndTime(recentIso, typed);
    assert.deepEqual(checked.bad.map((b) => b.reasons.join(" ")), [], `"${typed}" should be accepted`);
    assert.equal(checked.good[0]?.eventTime, stored);
  }
});

test("[rec-01 guard] dates and times that cannot be read, and future dates, are still refused", () => {
  for (const date of ["25/11/2026", "2/30/2026", "13/13/2026", "yesterday", "2026.11.05", "11/5"])
    assert.equal(withDateAndTime(date, "09:00").good.length, 0, date);
  for (const time of ["25:00", "8:75", "13:00 PM", "noon"])
    assert.equal(withDateAndTime(recentIso, time).good.length, 0, time);
  const future = new Date(Date.now() + 3 * 86_400_000);
  assert.equal(withDateAndTime(`${future.getUTCMonth() + 1}/${future.getUTCDate()}/${future.getUTCFullYear()}`, "09:00").good.length, 0);
});

test("[rec-02] at 7:30 pm Central, tomorrow's date is refused as a date in the future", () => {
  // Nov 28, 2026, 7:30 pm in Nashville is 01:30 on Nov 29 in UTC.
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-29T01:30:00Z") });
  try {
    const result = validateReport(report("2026-11-29") as never) as { ok?: boolean; errors?: Record<string, string> };
    const refused = result.ok === false || Boolean(result.errors?.eventDate);
    assert.ok(refused, "a report dated tomorrow (Nov 29) is accepted on the evening of Nov 28");
  } finally {
    mock.timers.reset();
  }
});

test("[rec-02 guard] at 7:30 pm Central, today's date is accepted", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-29T01:30:00Z") });
  try {
    const result = validateReport(report("2026-11-28") as never) as { ok?: boolean; errors?: Record<string, string> };
    assert.ok(!result.errors?.eventDate, JSON.stringify(result.errors));
  } finally {
    mock.timers.reset();
  }
});

test("[rec-17] Safety insights: the same question in other capitals is one row, the newest leads, and none is hidden", () => {
  const now = new Date("2026-11-03T12:00:00Z");
  const unanswered = (question: string, askedAt: string) => ({ question, answered: false, askedAt });
  const result = assistantWindow(
    [
      unanswered("How much do I get paid?", "2026-10-20T10:00:00Z"),
      unanswered("how much do I  get paid", "2026-10-21T10:00:00Z"),
      unanswered("Older question one", "2026-10-22T10:00:00Z"),
      unanswered("Older question two", "2026-10-23T10:00:00Z"),
      unanswered("Older question three", "2026-10-24T10:00:00Z"),
      unanswered("Older question four", "2026-10-25T10:00:00Z"),
      unanswered("Older question five", "2026-10-26T10:00:00Z"),
      { question: "Answered in full", answered: true, askedAt: "2026-11-01T10:00:00Z" },
      unanswered("Asked a minute ago?", "2026-11-03T11:59:00Z"),
    ] as never,
    now,
  ) as unknown as { declined: [string, number][]; declinedAll?: [string, number][] };
  assert.deepEqual(result.declined[0], ["how much do I get paid", 2]);
  assert.equal(result.declined[1]?.[0], "Asked a minute ago?");
  assert.equal(result.declinedAll?.length, 7, "older unanswered questions are cut off, not listed for the page and the export");
});
