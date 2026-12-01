// Written by Claude (big run, Nov 30, 2026) for finding database-404.
// Old browser-only reports (with reporter names and emails) stayed in
// localStorage forever: nothing in the app read, exported or removed them.
// Sign-out now removes the four legacy fsa.*.v1 keys. Fixtures are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { signOut } from "../../../src/components/SessionUser";

class MemoryStorage {
  private data = new Map<string, string>();
  constructor(entries: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(entries)) this.data.set(k, v);
  }
  get length() {
    return this.data.size;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v));
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
  keys() {
    return [...this.data.keys()];
  }
}
// Object.keys(sessionStorage) in the component needs own enumerable keys.
function asStorage(m: MemoryStorage) {
  return new Proxy(m, {
    ownKeys: () => m.keys(),
    getOwnPropertyDescriptor: (_t, k) =>
      typeof k === "string" && m.getItem(k) !== null
        ? { enumerable: true, configurable: true, value: m.getItem(k) }
        : undefined,
  });
}

const legacyRecord = JSON.stringify([
  {
    id: "rec-1979-01",
    reporterName: "Jane Northfield",
    reporterEmail: "jane@northfield.example",
    phone: "555-0142",
  },
]);

async function runSignOut(ok: boolean) {
  const local = new MemoryStorage({
    "fsa.records.v1": legacyRecord,
    "fsa.statuses.v1": "{}",
    "fsa.questions.v1": "[]",
    "fsa.seed-date.v1": "1979-05-01",
    "fsa.theme": "dark",
  });
  const session = new MemoryStorage({
    "fsa.report-draft.user-1": "{}",
    "fsa.other": "keep",
  });
  const replaced: string[] = [];
  const g = globalThis as Record<string, unknown>;
  const saved = {
    fetch: g.fetch,
    localStorage: g.localStorage,
    sessionStorage: g.sessionStorage,
    window: g.window,
  };
  g.fetch = async () => ({ ok });
  Object.defineProperty(g, "localStorage", { value: asStorage(local), configurable: true, writable: true });
  Object.defineProperty(g, "sessionStorage", { value: asStorage(session), configurable: true, writable: true });
  g.window = { location: { replace: (u: string) => replaced.push(u) } };
  let error: unknown = null;
  try {
    await signOut();
  } catch (e) {
    error = e;
  } finally {
    g.fetch = saved.fetch;
    Object.defineProperty(g, "localStorage", { value: saved.localStorage, configurable: true, writable: true });
    Object.defineProperty(g, "sessionStorage", { value: saved.sessionStorage, configurable: true, writable: true });
    g.window = saved.window;
  }
  return { local, session, replaced, error };
}

test("[database-404] sign-out removes the four legacy browser-only data keys", async () => {
  const { local } = await runSignOut(true);
  for (const key of ["fsa.records.v1", "fsa.statuses.v1", "fsa.questions.v1", "fsa.seed-date.v1"])
    assert.equal(local.getItem(key), null, `${key} should be removed on sign-out`);
});

test("[database-404 guard] sign-out still clears drafts, signals other tabs, keeps other keys and redirects", async () => {
  const { local, session, replaced, error } = await runSignOut(true);
  assert.equal(error, null);
  assert.equal(session.getItem("fsa.report-draft.user-1"), null);
  assert.equal(session.getItem("fsa.other"), "keep");
  assert.equal(local.getItem("fsa.theme"), "dark");
  assert.ok(local.getItem("fsa.session-event"));
  assert.deepEqual(replaced, ["/sign-in"]);
});

test("[database-404 guard] a failed server sign-out leaves browser data alone", async () => {
  const { local, replaced, error } = await runSignOut(false);
  assert.ok(error instanceof Error);
  assert.equal(local.getItem("fsa.records.v1"), legacyRecord);
  assert.deepEqual(replaced, []);
});
