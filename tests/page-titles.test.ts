import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// ux-104 / page-03: every page needs a title of its own in the browser tab,
// the history and a screen reader's first announcement (WCAG 2.4.2). A page
// gets it from a `metadata` export in its own page.tsx or in the layout.tsx
// beside it; the root layout holds the site name and the pattern.
const APP = path.join(__dirname, "..", "src", "app");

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

test("every page has a title of its own", () => {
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

test("the site name follows each page's title", () => {
  const root = readFileSync(path.join(APP, "layout.tsx"), "utf8");
  assert.match(root, /template: "%s · Facilities Safety Desk"/);
  assert.match(root, /default: "Facilities Safety Desk"/);
});

// Guards: what must not change.
test("the admin-only pages keep their AdminOnly wrapper", () => {
  for (const route of ["admin", "reports", "upload"]) {
    const layout = readFileSync(
      path.join(APP, "(workspace)", route, "layout.tsx"),
      "utf8",
    );
    assert.match(layout, /<AdminOnly>\{children\}<\/AdminOnly>/, route);
  }
});

test("the root layout keeps its icon and its not-official note", () => {
  const root = readFileSync(path.join(APP, "layout.tsx"), "utf8");
  assert.match(root, /icons: \{ icon: "\/brand\/mark\.svg" \}/);
  assert.match(root, /A student project, not an official university site\./);
});
