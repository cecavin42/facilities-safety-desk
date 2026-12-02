// Written by Claude (big run, fix-ux-806, Nov 30, 2026).
// Finding ux-806: at desktop width the assistant page has two <aside>
// (complementary) landmarks with no name: the site menu in AppShell and the
// help panel in SafetyAssistant. axe landmark-unique fails, and a screen-reader
// user hears "complementary" twice. Each aside needs its own name.
// Fixtures are invented (Northfield, 1979). Run with: npx tsx --test <this file>
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import AppShell from "../../../src/components/AppShell";
import SafetyAssistant from "../../../src/components/SafetyAssistant";
import { SessionUser } from "../../../src/components/SessionUser";

const user = { id: "u-1979", name: "Northfield Tester", email: "tester@northfield.example", role: "user" as const };

const sources = [
  { id: "northfield-1979", title: "Northfield forklift guide 1979", url: "https://example.org/northfield-1979", dated: "Issued 1979" },
] as unknown as Parameters<typeof SafetyAssistant>[0]["sources"];

// AppShell calls useRouter() (priv-08), which needs a mounted app router.
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} } as unknown as Parameters<typeof AppRouterContext.Provider>[0]["value"];

const page = renderToStaticMarkup(
  createElement(
    AppRouterContext.Provider,
    { value: router },
    createElement(
      SessionUser,
      { user } as Parameters<typeof SessionUser>[0],
      createElement(AppShell, null, createElement(SafetyAssistant, { sources })),
    ),
  ),
);

function asideTags(html: string) {
  return [...html.matchAll(/<aside\b[^>]*>/g)].map((m) => m[0]);
}
function labelOf(tag: string) {
  return /aria-label="([^"]*)"/.exec(tag)?.[1] ?? "";
}

test("[ux-806] the assistant page inside the app shell has two asides", () => {
  assert.equal(asideTags(page).length, 2);
});

test("[ux-806] every complementary landmark on the assistant page has a name", () => {
  for (const tag of asideTags(page)) assert.notEqual(labelOf(tag), "", `unnamed: ${tag}`);
});

test("[ux-806] the complementary landmark names are different", () => {
  const labels = asideTags(page).map(labelOf);
  assert.equal(new Set(labels).size, labels.length, labels.join(" | "));
});

test("[ux-806] the site menu aside is named Site menu and the help panel About the assistant", () => {
  const [menu, help] = asideTags(page);
  assert.match(menu, /desktop-sidebar/);
  assert.equal(labelOf(menu), "Site menu");
  assert.equal(labelOf(help), "About the assistant");
});

test("[ux-806 guard] shell names, search, main and the source list stay as they were", () => {
  assert.match(page, /aria-label="Open navigation"/);
  assert.match(page, /aria-label="Workspace navigation"/);
  assert.match(page, /aria-label="Search reports"/);
  assert.match(page, /role="search"/);
  assert.match(page, /<main id="main-content"/);
  assert.match(page, /Northfield forklift guide 1979/);
  assert.match(page, /Source library · 1 documents/);
});
