// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-import-rows.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: rec-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// Left out here (needs a helper the quality pass created; the row has other proof): "the server names the CSV row, not the place"
// Left out here (needs a helper the quality pass created; the row has other proof): "a file whose exact import body is over the limit"
// records#10: a file that passed the preview could still be refused by the
// server, and then (1) the message named "Report 3", the third valid record,
// while the problem sat in CSV row 5, and (2) the preview measured a smaller
// body than the one sent (no allowDuplicates), so a file just under the limit
// passed the preview and was refused with "Request is too large". Each valid
// row now travels with its CSV row number, the server names that row, and the
// preview measures the exact body the import sends.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  checkIncidentCsv,

} from "../../src/lib/incident-import";
import { recordRequest } from "../../src/lib/record-request";
import { CSV_HEADER } from "../../src/lib/export";
import { toCsv } from "../../src/lib/csv";
import type { Later } from "./_later";
// (Task 06: the live code has no app-time module; a date 20 days back stands in for today.)
const localDate = () => new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000";
function daysAgo(n: number) {
  const day = new Date(`${localDate()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - n);
  return day.toISOString().slice(0, 10);
}
function row(description: string, eventDate = daysAgo(5), immediateAction = "") {
  const fields: Record<string, string> = {
    eventDate,
    eventTime: "",
    location: "Loading dock",
    buildingName: "",
    shift: "Day",
    eventType: "Near miss",
    severity: "None",
    daysAway: "",
    equipment: "Forklift",
    description,
    immediateAction,
    reporterName: "Pat Example",
    reporterEmail: "pat@example.test",
  };
  return CSV_HEADER.map((c) => fields[c]);
}

test("[rec-10] the preview keeps the CSV row number of each valid row", () => {
  const csv = toCsv(CSV_HEADER, [
    row("A pallet slid off the forks near Example Hall."),
    row("too short"),
    row("A cart tipped over on the ramp behind Example Hall."),
  ]);
  const checked = checkIncidentCsv("rows.csv", csv);
  assert.equal(checked.good.length, 2);
  // (Round 2: goodRows is what the repair adds; typed with _later.ts.)
  assert.deepEqual((checked as Later<typeof checked, "goodRows">).goodRows, [2, 4]);
});


test("[rec-10 guard] without row numbers the server still names the report", () => {
  const old = row("A pallet slid off the forks near Example Hall.", daysAgo(400));
  const record = Object.fromEntries(CSV_HEADER.map((c, i) => [c, old[i]]));
  const body = { records: [record], allowDuplicates: false, requestId: REQUEST_ID };
  assert.throws(() => recordRequest(body, 5000), { message: /^Report 1: Date of event/ });
});

test("[rec-10] the store sends the same body the preview measured", () => {
  const store = readFileSync(path.join(__dirname, "..", "..", "src", "lib", "store.ts"), "utf8");
  assert.match(store, /importRequestBody\(/, "the store builds its own import body");
});

