// database-505 (backlog source-14): a correction to a bundled regulation must
// reach a database that already holds it. Before the fix, seedSources inserted
// version 1 with ON CONFLICT DO NOTHING, so a changed passage was dropped
// without a word. Runs on a throw-away PostgreSQL (embedded-postgres) with an
// invented Northfield document; no real regulation text, no model key.
// Written by Claude (fix-database-505, Nov 30, 2026).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";
import { migrate, seedSources } from "../scripts/database";
import type { DOCUMENTS, PASSAGES } from "../src/lib/assistant/topics";

type Doc = (typeof DOCUMENTS)[number];
type Passage = (typeof PASSAGES)[number];

const DOC_ID = "nf-1979-dock";
const documents = [
  {
    id: DOC_ID,
    title: "Northfield Dock Rule 1979",
    owner: "Northfield Safety Office (invented)",
    dated: "1979",
    url: "https://northfield.example/dock-1979",
    credit: "Invented test fixture.",
  },
] as unknown as Doc[];
const original = [
  { id: "nf-1979-dock-1", docId: DOC_ID, label: "page 1", text: "Call the Northfield dock desk at 555-0142 before moving a truck." },
  { id: "nf-1979-dock-2", docId: DOC_ID, label: "page 2", text: "Inspect every truck at the start of each shift." },
] as unknown as Passage[];
const corrected = [
  original[0],
  { ...original[1], text: "Inspect every truck at the start of each shift and after each repair." },
  { id: "nf-1979-dock-3", docId: DOC_ID, label: "page 3", text: "Report defects to 555-0177 the same day." },
] as unknown as Passage[];

let server: EmbeddedPostgres;
let pool: Pool;
const dir = path.resolve(`.test-db/bundled-seed-${randomUUID()}`);

before(async () => {
  const socket = createServer();
  await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  if (!address || typeof address === "string") throw new Error("No local port");
  const port = address.port;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  server = new EmbeddedPostgres({
    databaseDir: dir, user: "postgres", password: "test-only", port, persistent: false,
    postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
  });
  await server.initialise();
  await server.start();
  pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${port}/postgres`);
  await migrate(pool);
}, { timeout: 120_000 });

// persistent: false lets embedded-postgres remove the data folder on stop.
after(async () => {
  await pool?.end().catch(() => {});
  await server?.stop().catch(() => {});
});

async function versions() {
  const { rows } = await pool.query(
    "SELECT version,state,origin,passages FROM source_versions WHERE document_id=$1 ORDER BY version",
    [DOC_ID],
  );
  return rows.map((r) => ({
    version: Number(r.version),
    state: r.state as string,
    origin: r.origin as string,
    text: JSON.stringify(r.passages),
  }));
}

async function quietly<T>(work: () => Promise<T>) {
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => void warnings.push(args.join(" "));
  try {
    await work();
  } finally {
    console.warn = warn;
  }
  return warnings;
}

test("[guard] a first seed stores the bundled document as active version 1, and a rerun adds nothing", async () => {
  await seedSources(pool, documents, original);
  await seedSources(pool, documents, original);
  const rows = await versions();
  assert.deepEqual(rows.map((r) => [r.version, r.state, r.origin]), [[1, "active", "bundled"]]);
  assert.match(rows[0].text, /start of each shift\./);
});

test("a corrected bundled passage reaches the database as a draft for review", async () => {
  const warnings = await quietly(() => seedSources(pool, documents, corrected));
  const rows = await versions();
  assert.deepEqual(
    rows.map((r) => [r.version, r.state, r.origin]),
    [[1, "active", "bundled"], [2, "draft", "bundled"]],
    "the corrected bundled text was dropped (or replaced the reviewed version)",
  );
  assert.match(rows[1].text, /after each repair/);
  assert.match(rows[1].text, /nf-1979-dock-3/);
  assert.ok(
    warnings.some((w) => w.includes("Northfield Dock Rule 1979") && /draft version 2/.test(w)),
    "the build log does not say that the bundled text changed",
  );
});

test("[guard] the reviewed active version keeps its text, and the same correction twice adds nothing more", async () => {
  const warnings = await quietly(() => seedSources(pool, documents, corrected));
  const rows = await versions();
  assert.equal(rows.length, 2);
  const active = rows.filter((r) => r.state === "active");
  assert.equal(active.length, 1);
  assert.equal(active[0].version, 1);
  assert.doesNotMatch(active[0].text, /after each repair/);
  assert.ok(warnings.some((w) => /waiting for review/.test(w)));
});

test("[guard] when the code goes back to text already stored, no new version is added", async () => {
  await quietly(() => seedSources(pool, documents, original));
  assert.equal((await versions()).length, 2);
});
