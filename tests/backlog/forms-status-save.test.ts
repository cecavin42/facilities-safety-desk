// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-status-save.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// frontend-a11y#12: the Status list in an open record saved on every change.
// On Windows, arrowing from Open towards Closed saved "Under review" at the
// first key press (one audit entry per step) and, under ?status=Open, the
// record left the list. Choosing in the list now only picks a value; a
// "Save status" button saves it, as Team access has "Save access".
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const page = readFileSync(
  path.join(__dirname, "..", "..", "src", "app", "(workspace)", "records", "page.tsx"),
  "utf8",
);
const card = page.slice(0, page.indexOf("export default function RecordsPage"));
// Round 2 (Claude, Nov 29, 2026): the Status list is the <select> that lists
// STATUSES. The check used to take the card's first <select>, so a page that
// gains another list before it (rec-05's correction form, 2c40aaf) made the
// first test pass with the Status list still saving on every move.
const selects = [...card.matchAll(/<select[\s\S]*?<\/select>/g)].map((m) => m[0]);
const select = selects.find((s) => /STATUSES/.test(s)) ?? "";

test("[page-10] moving through the Status list saves nothing", () => {
  assert.ok(select.length > 0, "no Status list in the record card");
  assert.ok(!select.includes("changeStatus("), "the Status list's onChange still saves");
});

test("[page-10] a Save status button saves the chosen value", () => {
  const end = card.search(/Save status\s*<\/button>/);
  assert.ok(end > 0, "no Save status button");
  const button = card.slice(card.lastIndexOf("<button", end), end);
  assert.match(button, /onClick=\{[^}]*changeStatus\(r\.id, /, "Save status does not call changeStatus");
  assert.match(button, /disabled=\{[^}]*busy/, "Save status is not disabled while a save runs");
});
