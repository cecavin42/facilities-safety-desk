// Backlog row gate-22, finding wiring-304. Written by Claude (Nov 30, 2026).
// The upload route's own limit (5.1 MB) sat above the host's 4.5 MB body
// limit, so a file of about 4.5 to 5.1 MB was refused by the host with its own
// page, and the Source library page ran r.json() on it and showed the parser's
// words. These tests use invented files (Northfield, 1979); no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as client from "../../../src/lib/client-api";

const root = path.join(__dirname, "..", "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");
const parserWords = /Unexpected token|is not valid JSON|JSON\.parse|Unexpected end of JSON/i;
const FOUR_MB = /up to 4 MB/;

type Upload = (url: string, form: FormData) => Promise<{ id: string }>;
const sendUpload = (client as Record<string, unknown>).sendUpload as Upload | undefined;

function formWith(bytes: number) {
  const form = new FormData();
  form.set("title", "Northfield Boiler Manual 1979");
  form.set("file", new File([new Uint8Array(bytes)], "northfield-manual.pdf", { type: "application/pdf" }));
  return form;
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

test("[gate-22] the route's own limit stays below the host's 4.5 MB body limit (source check)", () => {
  const route = read("src", "app", "api", "sources", "upload", "route.ts").replace(/_/g, "");
  const limit = Number(route.match(/const limit = (\d+);/)?.[1]);
  assert.ok(Number.isFinite(limit), "no limit found in the upload route");
  assert.ok(limit < 4_500_000, `the route's limit ${limit} is above the host's 4.5 MB`);
  // Guard: a 4 MB file plus the form's text fields still fits.
  assert.ok(limit >= 4_200_000, `the route's limit ${limit} leaves no room for a 4 MB file`);
});

test("[gate-22] a file over 4 MB is refused on the page before it is sent", async () => {
  assert.equal(typeof sendUpload, "function", "client-api has no sendUpload helper");
  let sent = false;
  await withFetch(
    async () => {
      sent = true;
      return Response.json({ id: "nf-1" });
    },
    async () => {
      await assert.rejects(sendUpload!("/api/sources/upload", formWith(4_800_000)), FOUR_MB);
    },
  );
  assert.equal(sent, false, "the oversized file was sent anyway");
});

test("[gate-22] the host's own 413 page is told as the 4 MB message, not the parser's words", async () => {
  assert.equal(typeof sendUpload, "function", "client-api has no sendUpload helper");
  await withFetch(
    async () => new Response("Request Entity Too Large", { status: 413 }),
    async () => {
      await assert.rejects(sendUpload!("/api/sources/upload", formWith(1_000)), (error: Error) => {
        assert.doesNotMatch(error.message, parserWords);
        assert.match(error.message, FOUR_MB);
        return true;
      });
    },
  );
});

test("[gate-22] another page that is not the app's own is told in plain words", async () => {
  assert.equal(typeof sendUpload, "function", "client-api has no sendUpload helper");
  await withFetch(
    async () => new Response("<!DOCTYPE html><html><body>An error occurred</body></html>", { status: 504 }),
    async () => {
      await assert.rejects(sendUpload!("/api/sources/upload", formWith(1_000)), (error: Error) => {
        assert.doesNotMatch(error.message, parserWords);
        assert.doesNotMatch(error.message, FOUR_MB);
        return true;
      });
    },
  );
});

test("[guard] the app's own refusal and a good upload are passed through unchanged", async () => {
  assert.equal(typeof sendUpload, "function", "client-api has no sendUpload helper");
  await withFetch(
    async () => Response.json({ error: "Choose a nonempty file up to 4 MB." }, { status: 400 }),
    async () => {
      await assert.rejects(sendUpload!("/api/sources/upload", formWith(0)), /^Error: Choose a nonempty file up to 4 MB\.$/);
    },
  );
  let body: unknown;
  await withFetch(
    async (_url, init) => {
      body = init?.body;
      return Response.json({ id: "nf-1979" });
    },
    async () => {
      const form = formWith(4_000_000);
      const data = await sendUpload!("/api/sources/upload", form);
      assert.equal(data.id, "nf-1979");
      assert.equal(body, form, "a file of exactly 4 MB is sent as the form");
    },
  );
});

test("[guard] the page sends uploads through the helper, the server keeps its 4 MB check (source check)", () => {
  const page = read("src", "app", "(workspace)", "sources", "page.tsx");
  assert.match(page, /await sendUpload\b/, "the page does not use the helper");
  assert.doesNotMatch(page, /await r\.json\(\)/, "the page still parses the reply itself");
  const sources = read("src", "lib", "sources.ts");
  assert.match(sources, /file\.size > 4_000_000/);
});
