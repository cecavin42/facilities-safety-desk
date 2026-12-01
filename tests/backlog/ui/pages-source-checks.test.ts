// Backlog tests for the pages and the browser helper, written by Claude
// (task 06, Nov 28, 2026) after the quality pass's tests for the same rows
// (forrest/quality-pass), rewritten for the live code (0f07525), where the
// helpers those tests import do not exist. Most are source checks: they read
// the page code (no browser) and say "(source check)". Each fails on the live
// code for the reason in its name; [guard] tests pass there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { api } from "../../../src/lib/client-api";

const root = path.join(__dirname, "..", "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");

// The text of `export function name(...) {...}` in a file, up to its closing
// brace at the start of a line; empty when there is none.
function functionBody(file: string, name: string) {
  const at = file.indexOf(`export function ${name}(`);
  if (at < 0) return "";
  const rest = file.slice(at);
  const end = rest.search(/\r?\n\}\r?\n/);
  return end < 0 ? rest : rest.slice(0, end);
}

async function withFetch(fake: typeof fetch, run: () => Promise<void>) {
  const original = global.fetch;
  global.fetch = fake;
  try {
    await run();
  } finally {
    global.fetch = original;
  }
}
const parserWords = /Unexpected token|is not valid JSON|JSON\.parse|Unexpected end of JSON|Failed to fetch|NetworkError/i;

test("[gate-22] a reply that is not the app's own (a host error page) is told in plain words, not the parser's", async () => {
  await withFetch(
    async () => new Response("<!DOCTYPE html><html><body>An error occurred with your deployment</body></html>", { status: 504 }),
    async () => {
      await assert.rejects(api("/api/data"), (error: Error) => {
        assert.doesNotMatch(error.message, parserWords);
        return true;
      });
    },
  );
});

test("[gate-22] no connection at all is told in plain words, not the browser's", async () => {
  await withFetch(
    async () => {
      throw new TypeError("Failed to fetch");
    },
    async () => {
      await assert.rejects(api("/api/data"), (error: Error) => {
        assert.doesNotMatch(error.message, parserWords);
        return true;
      });
    },
  );
});

test("[gate-13] a rule decline is not labelled 'Not covered by these sources' with a 'Source guide' tag (source check)", () => {
  // The live page labels every answer from outcome and method alone, inline:
  // an unsupported outcome is "Not covered by these sources", a source-guide
  // method is "Source guide". A rule decline is unsupported and source-guide,
  // and nothing else marks it, so it gets both labels.
  const page = read("src", "components", "SafetyAssistant.tsx");
  const answer = read("src", "lib", "assistant", "answer.ts");
  const labelsFromOutcomeOnly = /turn\.result\.outcome === "answer" \? "Supported by these sources" : turn\.result\.outcome === "partial" \? "Partial coverage — check the limits" : "Not covered by these sources"/.test(page);
  const declineMarked = /\brule\s*[:?]/.test(answer) || /declined|scopeRule|rule decline/i.test(page);
  assert.ok(!labelsFromOutcomeOnly || declineMarked, "a rule decline reads 'Not covered by these sources · Source guide', though no source was read");
});

test("[page-12] with an ended session the assistant offers a sign-in in a new tab and keeps the question for Retry (source check)", () => {
  const page = read("src", "components", "SafetyAssistant.tsx");
  assert.match(page, /href="\/sign-in"[^>]*target="_blank"|target="_blank"[^>]*href="\/sign-in"/, "the only way on is the menu's sign-in, which lands on Overview and loses the question");
});

