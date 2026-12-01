import test from "node:test";
import assert from "node:assert/strict";
import {
  api,
  API_TIMEOUT_MESSAGE,
  API_TIMEOUT_MS,
  NO_ANSWER,
  NO_CONNECTION,
  NOT_THE_APP,
  TOO_LARGE,
} from "../src/lib/client-api";

// Replaces fetch for one test and puts it back afterwards.
async function withFetch(fake: typeof fetch, run: () => Promise<void>) {
  const original = global.fetch;
  global.fetch = fake;
  try {
    await run();
  } finally {
    global.fetch = original;
  }
}

// A stand-in window that records where the page was sent.
async function withWindow(run: (sentTo: string[]) => Promise<void>) {
  const g = globalThis as { window?: unknown };
  const original = g.window;
  const sentTo: string[] = [];
  g.window = { location: { replace: (to: string) => sentTo.push(to) } };
  try {
    await run(sentTo);
  } finally {
    g.window = original;
  }
}

const NORTHFIELD = "/api/records?site=Northfield";

function notParserText(error: unknown) {
  assert.ok(error instanceof Error);
  assert.doesNotMatch(error.message, /JSON|Unexpected|Cannot read/);
  return true;
}

test("invalid authenticator codes remain on the challenge and show the server error", async () => {
  await withFetch(
    async () =>
      Response.json(
        { code: "INVALID_CODE", message: "Invalid verification code" },
        { status: 401 },
      ),
    async () => {
      // There is deliberately no window: a redirect would fail this assertion.
      await assert.rejects(
        api(
          "/api/auth/two-factor/verify-totp",
          { method: "POST" },
          { redirectOnUnauthorized: false },
        ),
        /Invalid verification code/,
      );
    },
  );
});

test("robustness-201: an HTML 502 from the host is said in plain words", async () => {
  await withFetch(
    async () =>
      new Response("<html><body>Bad gateway</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    async () => {
      await assert.rejects(api(NORTHFIELD), (e) => notParserText(e) && (e as Error).message === NO_ANSWER);
    },
  );
});

test("robustness-201: a plain-text 413 is named as too large", async () => {
  await withFetch(
    async () => new Response("Request Entity Too Large", { status: 413 }),
    async () => {
      await assert.rejects(api(NORTHFIELD, { method: "POST" }), (e) => notParserText(e) && (e as Error).message === TOO_LARGE);
    },
  );
});

test("robustness-201: an HTML 401 still sends the person to sign in", async () => {
  await withWindow(async (sentTo) => {
    await withFetch(
      async () => new Response("<html>Unauthorized</html>", { status: 401 }),
      async () => {
        await assert.rejects(api(NORTHFIELD), /Your session has ended/);
      },
    );
    assert.deepEqual(sentTo, ["/sign-in"]);
  });
});

test("robustness-201: an empty 204 and a null 500 give a plain message", async () => {
  await withFetch(
    async () => new Response(null, { status: 204 }),
    async () => {
      await assert.rejects(api(NORTHFIELD), (e) => notParserText(e) && (e as Error).message === NOT_THE_APP);
    },
  );
  await withFetch(
    async () => new Response("null", { status: 500 }),
    async () => {
      await assert.rejects(api(NORTHFIELD), (e) => notParserText(e) && (e as Error).message === NOT_THE_APP);
    },
  );
});

test("gate-22: no connection is said in plain words; a cancelled request stays a cancellation", async () => {
  await withFetch(
    async () => {
      throw new TypeError("Failed to fetch");
    },
    async () => {
      await assert.rejects(api(NORTHFIELD), (e) => notParserText(e) && (e as Error).message === NO_CONNECTION);
    },
  );
  const controller = new AbortController();
  controller.abort();
  await withFetch(
    async () => {
      throw new DOMException("The operation was aborted.", "AbortError");
    },
    async () => {
      await assert.rejects(api(NORTHFIELD, { signal: controller.signal }), { name: "AbortError" });
    },
  );
});

test("guard: a JSON 401 still redirects, a JSON error still shows its text, JSON data still returns", async () => {
  await withWindow(async (sentTo) => {
    await withFetch(
      async () => Response.json({ error: "Unauthorized" }, { status: 401 }),
      async () => {
        await assert.rejects(api(NORTHFIELD), /Your session has ended/);
      },
    );
    assert.deepEqual(sentTo, ["/sign-in"]);
  });
  await withFetch(
    async () => Response.json({ error: "Northfield record not found" }, { status: 404 }),
    async () => {
      await assert.rejects(api(NORTHFIELD), /^Error: Northfield record not found$/);
    },
  );
  await withFetch(
    async () => Response.json({ items: [] }, { status: 400 }),
    async () => {
      await assert.rejects(api(NORTHFIELD), /The request could not be completed\./);
    },
  );
  await withFetch(
    async () => Response.json({ site: "Northfield", phone: "555-0142", built: 1979 }),
    async () => {
      assert.deepEqual(await api(NORTHFIELD), { site: "Northfield", phone: "555-0142", built: 1979 });
    },
  );
});

// robustness-202: a server that accepts the request and never answers.
function hungFetch(seen: { signal?: AbortSignal | null }[]) {
  return ((_url: unknown, init?: RequestInit) => {
    seen.push({ signal: init?.signal });
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(init.signal?.reason),
      );
    });
  }) as typeof fetch;
}

