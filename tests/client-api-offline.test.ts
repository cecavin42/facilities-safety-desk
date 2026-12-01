// robustness-203: a lost connection must give a plain sentence, and a failed
// save must say it may not have reached the server. Invented fixtures only.
import test from "node:test";
import assert from "node:assert/strict";
import { api, NO_ANSWER } from "../src/lib/client-api";

async function withFetch(fake: typeof fetch, run: () => Promise<void>) {
  const original = global.fetch;
  global.fetch = fake;
  try {
    await run();
  } finally {
    global.fetch = original;
  }
}

const offline = (async () => {
  throw new TypeError("Failed to fetch");
}) as typeof fetch;

test("robustness-203: a failed save says it may not have been saved, not the raw browser text", async () => {
  await withFetch(offline, async () => {
    await assert.rejects(
      api("/api/records/northfield-1", {
        method: "POST",
        body: JSON.stringify({ site: "Northfield", phone: "555-0142", year: 1979 }),
      }),
      (e: Error) => {
        assert.doesNotMatch(e.message, /Failed to fetch|TypeError/);
        assert.match(e.message, /could not reach the server/i);
        assert.match(e.message, /may not have been saved/i);
        assert.match(e.message, /reload/i);
        return true;
      },
    );
  });
});

test("robustness-203: a failed load gives a plain offline sentence without save wording", async () => {
  await withFetch(offline, async () => {
    await assert.rejects(api("/api/data"), (e: Error) => {
      assert.doesNotMatch(e.message, /Failed to fetch|TypeError/);
      assert.match(e.message, /could not reach the server/i);
      assert.doesNotMatch(e.message, /saved/i);
      return true;
    });
  });
});

test("robustness-203: a 502 HTML page gives a plain message, not a SyntaxError", async () => {
  await withFetch(
    (async () =>
      new Response("<html><body>502 Bad Gateway Northfield proxy</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch,
    async () => {
      await assert.rejects(api("/api/data"), (e: Error) => {
        assert.ok(!(e instanceof SyntaxError));
        // Re-fit: ux-501 (already merged) names a 502 page with NO_ANSWER.
        assert.equal(e.message, NO_ANSWER);
        return true;
      });
    },
  );
});

test("robustness-203 guard: an abort still comes through as an abort", async () => {
  await withFetch(
    (async () => {
      throw new DOMException("The operation was aborted.", "AbortError");
    }) as typeof fetch,
    async () => {
      await assert.rejects(api("/api/data"), (e: Error) => e.name === "AbortError");
    },
  );
});

test("robustness-203 guard: server error text and good replies are unchanged", async () => {
  await withFetch(
    (async () => Response.json({ error: "Northfield record is locked." }, { status: 409 })) as typeof fetch,
    async () => {
      await assert.rejects(api("/api/records/northfield-1", { method: "POST" }), /Northfield record is locked\./);
    },
  );
  await withFetch(
    (async () => Response.json({ records: [{ id: "northfield-1", year: 1979 }], questions: [] })) as typeof fetch,
    async () => {
      const data = await api<{ records: { id: string }[] }>("/api/data");
      assert.equal(data.records[0].id, "northfield-1");
    },
  );
});

test("robustness-203: a 401 without a JSON body still sends the person to sign-in", async () => {
  const g = globalThis as unknown as { window?: unknown };
  const hadWindow = "window" in g;
  const previous = g.window;
  let target = "";
  g.window = { location: { replace: (to: string) => (target = to) } };
  try {
    await withFetch(
      (async () => new Response("Unauthorized", { status: 401 })) as typeof fetch,
      async () => {
        await assert.rejects(api("/api/data"), /Your session has ended/);
      },
    );
    assert.equal(target, "/sign-in");
  } finally {
    if (hadWindow) g.window = previous;
    else delete g.window;
  }
});
