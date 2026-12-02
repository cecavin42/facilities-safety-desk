// Written by Claude (big run, task fix-ux-302, Nov 30, 2026). Finding: ux-302.
// While a report saves, the Save button and every section are disabled, so the
// focused Save button loses focus. On success focus moves to the "saved"
// heading; on a failed save nothing took focus, so the next Tab started again
// at the top of the long form. After a failure, focus now moves to the
// "Report not saved" message (tabIndex -1).
// No DOM library is installed in this project (no installs allowed), so this
// reads the component source, like the other backlog form tests. The browser
// behaviour itself is untested.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const form = readFileSync(
  path.join(__dirname, "..", "..", "src", "components", "IncidentReportForm.tsx"),
  "utf8",
);

const alertStart = form.lastIndexOf("<div", form.indexOf("<strong>Report not saved.</strong>"));
const alertTag = form.slice(alertStart, form.indexOf(">", alertStart) + 1);

test("[ux-302] the 'Report not saved' message can take focus", () => {
  assert.ok(alertStart > 0, "the save error block is missing");
  assert.match(alertTag, /tabIndex=\{-1\}/, "the save error block has no tabIndex={-1}");
  assert.match(alertTag, /ref=\{saveErrorBox\}/, "the save error block has no ref");
});

test("[ux-302] a failed save moves focus to the 'Report not saved' message", () => {
  assert.match(
    form,
    /useEffect\(\(\) => \{\s*if \(saveError\) saveErrorBox\.current\?\.focus\(\);\s*\}, \[saveError\]\);/,
    "no effect moves focus to the save error when it appears",
  );
});

// Guards: what must not change.
// (Where the message sits on the page is backlog row page-08, not this fix.)
test("[ux-302 guard] the message is still announced as an alert, once", () => {
  assert.match(alertTag, /role="alert"/);
  assert.equal(form.indexOf("<strong>Report not saved.</strong>", alertStart + alertTag.length + 40), -1);
});

test("[ux-302 guard] a second save is still blocked while one is running", () => {
  assert.match(form, /if \(!ready \|\| submitting\.current\) return;/);
  assert.match(form, /disabled=\{!ready \|\| saving\}/);
});

test("[ux-302 guard] a successful save still focuses the saved heading", () => {
  assert.match(form, /if \(saved\) successHeading\.current\?\.focus\(\);/);
});
