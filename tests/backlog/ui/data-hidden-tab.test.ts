// Written by Claude (fix-cost-201, Nov 30, 2026). Backlog row: rec-09, finding cost-201.
// Every open page re-downloaded /api/data every 15 seconds, hidden tabs too.
// The background poll (timer and window focus) now skips while the tab is
// hidden, and coming back to the tab loads at once. Nothing else changes:
// a visible tab still polls every 15 seconds and on focus.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import * as store from "../../../src/lib/store";
import { laterExport } from "../_later";

type Listener = () => void;
function fakePage(state: "visible" | "hidden") {
  const listeners = new Map<string, Set<Listener>>();
  const target = {
    addEventListener(name: string, fn: Listener) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name)!.add(fn);
    },
    removeEventListener(name: string, fn: Listener) {
      listeners.get(name)?.delete(fn);
    },
  };
  const doc = { ...target, visibilityState: state as string };
  const win = { ...target };
  const fire = (name: string) => [...(listeners.get(name) ?? [])].forEach((fn) => fn());
  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { doc, win, fire, count };
}
type Start = (refresh: () => void, win: unknown, doc: unknown) => () => void;
const start = () => {
  const fn = laterExport<Start | undefined>(store, "startBackgroundRefresh");
  assert.equal(typeof fn, "function", "store.ts exports startBackgroundRefresh");
  return fn!;
};

test("[rec-09] a hidden Northfield tab does not re-download the data for a whole minute", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const page = fakePage("hidden");
    let loads = 0;
    const stop = start()(() => loads++, page.win, page.doc);
    mock.timers.tick(60_000);
    page.fire("focus");
    assert.equal(loads, 0, "no background load while the tab is hidden");
    stop();
  } finally {
    mock.timers.reset();
  }
});

test("[rec-09] coming back to a hidden tab loads at once", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const page = fakePage("hidden");
    let loads = 0;
    const stop = start()(() => loads++, page.win, page.doc);
    mock.timers.tick(30_000);
    page.doc.visibilityState = "visible";
    page.fire("visibilitychange");
    assert.equal(loads, 1);
    stop();
  } finally {
    mock.timers.reset();
  }
});

test("[rec-09 guard] a visible tab still loads every 15 seconds and on focus", () => {
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const page = fakePage("visible");
    let loads = 0;
    const stop = start()(() => loads++, page.win, page.doc);
    mock.timers.tick(60_000);
    assert.equal(loads, 4);
    page.fire("focus");
    assert.equal(loads, 5);
    stop();
    assert.equal(page.count(), 0, "stop removes every listener");
    mock.timers.tick(60_000);
    assert.equal(loads, 5, "stop ends the timer");
  } finally {
    mock.timers.reset();
  }
});
