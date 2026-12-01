// Written by Claude (fix-ux-705, Nov 30, 2026). Finding ux-705, backlog row page-03.
// Sign in, Recover and Verify are "use client" pages, so they cannot export
// metadata themselves; before this fix all three carried the same tab title,
// "Facilities Safety Desk", and the step from sign-in to the code check was
// silent for a screen-reader user (WCAG 2.4.2). Each route now has a small
// server layout.tsx that names the page; the root layout adds the site name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const APP = path.join(__dirname, "..", "..", "..", "src", "app");
const SITE = "Facilities Safety Desk";
const SIGNED_OUT = ["sign-in", "recover", "verify"] as const;

function rootTitle() {
  const root = readFileSync(path.join(APP, "layout.tsx"), "utf8");
  const template = root.match(/template: "([^"]+)"/)?.[1];
  const fallback = root.match(/default: "([^"]+)"/)?.[1] ?? root.match(/title: "([^"]+)"/)?.[1];
  return { root, template, fallback };
}

async function pageTitle(route: string): Promise<string | undefined> {
  const layout = path.join(APP, route, "layout.tsx");
  if (!existsSync(layout)) return undefined;
  const mod = await import(pathToFileURL(layout).href);
  const title = mod.metadata?.title;
  return typeof title === "string" ? title : undefined;
}

// What the browser tab shows for a route, following Next's title template rule.
async function shownTitle(route: string): Promise<string | undefined> {
  const { template, fallback } = rootTitle();
  const own = await pageTitle(route);
  if (own === undefined) return fallback;
  return template ? template.replace("%s", own) : own;
}

test("[ux-705] sign in, recover and verify each show a different tab title", async () => {
  const shown = await Promise.all(SIGNED_OUT.map((route) => shownTitle(route)));
  for (const [i, title] of shown.entries())
    assert.ok(title, `/${SIGNED_OUT[i]} has no tab title`);
  assert.equal(new Set(shown).size, shown.length, `titles repeat: ${shown.join(" | ")}`);
  for (const title of shown) assert.notEqual(title, SITE, "a signed-out page shows only the site name");
});

test("[ux-705] the code step names itself and keeps the site name", async () => {
  assert.equal(await shownTitle("verify"), `Verify your sign-in · ${SITE}`);
  assert.equal(await shownTitle("sign-in"), `Sign in · ${SITE}`);
  assert.equal(await shownTitle("recover"), `Recover your account · ${SITE}`);
});

// Guards: what must not change.
test("[ux-705] guard: pages without a title of their own still show the site name", () => {
  const { root, fallback } = rootTitle();
  assert.equal(fallback, SITE);
  assert.match(root, /icons: \{ icon: "\/brand\/mark\.svg" \}/);
  assert.match(root, /A student project, not an official university site\./);
});

test("[ux-705] guard: the three pages stay client pages and the new layouts add no markup", () => {
  for (const route of SIGNED_OUT) {
    const page = readFileSync(path.join(APP, route, "page.tsx"), "utf8");
    assert.match(page, /^["']use client["']/, `/${route}/page.tsx is no longer a client page`);
    const layout = path.join(APP, route, "layout.tsx");
    if (!existsSync(layout)) continue;
    const source = readFileSync(layout, "utf8");
    assert.doesNotMatch(source, /use client/, `/${route}/layout.tsx must stay a server file`);
    assert.match(source, /return children;/, `/${route}/layout.tsx must only pass the page through`);
  }
});
