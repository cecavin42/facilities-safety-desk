// ux-402 (backlog row page-09), written by Claude (Nov 30, 2026).
// The Overview said "Loading report activity…" (role=status), "Loading
// reports…" and "Retrieving your accessible records." while the load had in
// fact failed, and one failed 15-second refresh emptied the store, so the
// numbers vanished and the page claimed to be loading again.
// These are source checks (no browser): this project has no component
// renderer, and the store's refresh only runs in a browser. Not run in the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "..", "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");
const dashboard = () => read("src", "components", "Dashboard.tsx");
const refreshBody = () => {
  const store = read("src", "lib", "store.ts");
  const start = store.indexOf("const refresh = useCallback(");
  return store.slice(start, store.indexOf("}, []);", start));
};

test("[ux-402] the chart card shows its loading status only while nothing has failed (source check)", () => {
  const page = dashboard();
  const at = page.indexOf("Loading report activity…");
  assert.ok(at > 0, "the loading text is still there for a real first load");
  // The branch that renders the loading text must be reached only when there
  // is no error: an `error` check has to sit between the chart's `ready` test
  // and the text.
  const chart = page.slice(page.indexOf("<h2>Reporting activity</h2>"), at);
  assert.match(chart, /error/, "the chart card says 'Loading report activity…' after a failed load");
});

test("[ux-402] Recent reports does not say 'Loading reports…' after a failed load (source check)", () => {
  const page = dashboard();
  const empty = page.slice(page.indexOf('className="dashboard-empty"'));
  const heading = empty.slice(0, empty.indexOf("</h3>"));
  assert.match(heading, /error/, "the empty card says 'Loading reports…' after a failed load");
  assert.match(heading, /Could not load reports/);
  const line = empty.slice(empty.indexOf("<p>"), empty.indexOf("</p>"));
  assert.match(line, /error/, "the empty card says 'Retrieving your accessible records.' after a failed load");
});

test("[ux-402] a failed refresh after a good one keeps the last good register on the Overview (source check)", () => {
  const failure = refreshBody().slice(refreshBody().indexOf("catch"));
  assert.doesNotMatch(failure, /setData\(\{\s*records:\s*\[\],\s*questions:\s*\[\]\s*\}\)/, "a failed refresh empties the records");
  assert.doesNotMatch(failure, /setReady\(false\)/, "a failed refresh turns the metrics back into '—'");
  // The error still reaches the page, and says the numbers are from earlier.
  assert.match(failure, /setError\(/);
  assert.match(refreshBody(), /The reports on screen were loaded earlier\./);
});

// Guards: what must not change.
test("[guard] the Overview still shows the error alert with Retry when loading fails (source check)", () => {
  assert.match(dashboard(), /\{error && <DataStatus error=\{error\} retry=\{refresh\} \/>\}/);
});

test("[guard] a good load still clears the error and sets ready (source check)", () => {
  const body = refreshBody();
  const ok = body.slice(0, body.indexOf("catch"));
  assert.match(ok, /setData\(next\)/);
  assert.match(ok, /setReady\(true\)/);
  assert.match(ok, /setError\(null\)/);
});

test("[guard] signing out in another tab still empties the register (source check)", () => {
  const store = read("src", "lib", "store.ts");
  // wave2-103: rec-09 (c273b7d) put a `const interval` earlier in store.ts, so
  // the slice now ends at the listener registration after the handler.
  const from = store.indexOf("const logout");
  const to = store.indexOf('window.addEventListener("storage", logout)', from);
  assert.ok(from > 0 && to > from, "the storage logout handler is still in store.ts");
  const logout = store.slice(from, to);
  // robustness-204 (15d52b1) empties the register through clearData(); either
  // the handler empties it directly or it calls clearData, which must.
  const empties = /setData\(\{\s*records:\s*\[\],\s*questions:\s*\[\]\s*\}\)/;
  if (!empties.test(logout)) {
    assert.match(logout, /clearData\(\)/);
    const at = store.indexOf("const clearData = useCallback(");
    assert.ok(at > 0, "clearData is still defined");
    assert.match(store.slice(at, store.indexOf("}, []);", at)), empties);
  }
  assert.match(logout, /window\.location\.replace\("\/sign-in"\)/);
});

test("[guard] the first load still shows the loading copy and the metrics placeholder (source check)", () => {
  const page = dashboard();
  assert.match(page, /Loading report activity…/);
  assert.match(page, /"Loading reports…"/);
  assert.match(page, /\{ready \? s\.value : "—"\}/);
});
