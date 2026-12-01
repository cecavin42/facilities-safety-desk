// plat-08 / database-302: the app's pool (src/lib/db/pool.ts) has three
// connections. A request that waits for one must outlast the 15-second
// statement limit, so it is served once a stuck statement is stopped instead
// of failing first with "timeout exceeded when trying to connect".
// Needs a throwaway database: DATABASE_URL must point at one (the run sets the
// leased sandbox instance). No real data is read or written: only pg_sleep,
// SELECT 1 and SHOW. Written by Claude (fix-database-302, Nov 30, 2026),
// following the quality pass's test (e2f63d9).
// Run: DATABASE_URL=<throwaway> npx tsx --test tests/pool-wait.test.ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { createPool } from "../src/lib/db/pool";

const url = process.env.DATABASE_URL;
const skip = url ? false : "DATABASE_URL is not set: this test needs a throwaway database";
let pool: Pool | undefined;

type Options = { max?: number; connectionTimeoutMillis?: number; statement_timeout?: number; idle_in_transaction_session_timeout?: number };
const optionsOf = (p: Pool) => (p as unknown as { options: Options }).options;

before(() => { if (url) pool = createPool(url); });
after(async () => { await pool?.end(); });

test("guard: the pool keeps three connections and the 15-second statement limit", () => {
  const p = createPool("postgresql://nobody:none@127.0.0.1:1/none");
  try {
    const o = optionsOf(p);
    assert.equal(o.max, 3);
    assert.equal(o.statement_timeout, 15_000);
    assert.ok((o.connectionTimeoutMillis ?? 0) > (o.statement_timeout ?? 0), `waits ${o.connectionTimeoutMillis} ms, a statement may run ${o.statement_timeout} ms`);
  } finally {
    void p.end();
  }
});

test("a fourth request waits until a stuck statement is stopped, then is answered", { skip, timeout: 60_000 }, async () => {
  const p = pool!;
  const stuck = Array.from({ length: 3 }, () =>
    p.query("SELECT pg_sleep(17)").then(
      () => "finished",
      (error: { code?: string }) => error.code ?? String(error),
    ),
  );
  // Let the three take every connection first.
  await new Promise((resolve) => setTimeout(resolve, 500));
  const started = Date.now();
  const { rows } = await p.query("SELECT 1 AS n");
  assert.equal(rows[0].n, 1);
  assert.ok(Date.now() - started >= 10_000, "the fourth request did wait");
  // The three were stopped by the statement limit (57014), not left running.
  assert.deepEqual(await Promise.all(stuck), ["57014", "57014", "57014"]);
});

test("a transaction left idle is ended by the server", { skip }, async () => {
  const { rows } = await pool!.query("SHOW idle_in_transaction_session_timeout");
  assert.equal(rows[0].idle_in_transaction_session_timeout, "30s");
});
