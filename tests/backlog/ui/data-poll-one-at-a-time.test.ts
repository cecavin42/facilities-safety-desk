// Written by Claude (night of Nov 30, 2026). Finding database-401, backlog row
// page-09, the part still open on the merged code: the 15-second poll started
// a new load while the one before was still on its way, and the newer ticket
// threw the older reply away. On a server slower than 15 seconds the register
// never refreshed, and every tick added one more request.
// The rest of database-401 (a failed refresh keeps the last good register and
// Save on) is already in: tests/backlog/ui/overview-load-failure.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as store from "../../../src/lib/store";
import { laterExport } from "../_later";

type OneAtATime = (load: () => Promise<unknown>) => () => void;
const oneAtATime = () => {
  const fn = laterExport<OneAtATime | undefined>(store, "oneAtATime");
  assert.equal(typeof fn, "function", "store.ts exports oneAtATime");
  return fn!;
};
const later = () => {
  let settle!: (ok: boolean) => void;
  const promise = new Promise<void>((resolve, reject) => {
    settle = (ok) => (ok ? resolve() : reject(new Error("Northfield server busy")));
  });
  return { promise, settle };
};
const settled = () => new Promise((r) => setImmediate(r));

test("[database-401] a background load does not start while the one before is on its way", async () => {
  const loads: ReturnType<typeof later>[] = [];
  const poll = oneAtATime()(() => {
    const l = later();
    loads.push(l);
    return l.promise;
  });
  poll();
  poll();
  poll();
  assert.equal(loads.length, 1, "a tick started a second load while the first was on its way");
  loads[0].settle(true);
  await settled();
  poll();
  assert.equal(loads.length, 2, "the next tick after the reply loads again");
});

test("[database-401] after a failed load the next tick loads again", async () => {
  const loads: ReturnType<typeof later>[] = [];
  const poll = oneAtATime()(() => {
    const l = later();
    loads.push(l);
    return l.promise;
  });
  poll();
  loads[0].settle(false);
  await settled();
  poll();
  assert.equal(loads.length, 2);
});

const storeSrc = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "lib", "store.ts"),
  "utf8",
);
test("[database-401] the first load and the background poll share one in-flight guard (source check)", () => {
  const effect = storeSrc.slice(storeSrc.indexOf("const stateGuard = generation;"));
  const body = effect.slice(0, effect.indexOf("}, [refresh, clearData]);"));
  assert.match(body, /const poll = oneAtATime\(refresh\);/);
  assert.match(body, /Promise\.resolve\(\)\.then\(poll\)/);
  assert.match(body, /startBackgroundRefresh\(poll\)/);
});

test("[database-401 guard] a save, a status change and Retry still load at once (source check)", () => {
  // Only the background poll is guarded; an explicit refresh always loads and
  // its newer ticket wins over a poll still on its way.
  assert.match(storeSrc, /return result\.ids;/);
  const add = storeSrc.slice(storeSrc.indexOf("const addRecords"), storeSrc.indexOf("const setStatus"));
  assert.match(add, /await refresh\(\);/);
  const status = storeSrc.slice(storeSrc.indexOf("const setStatus"), storeSrc.indexOf("const importRecords"));
  assert.match(status, /await refresh\(\);/);
  assert.match(storeSrc, /const ticket = \+\+generation\.current;/);
});
