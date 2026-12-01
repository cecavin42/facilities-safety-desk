// Written by Claude (fix-ux-202, Nov 30, 2026). Finding ux-202: when a question
// fails, keyboard focus is left on the page body (the button that started the
// request is disabled or unmounted), and the error is announced twice
// (role="alert" on the turn plus the polite status line).
// No DOM library is installed, so the focus checks are source checks (they
// read the component code, no browser); the guards render the page.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const file = readFileSync(path.join(__dirname, "..", "..", "..", "src", "components", "SafetyAssistant.tsx"), "utf8");

// The text of the catch branch inside send(), up to the finally.
function catchBranch() {
  const start = file.indexOf("} catch (error) {");
  const end = file.indexOf("} finally {", start);
  assert.ok(start > 0 && end > start, "send() has a catch branch followed by finally");
  return file.slice(start, end);
}

test("[ux-202] a failed question moves focus to the results heading (source check)", () => {
  assert.match(catchBranch(), /requestAnimationFrame\(\(\) => resultHeading\.current\?\.focus\(\)\)/);
});

test("[ux-202] the error turn no longer carries its own role=alert, so the error is said once (source check)", () => {
  assert.doesNotMatch(file, /turn\.error \? <div[^>]*role="alert"/);
});

test("[ux-202] the one status line still says the question was not completed and gives the error text (source check)", () => {
  const branch = catchBranch();
  assert.match(branch, /setStatus\(`The question was not completed\. \$\{message\}/);
  assert.match(branch, /kept for retry/);
});

test("[ux-202 guard] a stale or canceled request still changes nothing, focus included (source check)", () => {
  const branch = catchBranch();
  const guard = branch.indexOf("if (id !== sequence.current || controller.signal.aborted) return;");
  assert.ok(guard > 0, "the stale/cancel guard is still there");
  const focus = branch.indexOf("requestAnimationFrame");
  assert.ok(focus < 0 || guard < focus, "the guard runs before focus moves");
});

test("[ux-202 guard] the success path still focuses the results heading (source check)", () => {
  const success = file.slice(file.indexOf("setTurns(t => [{ id, question: text, result: data }"), file.indexOf("} catch (error) {"));
  assert.match(success, /requestAnimationFrame\(\(\) => resultHeading\.current\?\.focus\(\)\)/);
});

test("[ux-202 guard] the page still renders the polite status line and the example questions", () => {
  const page = renderToStaticMarkup(createElement(SafetyAssistant, { sources: [{ id: "northfield-1979", title: "Northfield forklift guide 1979", dated: "1979", url: "https://example.invalid/northfield" }] }));
  assert.match(page, /role="status" aria-live="polite"/);
  assert.match(page, /aria-label="Example questions"/);
  assert.match(page, /Northfield forklift guide 1979/);
});
