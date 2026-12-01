// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/page-titles.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: page-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Every page needs a title of its own in the browser tab, the history and a
// screen reader's first announcement (WCAG 2.4.2). A page gets it from a
// `metadata` export in its own page.tsx or in the layout.tsx beside it.
const APP = path.join(__dirname, "..", "..", "..", "src", "app");

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pages(full);
    return name === "page.tsx" ? [full] : [];
  });
}

function titleOf(page: string): string | undefined {
  const folder = path.dirname(page);
  const layout = path.join(folder, "layout.tsx");
  // The root layout holds the site name and the pattern, not a page's title.
  const files = [page, ...(folder !== APP && existsSync(layout) ? [layout] : [])];
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const match = source.match(
      /export const metadata(?:: Metadata)? = \{[^}]*?\btitle: "([^"]+)"/,
    );
    if (match) return match[1];
  }
  return undefined;
}

test("[page-03] every page has a title of its own", () => {
  const found = pages(APP).map((page) => ({
    route: path.relative(APP, path.dirname(page)).replace(/\\/g, "/") || "/",
    title: titleOf(page),
  }));
  assert.ok(found.length >= 12, `expected the app's pages, found ${found.length}`);
  for (const { route, title } of found)
    assert.ok(title, `${route} has no title of its own`);
  const titles = found.map((p) => p.title);
  assert.equal(
    new Set(titles).size,
    titles.length,
    `two pages share a title: ${titles.join(", ")}`,
  );
});

test("[page-03] the site name follows each page's title", () => {
  const root = readFileSync(path.join(APP, "layout.tsx"), "utf8");
  assert.match(root, /template: "%s · Facilities Safety Desk"/);
  assert.match(root, /default: "Facilities Safety Desk"/);
});
