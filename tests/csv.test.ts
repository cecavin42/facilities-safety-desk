import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, toCsv } from "../src/lib/csv";
import { checkIncidentCsv } from "../src/lib/incident-import";
import { FORM_FIELDS } from "../src/lib/options";
import { localDate } from "../src/lib/app-time";
import { validateReport } from "../src/lib/validation";

// Today on the organisation's calendar: in the evening the UTC date is already
// tomorrow, and tomorrow is refused as a date in the future.
const today = localDate();
const values = [
  today,
  "09:00",
  "Loading dock",
  "",
  "Day",
  "Near miss",
  "None",
  "",
  "Forklift",
  'Synthetic example, with a "quoted" detail\nand a second line.',
  "Area cleared.",
  "Demo Tester",
  "demo@example.test",
];

test("quoted commas, newlines, escaped quotes and BOM survive import", () => {
  const csv = "\uFEFF" + toCsv([...FORM_FIELDS], [values]);
  const checked = checkIncidentCsv("quoted.csv", csv);
  assert.equal(checked.error, undefined);
  assert.equal(checked.good.length, 1);
  assert.equal(checked.good[0].description, values[9]);
});

test("malformed quoting is rejected instead of silently changing field values", () => {
  for (const csv of [
    'name,value\n"unfinished,abc',
    'name,value\n"closed"junk,abc',
    'name,value\nabc"def,ghi',
  ]) {
    assert.throws(() => parseCsv(csv), /quote/i);
  }
});

test("duplicate headers and extra cells cannot silently overwrite or discard data", () => {
  const duplicate = checkIncidentCsv(
    "duplicate.csv",
    toCsv([...FORM_FIELDS, "description"], [[...values, "Other description"]]),
  );
  assert.match(duplicate.error!, /Repeated column names/);
  const extra = checkIncidentCsv(
    "extra.csv",
    toCsv([...FORM_FIELDS], [[...values, "unexpected"]]),
  );
  assert.equal(extra.good.length, 0);
  assert.equal(extra.bad[0].row, 2);
  assert.match(extra.bad[0].reasons[0], /columns/);
});

test("blank records do not shift rejected spreadsheet row numbers", () => {
  const bad = [...values];
  bad[12] = "invalid-email";
  const csv =
    toCsv([...FORM_FIELDS], [values]) +
    "\r\n" +
    toCsv([], [bad]).replace(/^\r\n/, "");
  const checked = checkIncidentCsv("rows.csv", csv);
  assert.equal(checked.good.length, 1);
  assert.equal(checked.bad[0].row, 4);
});

// A spreadsheet program rewrites dates and times when it saves a CSV. Excel in
// the United States turns 2026-11-05 into 11/5/2026 and 08:30 into 8:30, so
// the app's own template failed on every row after one save.
function withDateAndTime(date: string, time: string) {
  const row = [...values];
  row[0] = date;
  row[1] = time;
  return checkIncidentCsv("sheet.csv", toCsv([...FORM_FIELDS], [row]));
}
const recent = new Date(Date.now() - 20 * 86400000);
const recentIso = recent.toISOString().slice(0, 10);
const month = recent.getUTCMonth() + 1;
const day = recent.getUTCDate();
const year = recent.getUTCFullYear();

test("a file saved by a spreadsheet program imports: month/day/year dates become YYYY-MM-DD", () => {
  for (const date of [
    `${month}/${day}/${year}`,
    `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`,
    `${month}/${day}/${String(year).slice(2)}`,
  ]) {
    const checked = withDateAndTime(date, "09:00");
    assert.equal(checked.error, undefined);
    assert.deepEqual(checked.bad, [], `${date} should be accepted`);
    assert.equal(checked.good[0].eventDate, recentIso);
  }
});

test("a file saved by a spreadsheet program imports: clock times become 24-hour HH:MM", () => {
  for (const [typed, stored] of [
    ["8:30", "08:30"],
    ["14:30:00", "14:30"],
    ["8:30:00 AM", "08:30"],
    ["2:30 PM", "14:30"],
    ["12:05 AM", "00:05"],
    ["12:30 p.m.", "12:30"],
    ["09:00", "09:00"],
    ["", ""],
  ]) {
    const checked = withDateAndTime(recentIso, typed);
    assert.deepEqual(checked.bad, [], `"${typed}" should be accepted`);
    assert.equal(checked.good[0].eventTime, stored);
  }
});

