// ux-906, written by Claude (Nov 30, 2026): on the admin page, each team
// member row must name its Active checkbox and its recovery-link button with
// the person, like the role select and the Save button already do, so a
// screen-reader user does not hear the same two names on every row.
// Source check: the members load in an effect, so a static render shows no
// rows; the test reads the row code (no browser) and works out the names the
// two controls get for two invented members. Screen-reader behaviour untested.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..");
const page = readFileSync(
  path.join(root, "src", "app", "(workspace)", "admin", "page.tsx"),
  "utf8",
);

const members = ["Ana Northfield", "Ben Northfield"];

// The member row: from `<form` with the access submit to its `</form>`.
// auth-06 (f424967) passes the whole user, `access(event, user)`, instead of
// `user.id`, so the anchor stops before the argument ends (wave2-103).
function memberRow() {
  const start = page.indexOf("onSubmit={(event) => void access(event, user");
  assert.ok(start > 0, "member row form not found (source check)");
  const from = page.lastIndexOf("<form", start);
  const to = page.indexOf("</form>", start);
  return page.slice(from, to);
}

function block(row: string, opener: string, closer: string) {
  const at = row.indexOf(opener);
  assert.ok(at >= 0, `${opener} not found in the member row (source check)`);
  return row.slice(at, row.indexOf(closer, at) + closer.length);
}

// Accessible name from JSX: aria-label wins; otherwise the text content.
function nameFor(jsx: string, person: string) {
  const fill = (s: string) => s.replace(/\$\{user\.name\}|\{user\.name\}/g, person);
  const label = jsx.match(/aria-label=\{`([^`]*)`\}|aria-label="([^"]*)"/);
  if (label) return fill(label[1] ?? label[2]).trim();
  const text = jsx
    .replace(/^<button[\s\S]*?\n\s*>/, "")
    .replace(/<input[\s\S]*?\/>/g, "")
    .replace(/<[^>]+>/g, " ");
  return fill(text).replace(/\s+/g, " ").trim();
}

test("ux-906: each row's Active checkbox is named with the person (source check)", () => {
  const label = block(memberRow(), '<label className="member-enable">', "</label>");
  const names = members.map((m) => nameFor(label, m));
  for (const [i, m] of members.entries()) {
    assert.match(names[i], /Active/);
    assert.ok(names[i].includes(m), `checkbox name "${names[i]}" lacks ${m}`);
  }
  assert.notEqual(names[0], names[1]);
});

test("ux-906: each row's recovery-link button is named with the person (source check)", () => {
  const row = memberRow();
  const at = row.indexOf("recoveryLink(user.id");
  const button = row.slice(row.lastIndexOf("<button", at), row.indexOf("</button>", at) + 9);
  const names = members.map((m) => nameFor(button, m));
  for (const [i, m] of members.entries()) {
    assert.match(names[i], /recovery link/i);
    assert.ok(names[i].includes(m), `button name "${names[i]}" lacks ${m}`);
  }
  assert.notEqual(names[0], names[1]);
});

test("[guard] ux-906: visible texts, the role select name and the Save button name stay", () => {
  const row = memberRow();
  assert.match(row, /<span className="sr-only">Role for \{user\.name\}<\/span>/);
  assert.match(row, /aria-label=\{`Save access for \$\{user\.name\}`\}/);
  assert.match(row, /name="active"\s+type="checkbox"/);
  assert.match(row, /\n\s*Active\r?\n/);
  assert.match(row, /\n\s*Issue recovery link\r?\n/);
  assert.match(row, /disabled=\{busy \|\| user\.banned \|\| user\.id === actor\.id\}/);
});
