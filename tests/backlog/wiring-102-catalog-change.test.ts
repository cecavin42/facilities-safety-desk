// wiring-102: when the library changes while a question is being answered, the
// answer is built again from the latest sources (answers-304, no second model
// call). For an emergency happening now that went to the model, that rebuild
// must still put the passage that gives 911 first, not the reporting guide,
// which has no 911 line, and must still say to contact emergency services.
// The repair is in answerWithLatestCatalog (src/lib/assistant/service.ts).
// Test first written by Claude (fix-wiring-102, Nov 30, 2026); re-fitted on the
// final code and extended by Claude (night of Nov 30, 2026).
//
// Nothing leaves this computer: the database is a stand-in object (no
// connection is ever made), the sign-in session is stood in, and the model is a
// small server on 127.0.0.1 that always fails, so the fallback rules run.
// Fixtures are invented: Northfield College, 555-01xx numbers.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { POST as ask } from "../../src/app/api/ask/route";
import { auth } from "../../src/lib/auth";
import { createPool } from "../../src/lib/db/pool";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import { EMERGENCY as EMERGENCY_SENTENCE } from "../../src/lib/assistant/answer";

const upload = (id: string, title: string) => ({
  id,
  title,
  owner: "Northfield College (fictional)",
  dated: "",
  url: "https://example.invalid/" + id,
  credit: "Fictional text for tests.",
  origin: "upload",
  scope: "Fictional college policy",
});
const NUMBERS = {
  id: "numbers",
  docId: "report",
  label: "page 29",
  text: "Important numbers for Northfield College. Emergency: 911. Campus Safety, day and night: 555-0100. Facilities, for a leak or a power cut: 555-0142.",
};
const FILLER = Array.from({ length: 12 }, (_, i) => ({
  id: `filler-${i}`,
  docId: "report",
  label: `page ${i + 40}`,
  text: `Section ${i + 1} of the report lists the building hours of Example Hall for the term and the days the front desk is closed for the holidays in 1979.`,
}));
const DOCUMENTS = [...BUILTIN_CATALOG.documents, upload("report", "Northfield Annual Safety Report")];
const PASSAGES = [...BUILTIN_CATALOG.passages, NUMBERS, ...FILLER];

// The rows activeCatalog() reads; "report" is at version 1 or 2.
const rows = (reportVersion: number) =>
  DOCUMENTS.map((d) => ({
    id: `${d.id}-v${d.id === "report" ? reportVersion : 1}`,
    document_id: d.id,
    title: d.title,
    publisher: d.owner,
    revision: "1979",
    version: d.id === "report" ? reportVersion : 1,
    source_url: d.url,
    credit: d.credit,
    origin: d.origin,
    scope: d.scope,
    // Version 2 can also take the page of numbers away (dropNumbers).
    passages: PASSAGES.filter(
      (p) => p.docId === d.id && !(dropNumbers && reportVersion === 2 && p.id === "numbers"),
    ),
  }));

let catalogReads = 0;
let changeAfterFirstRead = false;
let dropNumbers = false;
let modelCalls = 0;
let server: Server;
const saved: Record<string, string | undefined> = {};
const ENV = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "ASSISTANT_CLAUDE_API_KEY",
  "ASSISTANT_CLAUDE_BASE_URL",
  "ASSISTANT_EMBEDDINGS_API_KEY",
  "ASSISTANT_EMBEDDINGS_OLLAMA_MODEL",
  "ASSISTANT_OLLAMA_MODEL",
];