test("[page-15] when the accounts request fails, Team access does not also say there are no recorded changes (source check)", () => {
  const page = read("src", "app", "(workspace)", "admin", "page.tsx");
  // The live page shows its error and, below it, the empty-list texts, which
  // are true only after a good load.
  assert.doesNotMatch(page, /\{!audit\.length && \(\s*<p[^>]*>\s*No recorded changes yet\./, "a failed load also reads 'No recorded changes yet.'");
});

test("[page-09] one failed background refresh keeps the last good register on screen (source check)", () => {
  const store = read("src", "lib", "store.ts");
  const refresh = store.slice(store.indexOf("const refresh = useCallback("), store.indexOf("}, []);", store.indexOf("const refresh = useCallback(")));
  const failure = refresh.slice(refresh.indexOf("catch"));
  // On the live code the failure branch empties the data and sets ready to
  // false: every page blanks and Save is switched off until the next refresh.
  assert.doesNotMatch(failure, /setData\(\{\s*records:\s*\[\],\s*questions:\s*\[\]\s*\}\)/, "a failed refresh empties the register");
  assert.doesNotMatch(failure, /setReady\(false\)/, "a failed refresh switches Save off");
});

test("[priv-07] a sign-out or ended session in another tab removes the report draft in this tab too (source check)", () => {
  const store = read("src", "lib", "store.ts");
  const handler = store.slice(store.indexOf("const logout"), store.indexOf("const interval"));
  // The Sign out button removes the drafts of its own tab (SessionUser.tsx);
  // another tab only goes to the sign-in page and keeps its draft.
  // Round 2 (Claude, Nov 29, 2026): a function of the store's own that the
  // handler calls with the tab's storage and that removes items counts too
  // (the quality pass's clearReportDrafts, 584fc17).
  const called = [...handler.matchAll(/(\w+)\(\s*sessionStorage\b/g)].map((m) => m[1]);
  assert.ok(/removeItem/.test(handler) || called.some((name) => /removeItem/.test(functionBody(store, name))), "the other tab keeps the description, reporter name and e-mail of its draft");
});

test("[priv-08] the top-bar search does not put the search words into the page address (source check)", () => {
  const shell = read("src", "components", "AppShell.tsx");
  const getForm = /<form[^>]*action="\/records"[^>]*method="get"|<form[^>]*method="get"[^>]*action="\/records"/.test(shell);
  assert.ok(!(getForm && /name="q"/.test(shell)), "a GET form sends /records?q=<words>: they land in the browser history and the host's request log");
});

// Round 2 (Claude, Nov 29, 2026): the check reads the import page and every
// module of the app's own that the page imports from src/lib (the quality
// pass's repair fffa69f decodes the file in src/lib/csv.ts, which the check
// never read). (A written escape of the replacement character alone no
// longer counts, round 2b: a comment could hold it.)
test("[rec-07] an import file saved in Windows-1252 is noticed, not read as UTF-8 with replacement marks (source check)", () => {
  const page = read("src", "app", "(workspace)", "upload", "page.tsx");
  const libs = [...page.matchAll(/from\s+["']@\/lib\/([\w/-]+)["']/g)]
    .map((m) => path.join(root, "src", "lib", `${m[1]}.ts`))
    .filter((f, i, all) => all.indexOf(f) === i)
    .map((f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } });
  assert.match([page, ...libs].join("\n"), /windows-1252|TextDecoder\([^)]*fatal|\uFFFD/i, "the file is read as UTF-8 only and damaged characters pass without a warning");
});

test("[rec-15] the request id that makes a retry safe is kept with the draft, so a reload does not save the report twice (source check)", () => {
  const form = read("src", "components", "IncidentReportForm.tsx");
  // The live form keeps the id in memory (a ref) and stores only the field
  // values; after a reload the same report goes out again under a new id.
  // Round 2 (Claude, Nov 29, 2026): a store function that the form calls with
  // the tab's storage and the request id, and that writes to it, counts too
  // (the quality pass's keepPendingSave in src/lib/store.ts, 1d0091a).
  const store = read("src", "lib", "store.ts");
  const direct = /sessionStorage\.setItem\([^;]*(requestId|pending)/i.test(form);
  const helpers = [...form.matchAll(/(\w+)\(\s*sessionStorage\s*,[^;]*requestId/g)].map((m) => m[1]);
  assert.ok(direct || helpers.some((name) => /\.setItem\(/.test(functionBody(store, name))), "the request id is not kept across a reload");
});
