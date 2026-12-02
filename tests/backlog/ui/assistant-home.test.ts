// Written by Claude (night of Nov 30 to Dec 1, 2026, task assistant-home).
// Request: the Safety assistant becomes the page people land on. After sign-in,
// and after the second sign-in step, people go to /assistant; the Safety
// assistant is the first entry in the side menu; the brand link at the top of
// the menu goes to /assistant. Every page keeps its address, and Overview stays
// one click away in the menu. The menu is rendered to markup for each role;
// the two sign-in pages are read from source, because their redirect runs only
// in a browser after a form is sent. Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionUser } from "../../../src/components/SessionUser";
import Nav from "../../../src/components/Nav";
import SafetyAssistant from "../../../src/components/SafetyAssistant";

const SRC = path.join(__dirname, "..", "..", "..", "src");
const read = (...parts: string[]) => readFileSync(path.join(SRC, ...parts), "utf8");

const people = {
  employee: { id: "u-1979-a", name: "Alex Northfield", email: "alex@northfield.example", role: "user" },
  "safety manager": { id: "u-1979-b", name: "Sam Northfield", email: "sam@northfield.example", role: "admin" },
} as const;
type Person = keyof typeof people;

function menu(person: Person) {
  const html = renderToStaticMarkup(
    // eslint-disable-next-line react/no-children-prop -- the real child is the third argument; children: null only satisfies the props type
    createElement(SessionUser, { user: people[person] as never, children: null }, createElement(Nav, {})),
  );
  const start = html.indexOf('<nav aria-label="Main navigation"');
  assert.ok(start >= 0, "the main navigation is rendered");
  const nav = html.slice(start, html.indexOf("</nav>", start));
  const links = [...nav.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: m[1].match(/href="([^"]*)"/)?.[1],
    label: m[2].match(/<span>([^<]*)<\/span>/)?.[1],
  }));
  const brand = html.match(/<a\b[^>]*class="side-brand"[^>]*>/)?.[0] ?? "";
  return { links, brand };
}

// ---- The three behaviours ----

test("[home-1] after sign-in without a second step, a person lands on the Safety assistant", () => {
  const page = read("app", "sign-in", "page.tsx");
  assert.match(
    page,
    /window\.location\.replace\(\s*result\.twoFactorRedirect\s*\?\s*"\/verify"\s*:\s*"\/assistant"\s*\)/,
    "sign-in still sends a person to / (Overview)",
  );
});

test("[home-2] after the second sign-in step, a person lands on the Safety assistant", () => {
  const page = read("app", "verify", "page.tsx");
  assert.match(page, /window\.location\.replace\("\/assistant"\)/, "the second step still sends a person to / (Overview)");
  assert.doesNotMatch(page, /window\.location\.replace\("\/"\)/);
});

for (const person of Object.keys(people) as Person[]) {
  test(`[home-3] the Safety assistant is the first entry in the side menu (${person})`, () => {
    const { links } = menu(person);
    assert.deepEqual(links[0], { href: "/assistant", label: "Safety assistant" });
    assert.equal(links.filter((l) => l.href === "/assistant").length, 1, "the assistant is listed once");
  });
}

test("[home-4] the brand link at the top of the menu goes to the Safety assistant and its name says so", () => {
  const { brand } = menu("employee");
  assert.ok(brand, "the side-brand link is rendered");
  assert.match(brand, /href="\/assistant"/);
  const label = brand.match(/aria-label="([^"]*)"/)?.[1] ?? "";
  assert.match(label, /safety assistant/i, "the spoken name tells where the link goes");
  assert.doesNotMatch(label, /overview/i);
});

// ---- Guards: what must not change ----

test("[home guard] a person with the second sign-in step still goes to /verify first", () => {
  const page = read("app", "sign-in", "page.tsx");
  assert.match(page, /result\.twoFactorRedirect\s*\?\s*"\/verify"/);
  assert.doesNotMatch(page, /window\.location\.replace\("\/"\)/);
});

test("[home guard] every page keeps its address, Overview stays in the menu, the order after the assistant is kept", () => {
  assert.deepEqual(
    menu("safety manager").links.map((l) => l.href),
    ["/assistant", "/", "/records", "/report", "/reports", "/upload", "/sources", "/admin", "/account"],
  );
  assert.deepEqual(
    menu("employee").links.map((l) => l.href),
    ["/assistant", "/", "/records", "/report", "/sources", "/account"],
  );
  for (const person of Object.keys(people) as Person[])
    assert.ok(menu(person).links.some((l) => l.href === "/" && l.label === "Overview"), `Overview is one click away (${person})`);
});

test("[home guard] manager-only entries stay hidden from an employee", () => {
  const hrefs = menu("employee").links.map((l) => l.href);
  for (const managerOnly of ["/reports", "/upload", "/admin"]) assert.ok(!hrefs.includes(managerOnly), managerOnly);
});

test("[home guard] the current-page mark still follows the address", () => {
  const nav = read("components", "Nav.tsx");
  assert.match(nav, /aria-current=\{path === href \? "page" : undefined\}/);
});

test("[home guard] the Safety assistant page needs a sign-in, not a manager role, so landing never ends in a refusal", () => {
  const page = read("app", "(workspace)", "assistant", "page.tsx");
  assert.match(page, /if \(!\(await pageUser\(\)\)\) redirect\("\/sign-in"\)/);
  assert.doesNotMatch(page, /AdminOnly|adminOnly|\.role\b/);
  const layout = path.join(SRC, "app", "(workspace)", "assistant", "layout.tsx");
  if (existsSync(layout)) assert.doesNotMatch(readFileSync(layout, "utf8"), /AdminOnly|adminOnly/);
  // The workspace layout lets in any signed-in person and sends others to sign in.
  const workspace = read("app", "(workspace)", "layout.tsx");
  assert.match(workspace, /if \(!user\) redirect\("\/sign-in"\)/);
  assert.doesNotMatch(workspace, /AdminOnly|adminOnly|\.role\b/);
});

test("[home guard] with AI writing switched off, the Safety assistant still shows its question box", () => {
  const sources = [{ id: "northfield-1979", title: "Northfield yard handbook", url: "https://example.org/northfield-1979.pdf", dated: "Revised 1979" }];
  const html = renderToStaticMarkup(createElement(SafetyAssistant, { sources, aiWriting: false } as never));
  assert.match(html, /<textarea[^>]*id="safety-question"/);
  assert.match(html, /<form/);
  assert.doesNotMatch(html, /AI writing is on/);
});

test("[home guard] the page names in the top bar keep their addresses", () => {
  const shell = read("components", "AppShell.tsx");
  assert.match(shell, /"\/": "Overview"/);
  assert.match(shell, /"\/assistant": "Safety assistant"/);
});
