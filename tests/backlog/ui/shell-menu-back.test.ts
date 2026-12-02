// Test for finding ux-107, written by Claude (fix-ux-107, Nov 30, 2026).
// The phone menu (a modal <dialog> in AppShell) must close when the page
// address changes another way than through a menu link, for example the
// browser's Back or Forward button. There is no DOM library in this project,
// so these are source checks: they read the component code (no browser).
// The first test fails on run/integration; the [guard] tests pass there and
// must keep passing (the ways the menu closes today stay as they are).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..");
const shell = readFileSync(path.join(root, "src", "components", "AppShell.tsx"), "utf8");

// The bodies of every useEffect(() => { ... }, [deps]) in the file, with deps.
function effects(source: string) {
  const found: { body: string; deps: string }[] = [];
  const re = /useEffect\(\s*\(\)\s*=>\s*\{([\s\S]*?)\},\s*\[([^\]]*)\]\s*\)/g;
  for (const m of source.matchAll(re)) found.push({ body: m[1], deps: m[2] });
  return found;
}

test("[ux-107] the phone menu closes when the page address changes (Back or Forward), not only through its own links (source check)", () => {
  const onPath = effects(shell).filter((e) => /\bpath\b/.test(e.deps));
  assert.ok(
    onPath.some((e) => /dialog\.current\?\.close\(\)|\bclose\(\)/.test(e.body)),
    "nothing closes the menu when usePathname() changes, so after Back the next page stays covered by the open menu",
  );
});

test("[ux-107][guard] the menu still opens as a modal dialog from the menu button", () => {
  assert.match(shell, /dialog\.current\?\.showModal\(\)/);
  assert.match(shell, /aria-expanded=\{open\}/);
});

test("[ux-107][guard] the close button, a backdrop click, the dialog's own close and the menu links still close it", () => {
  assert.match(shell, /aria-label="Close navigation"[\s\S]*?onClick=\{close\}/);
  assert.match(shell, /e\.target === e\.currentTarget\) close\(\)/);
  assert.match(shell, /onClose=\{\(\) => setOpen\(false\)\}/);
  assert.match(shell, /<Nav onNavigate=\{close\} \/>/);
});
