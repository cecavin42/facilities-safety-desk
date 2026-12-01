// Written by Claude (fix-robustness-204, Nov 30, 2026). Finding robustness-204.
// One failed 15-second background refresh must not hide the register that was
// already on screen. A failed first load and an ended session still clear it.
// Fixtures are invented (Northfield). Untested in a browser: this checks the
// decision the hook makes and the hook's source, not a rendered page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { refreshFailure } from "../../../src/lib/store";
import { SessionEndedError } from "../../../src/lib/client-api";

const storeSrc = readFileSync(
  path.join(__dirname, "..", "..", "..", "src", "lib", "store.ts"),
  "utf8",
);
const loadedAt = new Date(1979, 4, 14, 10, 42);

test("a failed background refresh after a good load keeps the data on screen", () => {
  const failure = refreshFailure(
    loadedAt,
    new Error("Northfield server did not answer (502)."),
  );
  assert.equal(failure.keepData, true);
  assert.match(failure.error, /the latest refresh failed/);
  assert.match(failure.error, /Northfield server did not answer \(502\)\./);
  assert.match(failure.error, /^Showing records from /);
});

test("guard: a failed first load still clears and shows the plain error", () => {
  const failure = refreshFailure(null, new Error("Northfield offline."));
  assert.deepEqual(failure, { keepData: false, error: "Northfield offline." });
  assert.deepEqual(refreshFailure(null, "not an Error"), {
    keepData: false,
    error: "Could not load records.",
  });
});

test("guard: an ended session (401) clears the data even after a good load", () => {
  const failure = refreshFailure(
    loadedAt,
    new SessionEndedError("Your session has ended. Sign in again."),
  );
  assert.equal(failure.keepData, false);
  assert.equal(failure.error, "Your session has ended. Sign in again.");
});

test("the hook's catch branch clears data only when refreshFailure says so", () => {
  const catchBranch = storeSrc.slice(
    storeSrc.indexOf("} catch (e) {"),
    storeSrc.indexOf("useEffect("),
  );
  assert.match(catchBranch, /refreshFailure\(lastLoadedAt\.current, e\)/);
  assert.match(catchBranch, /if \(!failure\.keepData\) clearData\(\);/);
  assert.doesNotMatch(catchBranch, /setReady\(false\)/);
  assert.match(storeSrc, /lastLoadedAt\.current = new Date\(\)/);
});

test("guard: the 15-second poll and the focus refresh are still there", () => {
  // The poll moved into startBackgroundRefresh (data-hidden-tab), where the
  // handler is named tick.
  assert.match(storeSrc, /setInterval\(tick, 15000\)/);
  assert.match(storeSrc, /addEventListener\("focus", tick\)/);
});

test("guard: a sign-out in another tab still clears the data and goes to sign-in", () => {
  const logout = storeSrc.slice(
    storeSrc.indexOf("const logout"),
    // "const interval" now sits above, in startBackgroundRefresh.
    storeSrc.indexOf('window.addEventListener("storage", logout)'),
  );
  assert.match(logout, /clearData\(\);\s*window\.location\.replace\("\/sign-in"\)/);
  const clear = storeSrc.slice(
    storeSrc.indexOf("const clearData"),
    storeSrc.indexOf("const refresh"),
  );
  assert.match(clear, /setData\(\{ records: \[\], questions: \[\] \}\)/);
  assert.match(clear, /setReady\(false\)/);
});