before(async () => {
  for (const k of ENV) saved[k] = process.env[k];
  server = createServer((req, res) => {
    modelCalls++;
    req.resume();
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "stand-in failure" } }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.BETTER_AUTH_SECRET = "test-only-secret-for-wiring-102-00000000";
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:3996";
  process.env.ASSISTANT_CLAUDE_API_KEY = "test-only-key";
  process.env.ASSISTANT_CLAUDE_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;
  delete process.env.ASSISTANT_EMBEDDINGS_OLLAMA_MODEL;
  delete process.env.ASSISTANT_OLLAMA_MODEL;
  // A pool that never connects (nothing listens on port 1); every query the
  // route makes is answered here.
  const real = createPool("postgresql://none:none@127.0.0.1:1/none");
  const query = async (text: string) => {
    // The hourly question limit counts and reserves in one transaction
    // (gate-18): this stand-in has room, so the question gets a hold.
    if (/INSERT INTO question_holds/.test(text))
      return { rows: [{ n: 0, hold: "hold-northfield-1" }] };
    if (/FROM "user" u JOIN "session"/.test(text))
      return { rows: [{ id: "employee-1", name: "Test Employee", email: "employee-1@northfield.example", role: "user", banned: false, twoFactorEnabled: false, mfa_verified: false }] };
    if (/FROM source_versions WHERE state='active'/.test(text)) {
      // activeCatalog reads the ids first, then the rows only when they
      // changed: one library read is the id query.
      if (/^SELECT id,xmin::text AS row FROM/.test(text)) catalogReads++;
      return { rows: rows(changeAfterFirstRead && catalogReads > 1 ? 2 : 1) };
    }
    return { rows: [] };
  };
  // A transaction takes a client from the pool: it gets the same answers.
  const stand = Object.assign(Object.create(real), {
    query,
    connect: async () => ({ query, release() {} }),
  });
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = stand;
  (auth().api as unknown as { getSession: () => Promise<unknown> }).getSession = async () => ({
    user: { id: "employee-1" },
    session: { id: "s-employee-1", createdAt: new Date() },
  });
});

after(async () => {
  for (const k of ENV)
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const EMERGENCY =
  "My coworker collapsed and is not breathing, we are taking him to the hospital. Do we have to report it?";

async function askOnce(question: string, change: boolean, drop = false) {
  catalogReads = 0;
  modelCalls = 0;
  changeAfterFirstRead = change;
  dropNumbers = drop;
  const r = await ask(
    new Request("http://127.0.0.1:3996/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "fsa.session_token=t" },
      body: JSON.stringify({ question }),
    }),
  );
  assert.equal(r.status, 200);
  return (await r.json()) as {
    method: string;
    message: string;
    notice?: string;
    evidence: { id: string }[];
    sections: { id: string }[];
  };
}

test("[wiring-102] the library changes mid-question: an emergency still gets the passage that gives 911 first, not the guide alone", async () => {
  const body = await askOnce(EMERGENCY, true);
  assert.equal(catalogReads, 2);
  assert.match(body.notice ?? "", /source collection changed/);
  assert.notEqual(body.method, "source-guide", "the reporting guide (no 911 line) was given instead of the emergency passages");
  assert.equal(body.evidence[0]?.id, "numbers", `first passage: ${body.evidence.map((e) => e.id).join(", ")}`);
  assert.equal(modelCalls, 1, "the rebuild called the model a second time");
  assert.ok(body.message.includes(EMERGENCY_SENTENCE), "the emergency sentence is missing");
});

test("[wiring-102 guard] the library does not change: the same emergency answer, one model call, no change notice", async () => {
  const body = await askOnce(EMERGENCY, false);
  assert.equal(catalogReads, 2);
  assert.equal(modelCalls, 1);
  assert.doesNotMatch(body.notice ?? "", /source collection changed/);
  assert.equal(body.evidence[0]?.id, "numbers");
});

test("[wiring-102 guard] an emergency that is over keeps its prepared guide when the library changes", async () => {
  const body = await askOnce("A worker collapsed and was hospitalized. How soon do we have to report it?", true);
  assert.equal(body.method, "source-guide");
  assert.ok(body.sections.some((s) => s.id === "hospital"), body.sections.map((s) => s.id).join(", "));
  assert.match(body.notice ?? "", /source collection changed/);
});

test("[wiring-102 guard] the library change takes the 911 page away: the answer still says to contact emergency services", async () => {
  const body = await askOnce(EMERGENCY, true, true);
  assert.match(body.notice ?? "", /source collection changed/);
  assert.ok(!body.evidence.some((e) => e.id === "numbers"), "a passage that is no longer active was shown");
  assert.ok(body.message.includes(EMERGENCY_SENTENCE), "the emergency sentence is missing");
  // Two failed calls in a row pause the model for a minute, so this third
  // question may not reach it at all; it never reaches it twice.
  assert.ok(modelCalls <= 1, "the rebuild called the model a second time");
});
