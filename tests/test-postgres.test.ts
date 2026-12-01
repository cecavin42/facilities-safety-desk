// robustness-306 / plat-15: the storage tests' database start-up leaves no folder
// behind and survives a port taken between choosing it and starting PostgreSQL.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import os from "node:os";
import path from "node:path";
import { Pool } from "pg";
import { freePort, startTestPostgres } from "./helpers/test-postgres";

const roots: string[] = [];
async function newRoot() {
  const root = await mkdtemp(path.join(os.tmpdir(), "fsd-test-postgres-"));
  roots.push(root);
  return root;
}
after(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

async function holdPort(): Promise<{ port: number; server: Server }> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local port");
  return { port: address.port, server };
}

async function northfieldRow(url: string) {
  const pool = new Pool({ connectionString: url });
  try {
    await pool.query("CREATE TABLE contact (site text, phone text, opened int)");
    await pool.query("INSERT INTO contact VALUES ('Northfield', '555-0142', 1979)");
    const { rows } = await pool.query("SELECT site, phone, opened FROM contact");
    return rows[0];
  } finally {
    await pool.end();
  }
}

test("[robustness-306] the database folder a run makes is gone after it stops", { timeout: 120_000 }, async () => {
  const root = await newRoot();
  const db = await startTestPostgres({ root });
  assert.ok(existsSync(path.join(db.directory, "PG_VERSION")), "the database folder is made under the given root");
  assert.deepEqual(await northfieldRow(db.url), { site: "Northfield", phone: "555-0142", opened: 1979 });
  await db.stop();
  assert.deepEqual(await readdir(root), [], "every run of test:db leaves a folder under .test-db");
  await db.stop(); // a second stop is harmless
});

test("[robustness-306] a port taken between choosing and starting is retried on another port", { timeout: 120_000 }, async () => {
  const root = await newRoot();
  const taken = await holdPort();
  const offered: number[] = [];
  try {
    const db = await startTestPostgres({
      root,
      pickPort: async () => {
        const port = offered.length === 0 ? taken.port : await freePort();
        offered.push(port);
        return port;
      },
    });
    try {
      assert.equal(offered[0], taken.port, "the first port offered was the taken one");
      assert.notEqual(db.port, taken.port, "the server runs on another port");
      assert.equal(db.port, offered.at(-1));
      assert.equal((await northfieldRow(db.url)).site, "Northfield");
    } finally {
      await db.stop();
    }
    assert.deepEqual(await readdir(root), []);
  } finally {
    await new Promise<void>((resolve) => taken.server.close(() => resolve()));
  }
});

test("[robustness-306] a start that keeps failing reports the error and still removes its folder", { timeout: 120_000 }, async () => {
  const root = await newRoot();
  const taken = await holdPort();
  try {
    await assert.rejects(startTestPostgres({ root, attempts: 2, pickPort: async () => taken.port }));
    assert.deepEqual(await readdir(root), [], "a failed start leaves no folder behind");
  } finally {
    await new Promise<void>((resolve) => taken.server.close(() => resolve()));
  }
});