test("a hung reply ends with a plain timeout message instead of staying pending", async () => {
  const original = global.fetch;
  try {
    const seen: { signal?: AbortSignal | null }[] = [];
    global.fetch = hungFetch(seen);
    const started = Date.now();
    await assert.rejects(
      api("/api/records", {
        method: "POST",
        body: JSON.stringify({ records: [{ location: "Northfield Hall 1979" }] }),
      }, { timeoutMs: 50 }),
      (e: Error) => e.message === API_TIMEOUT_MESSAGE,
    );
    assert.ok(Date.now() - started < 2000);
    assert.ok(seen[0]?.signal, "fetch must receive an AbortSignal");
  } finally {
    global.fetch = original;
  }
});

test("the default limit sits above the slowest server route (60 s)", () => {
  assert.ok(API_TIMEOUT_MS > 60_000);
});

test("a caller's own abort keeps its own error, not the timeout message", async () => {
  const original = global.fetch;
  try {
    global.fetch = hungFetch([]);
    const controller = new AbortController();
    const pending = api("/api/data", { signal: controller.signal });
    controller.abort(new Error("Northfield caller cancelled"));
    await assert.rejects(pending, /Northfield caller cancelled/);
  } finally {
    global.fetch = original;
  }
});

test("a normal reply still returns data and server errors still pass through", async () => {
  const original = global.fetch;
  try {
    global.fetch = async () =>
      Response.json({ records: [{ phone: "555-0142" }], questions: [] });
    const data = await api<{ records: { phone: string }[] }>("/api/data");
    assert.equal(data.records[0].phone, "555-0142");
    global.fetch = async () =>
      Response.json({ error: "Northfield record is locked" }, { status: 409 });
    await assert.rejects(api("/api/data"), /Northfield record is locked/);
  } finally {
    global.fetch = original;
  }
});

// ux-501: a proxy, platform timeout or crash page answers with HTML or plain
// text. The person must read a plain message, never JSON parser text.
async function withFetchAndWindow(
  response: () => Response,
  run: (replaced: string[]) => Promise<void>,
) {
  const originalFetch = global.fetch;
  const g = globalThis as { window?: unknown };
  const originalWindow = g.window;
  const replaced: string[] = [];
  try {
    global.fetch = async () => response();
    g.window = { location: { replace: (to: string) => replaced.push(to) } };
    await run(replaced);
  } finally {
    global.fetch = originalFetch;
    if (originalWindow === undefined) delete g.window;
    else g.window = originalWindow;
  }
}

const notParserText501 = (error: unknown) => {
  assert.ok(error instanceof Error);
  assert.doesNotMatch(error.message, /JSON|Unexpected token|<!DOCTYPE/i);
  return true;
};

test("ux-501: a 502 HTML page shows a plain retry message, not parser text", async () => {
  await withFetchAndWindow(
    () =>
      new Response("<!DOCTYPE html><html><body>Northfield gateway 1979</body></html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    async (replaced) => {
      await assert.rejects(api("/api/x"), (error: unknown) => {
        notParserText501(error);
        // api() names a 502 with the merged plain message (robustness-201).
        assert.equal((error as Error).message, NO_ANSWER);
        return true;
      });
      assert.deepEqual(replaced, []);
    },
  );
});

test("ux-501: a 500 plain-text body shows a plain message", async () => {
  await withFetchAndWindow(
    () => new Response("Internal Server Error", { status: 500 }),
    async () => {
      await assert.rejects(api("/api/x"), notParserText501);
    },
  );
});

test("ux-501: a 401 with a non-JSON body still sends the person to sign-in", async () => {
  await withFetchAndWindow(
    () => new Response("Unauthorized", { status: 401 }),
    async (replaced) => {
      await assert.rejects(api("/api/x"), /session has ended/);
      assert.deepEqual(replaced, ["/sign-in"]);
    },
  );
});

test("ux-501 guard: a JSON error message from the server is still shown", async () => {
  await withFetchAndWindow(
    () => Response.json({ error: "Northfield record is locked" }, { status: 409 }),
    async (replaced) => {
      await assert.rejects(api("/api/x"), /Northfield record is locked/);
      assert.deepEqual(replaced, []);
    },
  );
});

test("ux-501 guard: a JSON 401 still redirects and a JSON success still returns data", async () => {
  await withFetchAndWindow(
    () => Response.json({ error: "no session" }, { status: 401 }),
    async (replaced) => {
      await assert.rejects(api("/api/x"), /session has ended/);
      assert.deepEqual(replaced, ["/sign-in"]);
    },
  );
  await withFetchAndWindow(
    () => Response.json({ phone: "555-0142", year: 1979 }),
    async () => {
      assert.deepEqual(await api("/api/x"), { phone: "555-0142", year: 1979 });
    },
  );
});

test("ux-501: the recovery screen reads errors through the same safe reader", async () => {
  const { readJsonBody, errorMessage } = await import("../src/lib/client-api");
  const html = new Response("<!DOCTYPE html>", { status: 504 });
  const data = await readJsonBody(html);
  assert.equal(data, null);
  const message = errorMessage(html.status, data, "Recovery failed.");
  notParserText501(new Error(message));
  assert.match(message, /unavailable/i);
  const json = Response.json({ error: "Link expired" }, { status: 400 });
  assert.equal(errorMessage(400, await readJsonBody(json), "Recovery failed."), "Link expired");
  const fs = await import("node:fs");
  const page = fs.readFileSync(new URL("../src/app/recover/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /\.json\(\)/, "recover page must not call response.json() directly");
  assert.match(page, /readJsonBody/);
});
