// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-forms-tosha-reminder.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-13. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// frontend-a11y#16: choosing Hospitalization inserted the TOSHA 24-hour
// reminder as a plain block, so a screen-reader user who tabbed on never
// heard it. The reminder now fills a status region that stays mounted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const form = readFileSync(
  path.join(__dirname, "..", "..", "src", "components", "IncidentReportForm.tsx"),
  "utf8",
);

// Round 2 (Claude, Nov 29, 2026): the check now reads only the reminder's own
// block, from the end of the field before it (Equipment) to the reminder text.
// It used to search the whole form backwards and land on the draft notice's
// status line, 187 lines earlier, so it failed for another reason and could
// pass with the reminder unchanged.
test("[page-13] the TOSHA reminder is said when Hospitalization is chosen (source check)", () => {
  const at = form.indexOf("reported to TOSHA within 24 hours");
  assert.ok(at > 0, "no TOSHA reminder");
  const blockStart = form.lastIndexOf("</Field>", at);
  assert.ok(blockStart > 0, "the reminder no longer follows a form field");
  const block = form.slice(blockStart, at);
  const region = block.search(/role="status"|aria-live="(?:polite|assertive)"/);
  assert.ok(region >= 0, "the reminder is not inside a status region");
  // The region stays mounted: the element that carries the role is not
  // itself inside "Hospitalization && (", only its content is.
  const opener = block.lastIndexOf("<", region);
  assert.doesNotMatch(block.slice(0, opener).trimEnd(), /&&\s*\($/, "the status region is mounted only for Hospitalization");
  assert.match(block.slice(region), /values\.severity === "Hospitalization"/, "the content does not depend on the severity");
});
