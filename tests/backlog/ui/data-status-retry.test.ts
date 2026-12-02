// Written by Claude (big run, task fix-robustness-208, Nov 30, 2026).
// Finding robustness-208: "Retry loading" gave no sign it ran. There was no busy
// state, and a repeat failure set the same error string, so nothing on screen
// changed and the role="alert" region was not announced again.
// Fixtures are invented (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import DataStatus, {
  DataStatusView,
  runRetry,
  type RetryState,
} from "../../../src/components/DataStatus";
import { SessionUser } from "../../../src/components/SessionUser";

const ERROR = "Could not load records.";
const user = {
  id: "u-northfield-1",
  name: "Northfield Tester",
  email: "tester@northfield.example",
  role: "user" as const,
};

// The props object is built first so the child is not written as a
// `children:` key inside createElement (lint rule react/no-children-prop).
function inUser(child: ReactElement) {
  const props = { user, children: child };
  return createElement(SessionUser, props);
}

function view(state: RetryState, error: string | null = ERROR) {
  return renderToStaticMarkup(
    inUser(createElement(DataStatusView, { error, retry: () => {}, state })),
  );
}

test("[robustness-208] while a retry runs the button is disabled and says Retrying", () => {
  const html = view({ busy: true, triedAt: null });
  assert.match(html, /<button[^>]*disabled/);
  assert.match(html, /Retrying…/);
  assert.match(html, /aria-busy="true"/);
});

test("[robustness-208] after a failed retry the alert text changes and names the time", () => {
  const before = view({ busy: false, triedAt: null });
  const after = view({ busy: false, triedAt: new Date(1979, 4, 7, 10, 42) });
  assert.match(after, /Still not loading \(tried at 10:42\)/);
  const alertText = (h: string) => /role="alert">(.*?)<button/.exec(h)?.[1];
  assert.notEqual(alertText(after), alertText(before));
});

test("[robustness-208] runRetry marks busy first, then idle with the try time, also when retry throws", async () => {
  const at = new Date(1979, 0, 2, 9, 5);
  for (const retry of [
    () => Promise.resolve(),
    () => Promise.reject(new Error("Northfield server down, call 555-0142")),
  ]) {
    const seen: RetryState[] = [];
    let settle!: () => void;
    const gate = new Promise<void>((r) => (settle = r));
    const run = runRetry(
      async () => {
        await gate;
        await retry();
      },
      (s) => seen.push(s),
      () => at,
    );
    assert.deepEqual(seen, [{ busy: true, triedAt: null }]);
    settle();
    await run;
    assert.deepEqual(seen.at(-1), { busy: false, triedAt: at });
  }
});

test("[robustness-208] guard: a second click while busy does not start another retry", async () => {
  let calls = 0;
  let settle!: () => void;
  const gate = new Promise<void>((r) => (settle = r));
  const states: RetryState[] = [];
  const busy = { current: false };
  const first = runRetry(async () => { calls++; await gate; }, (s) => states.push(s), () => new Date(1979, 0, 1), busy);
  const second = runRetry(async () => { calls++; }, (s) => states.push(s), () => new Date(1979, 0, 1), busy);
  settle();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test("[robustness-208] guard: first render is unchanged (error text, enabled Retry loading, alert role)", () => {
  const html = renderToStaticMarkup(
    inUser(createElement(DataStatus, { error: ERROR, retry: () => {} })),
  );
  assert.match(html, /role="alert"/);
  assert.match(html, /Could not load records\./);
  assert.match(html, /Retry loading/);
  assert.doesNotMatch(html, /<button[^>]*disabled/);
  assert.doesNotMatch(html, /Still not loading/);
  assert.match(html, /Your reports only/);
});

test("[robustness-208] guard: no error means no alert and no button", () => {
  const html = renderToStaticMarkup(
    inUser(createElement(DataStatus, { error: null, retry: () => {} })),
  );
  assert.doesNotMatch(html, /role="alert"/);
  assert.doesNotMatch(html, /<button/);
});
