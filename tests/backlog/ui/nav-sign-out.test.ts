// Written by Claude (big run task fix-ux-109, Nov 30, 2026).
// Finding: ux-109. Sign out had no busy state, and a dropped connection
// showed the browser's own error text ("Failed to fetch") instead of the
// app's retry message. Invented fixtures only (Northfield, 555-01xx, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionUser, signOut } from "../../../src/components/SessionUser";
import Nav from "../../../src/components/Nav";

const RETRY = "Sign-out was not confirmed. Please retry.";
const navSource = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "components", "Nav.tsx"),
  "utf8",
);

type Globals = Record<string, unknown>;
const g = globalThis as unknown as Globals;

async function withBrowser<T>(
  fetchImpl: typeof fetch,
  run: (seen: { replaced: string[]; session: Map<string, string>; local: Map<string, string> }) => Promise<T>,
) {
  const saved = { fetch: g.fetch, window: g.window, sessionStorage: g.sessionStorage, localStorage: g.localStorage };
  const replaced: string[] = [];
  const session = new Map<string, string>([
    ["fsa.report-draft.northfield-1979", "{}"],
    ["other.key", "keep"],
  ]);
  const local = new Map<string, string>();
  const storage = (m: Map<string, string>) =>
    new Proxy(
      {
        removeItem: (k: string) => m.delete(k),
        setItem: (k: string, v: string) => m.set(k, v),
      },
      { ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
    );
  try {
    g.fetch = fetchImpl;
    g.window = { location: { replace: (to: string) => replaced.push(to) } };
    g.sessionStorage = storage(session);
    g.localStorage = storage(local);
    return await run({ replaced, session, local });
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  }
}

test("[ux-109] a dropped connection gives the app's retry message, not the browser's text", async () => {
  await withBrowser(
    (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch,
    async ({ replaced }) => {
      await assert.rejects(signOut(), (e: Error) => {
        assert.equal(e.message, RETRY);
        return true;
      });
      assert.deepEqual(replaced, [], "a failed sign-out must not leave the page");
    },
  );
});

test("[ux-109] guard: a refused sign-out still gives the same retry message", async () => {
  await withBrowser(
    (async () => Response.json({ message: "no" }, { status: 503 })) as typeof fetch,
    async ({ replaced }) => {
      await assert.rejects(signOut(), new RegExp(RETRY.replace(/[.]/g, "\\.")));
      assert.deepEqual(replaced, []);
    },
  );
});

test("[ux-109] guard: a confirmed sign-out clears report drafts and goes to the sign-in page", async () => {
  await withBrowser(
    (async () => Response.json({ ok: true })) as typeof fetch,
    async ({ replaced, session, local }) => {
      await signOut();
      assert.deepEqual(replaced, ["/sign-in"]);
      assert.equal(session.has("fsa.report-draft.northfield-1979"), false);
      assert.equal(session.get("other.key"), "keep");
      assert.ok(local.has("fsa.session-event"));
    },
  );
});

test("[ux-109] the Sign out button is disabled and marked busy while sign-out runs", () => {
  const button = navSource.slice(navSource.indexOf('aria-label="Sign out"') - 200);
  const tag = button.slice(0, button.indexOf("</button>"));
  assert.match(tag, /disabled=\{[^}]*signingOut[^}]*\}/, "button must be disabled while signing out");
  assert.match(tag, /aria-busy=\{[^}]*signingOut[^}]*\}/, "button must carry aria-busy while signing out");
  assert.match(navSource, /setSigningOut\(false\)/, "a failed sign-out must enable the button again");
});

test("[ux-109] guard: the Sign out button still renders with its label for a signed-in person", () => {
  const html = renderToStaticMarkup(
    // eslint-disable-next-line react/no-children-prop -- the real child is the third argument; children: null only satisfies the props type
    createElement(
      SessionUser,
      {
        user: { id: "u-1979", name: "Alex Northfield", email: "alex@northfield.example", role: "employee" } as never,
        children: null,
      },
      createElement(Nav, {}),
    ),
  );
  assert.match(html, /aria-label="Sign out"/);
  assert.doesNotMatch(html, /aria-busy="true"/);
  assert.match(html, />AN</);
});
