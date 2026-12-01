// Written by Claude (big run, task fix-database-405, Nov 30, 2026). Finding: database-405.
// When another manager changed a report first, the server answers 409 to a status
// change. The register must then load the newest version, so the next try sends the
// current updatedAt instead of the stale one again (until now it waited for the 15 s poll).
// Invented fixtures only (Northfield, 1979).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useAppData } from "../../../src/lib/store";

type Hook = ReturnType<typeof useAppData>;
type Call = { url: string; method: string; body?: string };

function captureHook(): Hook {
  let hook: Hook | undefined;
  function Probe() {
    hook = useAppData();
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  assert.ok(hook);
  return hook;
}

const conflictMessage = "The report changed or is unavailable. Refresh before trying again.";
const northfieldData = {
  records: [{ id: "nf-1979-01", status: "In review", updatedAt: "1979-03-02T10:00:00.000Z" }],
  questions: [],
};

function stubFetch(patch: { status: number; body: unknown }, data: { status: number; body: unknown }) {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: typeof init?.body === "string" ? init.body : undefined });
    const answer = method === "PATCH" ? patch : data;
    return new Response(JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = original) };
}

test("[database-405] after a 409 conflict the register is reloaded, so the next try can carry the new version", async () => {
  const hook = captureHook();
  const net = stubFetch({ status: 409, body: { error: conflictMessage } }, { status: 200, body: northfieldData });
  try {
    await assert.rejects(hook.setStatus("nf-1979-01", "Closed" as never), { message: conflictMessage });
    assert.equal(net.calls[0]?.method, "PATCH");
    assert.ok(
      net.calls.slice(1).some((c) => c.method === "GET" && c.url === "/api/data"),
      "no reload of /api/data after the conflict: the cached (stale) version stays until the 15 s poll",
    );
  } finally {
    net.restore();
  }
});

test("[database-405] guard: the conflict message still reaches the page unchanged", async () => {
  const hook = captureHook();
  const net = stubFetch({ status: 409, body: { error: conflictMessage } }, { status: 500, body: { error: "down" } });
  try {
    // Even when the reload itself fails, the manager sees the conflict, not the reload error.
    await assert.rejects(hook.setStatus("nf-1979-01", "Closed" as never), { message: conflictMessage });
  } finally {
    net.restore();
  }
});

test("[database-405] guard: a successful status change still sends one PATCH and then reloads once", async () => {
  const hook = captureHook();
  const net = stubFetch({ status: 200, body: { ok: true } }, { status: 200, body: northfieldData });
  try {
    await hook.setStatus("nf-1979-01", "Closed" as never);
    assert.deepEqual(
      net.calls.map((c) => `${c.method} ${c.url}`),
      ["PATCH /api/records/nf-1979-01", "GET /api/data"],
    );
    assert.match(net.calls[0]!.body ?? "", /"status":"Closed"/);
  } finally {
    net.restore();
  }
});
