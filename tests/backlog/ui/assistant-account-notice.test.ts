// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-assistant-account-notice.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: priv-04. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// lens-privacy#9: every question is saved with the asker's account (the hourly
// limit counts them), so the assistant page has to say so, and say who sees
// the questions that went unanswered. Run with: npx tsx --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const page = renderToStaticMarkup(createElement(SafetyAssistant, { sources: [] }))
  .replace(/&#x27;|&apos;/g, "'");

test("[priv-04] the assistant page says questions are saved with the person's account", () => {
  assert.match(page, /saved with your account/i);
});

test("[priv-04] the assistant page says Safety managers see unanswered questions, without names", () => {
  assert.match(page, /Safety managers see[^<]*unanswered[^<]*without your name/i);
});

test("[priv-04] the page no longer says only that questions are saved with the statistics", () => {
  assert.doesNotMatch(page, /saved with the demo's existing statistics/);
});
