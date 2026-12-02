// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-pages-error.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: plat-10. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The page shown when a page fails on the server: true advice, a Try again
// that loads the page again, a reference number, and a target for the skip link.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RootError from "../../../src/app/error";
import { laterProps } from "../_later";

const src = (...parts: string[]) => path.join(__dirname, "..", "..", "..", "src", ...parts);
const noop = () => {};
const render = (digest?: string) =>
  renderToStaticMarkup(
    // (Round 2: "retry" is what the repair adds; typed with _later.ts.)
    createElement(RootError, laterProps<Parameters<typeof RootError>[0]>({
      error: Object.assign(new Error("database unreachable"), { digest }),
      reset: noop,
      retry: noop,
    })),
  );

test("[plat-10] the error page gives no advice about a browser backup the app no longer has", () => {
  const html = render();
  assert.doesNotMatch(html, /browser backup|browser records/i);
  assert.match(html, /saved reports are kept on the server/i);
});

// Guards for what must not change (robustness-205, written by Claude Nov 30, 2026):
// the heading, the way back to the overview, and no server error text on screen.
test("[plat-10] guard: the error page keeps its heading and overview link, and hides the server's message", () => {
  const html = renderToStaticMarkup(
    createElement(RootError, laterProps<Parameters<typeof RootError>[0]>({
      error: Object.assign(new Error("Northfield records store down since 1979, call 555-0142"), { digest: "1979" }),
      reset: noop,
      retry: noop,
    })),
  );
  assert.match(html, /This page could not finish loading/);
  assert.match(html, /<a[^>]*href="\/"[^>]*>Go to overview<\/a>/);
  assert.match(html, /Try again/);
  assert.doesNotMatch(html, /Northfield|555-0142/);
});

test("[plat-10] the error page is the main content, so Skip to content has a target", () => {
  assert.match(render(), /<main[^>]*id="main-content"/);
});

test("[plat-10] the error page names the reference the server logged", () => {
  assert.match(render("4021337"), /Reference: 4021337/);
  assert.doesNotMatch(render(), /Reference:/);
});

test("[plat-10] Try again asks the server for the page again (retry), not only redraws it (reset)", () => {
  for (const file of [src("app", "error.tsx"), src("app", "(workspace)", "error.tsx")]) {
    assert.ok(existsSync(file), file);
    const code = readFileSync(file, "utf8");
    assert.match(code, /\bretry\b/, file);
    assert.doesNotMatch(code, /onClick=\{reset\}/, file);
  }
});

// robustness-206 (written by Claude, Nov 30, 2026): follow the real element
// tree, not the source text. The button must call the retry Next passes (it
// refreshes the server part, then resets); reset alone only redraws the same
// failure. Invented fixture: digest "northfield-1979".
type El = { type: unknown; props: { children?: unknown; onClick?: unknown; [k: string]: unknown } };
function expand(node: unknown): El[] {
  if (Array.isArray(node)) return node.flatMap(expand);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const el = node as El;
  if (typeof el.type === "function") return expand((el.type as (p: unknown) => unknown)(el.props));
  return [el, ...expand(el.props.children)];
}
function tryAgainButton(retry: () => void, reset: () => void, digest?: string) {
  const tree = expand(
    createElement(RootError, laterProps<Parameters<typeof RootError>[0]>({
      error: Object.assign(new Error("Northfield database unreachable"), { digest }),
      reset,
      retry,
    })),
  );
  return tree.find((el) => el.type === "button");
}

test("[robustness-206] Try again calls retry (refresh, then reset), not reset alone", () => {
  const calls: string[] = [];
  const button = tryAgainButton(() => calls.push("retry"), () => calls.push("reset"));
  assert.ok(button, "no Try again button");
  assert.equal(typeof button.props.onClick, "function");
  (button.props.onClick as () => void)();
  assert.deepEqual(calls, ["retry"]);
});

test("[robustness-206] the error code (digest) is shown when the server gave one, and only then", () => {
  assert.match(render("northfield-1979"), /northfield-1979/);
  assert.doesNotMatch(render(), /Reference:/);
});

test("[robustness-206] guard: the Go to overview link and the page heading stay", () => {
  const html = render("northfield-1979");
  assert.match(html, /<a[^>]*href="\/"[^>]*>Go to overview<\/a>/);
  assert.match(html, /This page could not finish loading/);
});

test("[plat-10] a page that fails inside the workspace keeps the menu and has no second main", () => {
  // (Task 06: on the live code the file does not exist; say so as the reason.)
  assert.ok(existsSync(src("app", "(workspace)", "error.tsx")), "no error page inside the workspace: a failure replaces the whole page, menu included");
  const code = readFileSync(src("app", "(workspace)", "error.tsx"), "utf8");
  assert.doesNotMatch(code, /<main\b/);
});