test("dates and times that cannot be read are still rejected, and the reason names the accepted forms", () => {
  for (const date of ["25/11/2026", "2/30/2026", "13/13/2026", "yesterday", "2026.11.05", "11/5"]) {
    const checked = withDateAndTime(date, "09:00");
    assert.equal(checked.good.length, 0, `${date} should be rejected`);
    assert.match(checked.bad[0].reasons.join(" "), /YYYY-MM-DD or month\/day\/year/);
  }
  for (const time of ["25:00", "8:75", "13:00 PM", "0:30 AM", "noon"]) {
    const checked = withDateAndTime(recentIso, time);
    assert.equal(checked.good.length, 0, `${time} should be rejected`);
    assert.match(checked.bad[0].reasons.join(" "), /Time/);
  }
});

test("robustness-106: an edited Northfield template with 11/28-style dates and 7:05 PM imports", () => {
  const row = [...values];
  row[0] = `${month}/${day}/${year}`;
  row[1] = "7:05 PM";
  row[9] = "Synthetic Northfield example: steam leak by the 1979 boiler, call 555-0142.";
  row[11] = "Northfield Desk";
  row[12] = "desk-0142@northfield.example.test";
  const checked = checkIncidentCsv("northfield.csv", toCsv([...FORM_FIELDS], [row]));
  assert.deepEqual(checked.bad, []);
  assert.equal(checked.good[0].eventDate, recentIso);
  assert.equal(checked.good[0].eventTime, "19:05");
  assert.equal(checked.good[0].description, row[9]);
});

test("robustness-106 guard: the API check itself stays strict (YYYY-MM-DD and HH:MM only)", () => {
  const input: Record<string, string> = {};
  [...FORM_FIELDS].forEach((f, i) => (input[f] = values[i]));
  input.eventDate = `${month}/${day}/${year}`;
  input.eventTime = "7:05 PM";
  const result = validateReport(input);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.errors.eventDate ?? "", /YYYY-MM-DD/);
    assert.match(result.errors.eventTime ?? "", /Time/);
  }
});

test("a month/day/year date in the future is refused like any other future date", () => {
  const future = new Date(Date.now() + 3 * 86400000);
  const checked = withDateAndTime(
    `${future.getUTCMonth() + 1}/${future.getUTCDate()}/${future.getUTCFullYear()}`,
    "09:00",
  );
  assert.equal(checked.good.length, 0);
  assert.match(checked.bad[0].reasons.join(" "), /future/);
});

test("an expanded import larger than the server limit is caught before submission", () => {
  const large = [...values];
  large[9] = "x".repeat(2000);
  const checked = checkIncidentCsv(
    "large.csv",
    toCsv(
      [...FORM_FIELDS],
      Array.from({ length: 1700 }, () => large),
    ),
  );
  assert.match(checked.error!, /too large for one import/);
});

// robustness-107: a 5 MB file padded with blank lines must not cost about 1 GB of memory.
test("robustness-107: blank-line padding within the 5 MB limit stays cheap to parse", () => {
  const csv = FORM_FIELDS.join(",") + "\n".repeat(4_990_000);
  assert.ok(csv.length <= 5_000_000);
  const before = process.memoryUsage().heapUsed;
  const rows = parseCsv(csv);
  const grown = process.memoryUsage().heapUsed - before;
  assert.equal(rows.length, 4_990_000);
  assert.ok(
    grown < 200_000_000,
    `parsing grew the heap by ${Math.round(grown / 1e6)} MB`,
  );
  assert.equal(
    checkIncidentCsv("northfield-1979.csv", csv).error,
    "The file has no data rows.",
  );
});

test("robustness-107 guard: blank lines still parse as empty rows and still count for row numbers", () => {
  assert.deepEqual(parseCsv("a\n\r\n\nb"), [["a"], [""], [""], ["b"]]);
  const csv = FORM_FIELDS.join(",") + "\n\n\nNorthfield,555-0142\n";
  const checked = checkIncidentCsv("northfield.csv", csv);
  assert.equal(checked.good.length, 0);
  assert.equal(checked.bad.length, 1);
  assert.equal(checked.bad[0].row, 4);
});
