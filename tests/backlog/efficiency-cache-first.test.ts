// Written by Claude (big run, task fix-efficiency-103, Nov 30, 2026).
// Finding efficiency-103: a repeated question that the answer cache already
// holds still ran the keyword search over the whole library (and the search by
// meaning) before the cache was looked at. The cached answer must come back
// without any search work. Loopback stand-in model only, no key, no outside
// call; every text is invented (Northfield, 555-01xx).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG, catalogOf, type SourcePassage } from "../../src/lib/source-types";
import { memorySearch, standInEmbeddings } from "../../src/lib/assistant/semantic";
import type { Transport } from "../../src/lib/assistant/written-answer";
import { MOLD, full, point, upload } from "./_writer-fixtures";

// Counts every read of the Northfield passage's text: the keyword search,
// the search by meaning and the writer all read it.
let reads = 0;
function counted(id: string, text: string): SourcePassage {
  return {
    id,
    docId: "nf-mold",
    label: "page 2",
    get text() {
      reads++;
      return text;
    },
  };
}
const catalogWith = (text: string) =>
  catalogOf(
    [...BUILTIN_CATALOG.documents, upload("nf-mold", "Northfield Mold Response Procedure", "Adopted March 3, 1979")],
    [...BUILTIN_CATALOG.passages, counted("nf-mold-1", text)],
  );
const CATALOG = catalogWith(MOLD);

let replies: { status: number; text: string }[] = [];
let requests = 0;
let server: Server;
const saved: Record<string, string | undefined> = {};
const ENV = ["ASSISTANT_CLAUDE_API_KEY", "ASSISTANT_CLAUDE_BASE_URL", "ASSISTANT_CLAUDE_TIMEOUT_MS"];

before(async () => {
  server = createServer(async (request, response) => {
    for await (const chunk of request) void chunk;
    requests++;
    const reply = replies.shift() ?? { status: 500, text: "" };
    response.writeHead(reply.status, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify(
        reply.status === 200
          ? {
              id: "msg_test",
              type: "message",
              role: "assistant",
              model: "stand-in-model",
              content: [{ type: "text", text: reply.text }],
              stop_reason: "end_turn",
              stop_sequence: null,
              usage: { input_tokens: 100, output_tokens: 20 },
            }
          : { type: "error", error: { type: "api_error", message: "made-up failure" } },
      ),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  for (const name of ENV) saved[name] = process.env[name];
  process.env.ASSISTANT_CLAUDE_API_KEY = "test-key-not-real";
  process.env.ASSISTANT_CLAUDE_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.ASSISTANT_CLAUDE_TIMEOUT_MS = "5000";
});
after(async () => {
  for (const name of ENV)
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const REPORT = full(point("Report suspected mold to Facilities Services at 555-0142.", ["P1"]));
const CONTRACTOR = full(
  point("An area larger than 10 square feet is handled by a licensed contractor.", ["P1"], "Large areas"),
);

test("[efficiency-103] a cached answer comes back without running the keyword search again", async () => {
  const question = "How do I report mold, and how fast does Facilities inspect it?";
  replies = [{ status: 200, text: REPORT }];
  requests = 0;
  const first = await answerWithTrace(question, undefined, CATALOG, undefined, null);
  assert.notEqual(first.trace?.outcome, "cached");
  assert.equal(requests, 1);
  assert.ok(first.answer.evidence.some((e) => e.id === "nf-mold-1"));
  reads = 0;
  const second = await answerWithTrace(question, undefined, CATALOG, undefined, null);
  assert.equal(second.trace?.outcome, "cached");
  assert.equal(requests, 1, "the cached answer must not call the model");
  assert.deepEqual(second.answer, first.answer);
  assert.equal(second.retrieval, "keyword");
  assert.equal(reads, 0, "the cached answer must not search the library");
});

test("[efficiency-103] with search by meaning on, a cached answer runs neither search", async () => {
  const question = "Who handles mold larger than 10 square feet?";
  const inner = await memorySearch(standInEmbeddings([], 256, "stand-in-northfield"), CATALOG);
  let lookups = 0;
  const search = { ...inner, vectors: (c: typeof CATALOG) => (lookups++, inner.vectors(c)) };
  replies = [{ status: 200, text: CONTRACTOR }];
  requests = 0;
  const first = await answerWithTrace(question, undefined, CATALOG, undefined, search);
  assert.equal(first.retrieval, "hybrid");
  assert.notEqual(first.trace?.outcome, "cached");
  assert.equal(requests, 1);
  reads = 0;
  lookups = 0;
  const second = await answerWithTrace(question, undefined, CATALOG, undefined, search);
  assert.equal(second.trace?.outcome, "cached");
  assert.equal(second.retrieval, "hybrid");
  assert.deepEqual(second.answer, first.answer);
  assert.equal(requests, 1);
  assert.equal(lookups, 0, "the cached answer must not ask the search by meaning");
  assert.equal(reads, 0, "the cached answer must not search the library");
});

test("[efficiency-103 guard] an answer that fell back is not cached: the next ask reaches the model again", async () => {
  const question = "Do I disturb visible mold in Northfield Hall?";
  // One outage only: two in a row would pause the model (plat-12).
  replies = [{ status: 500, text: "" }, { status: 200, text: REPORT }];
  requests = 0;
  const first = await answerWithTrace(question, undefined, CATALOG, undefined, null);
  assert.notEqual(first.trace?.outcome, "cached");
  assert.match(first.answer.notice ?? "", /AI writing is unavailable right now/);
  const second = await answerWithTrace(question, undefined, CATALOG, undefined, null);
  assert.notEqual(second.trace?.outcome, "cached");
  assert.equal(requests, 2);
});

test("[efficiency-103 guard] another library version, or search by meaning turned on, is not served the old answer", async () => {
  const question = "How do I report mold, and how fast does Facilities inspect it?";
  // Same question as the first test, now cached for CATALOG with keywords only.
  const changed = catalogWith(MOLD.replace("555-0142", "555-0199"));
  replies = [{ status: 200, text: full(point("Report suspected mold to Facilities Services at 555-0199.", ["P1"])) }];
  requests = 0;
  const other = await answerWithTrace(question, undefined, changed, undefined, null);
  assert.notEqual(other.trace?.outcome, "cached");
  assert.equal(requests, 1);
  const search = await memorySearch(standInEmbeddings([], 256, "stand-in-northfield-2"), CATALOG);
  replies = [{ status: 200, text: REPORT }];
  const hybrid = await answerWithTrace(question, undefined, CATALOG, undefined, search);
  assert.notEqual(hybrid.trace?.outcome, "cached");
  assert.equal(requests, 2);
});

test("[efficiency-103 guard] a transport passed in by a caller always runs", async () => {
  let calls = 0;
  const transport: Transport = async () => {
    calls++;
    return { text: REPORT, model: "stand-in-model", inputTokens: 1, outputTokens: 1 };
  };
  const question = "How do I report mold, and how fast does Facilities inspect it?";
  await answerWithTrace(question, undefined, CATALOG, transport, null);
  await answerWithTrace(question, undefined, CATALOG, transport, null);
  assert.equal(calls, 2);
});
