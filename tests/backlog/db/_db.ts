// A throw-away database for the backlog's database tests: PostgreSQL from the
// embedded-postgres package, on port 54346 (task 06's port), in a new folder
// under .test-db that is removed at the end. It holds the migrations, the two
// bundled regulations and made-up accounts only. Nothing else is reachable:
// sign-in sessions are stood in by the test (auth().api.getSession), and no
// model or embeddings key is set. Written by Claude (task 06, Nov 28, 2026).
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { rmSync } from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import type { Pool } from "pg";
import { createPool } from "../../../src/lib/db/pool";
import { migrate, seedSources } from "../../../scripts/database";

// BACKLOG_DB_PORT lets a pool instance use its own spare port (Claude, Nov 30).
export const PORT = Number(process.env.BACKLOG_DB_PORT) || 54346;
process.env.BETTER_AUTH_SECRET ??= "test-only-secret-for-the-backlog-tests-0000";
process.env.BETTER_AUTH_URL ??= "http://127.0.0.1:3996";
delete process.env.ASSISTANT_CLAUDE_API_KEY;
delete process.env.ASSISTANT_EMBEDDINGS_API_KEY;

export const statements: string[] = [];
let server: EmbeddedPostgres | undefined;
let pool: Pool | undefined;
const dir = path.resolve(`.test-db/backlog-${randomUUID()}`);

async function portFree(port: number) {
  return new Promise<boolean>((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

export async function startDatabase() {
  // BACKLOG_TEST_DATABASE_URL: use an existing throw-away database (for example a
  // run pool instance's own) instead of starting one on PORT. Added by Claude
  // (fix-wiring-608, Nov 30, 2026) because PORT can be held by another run.
  const external = process.env.BACKLOG_TEST_DATABASE_URL;
  if (external) {
    pool = createPool(external);
  } else {
    if (!(await portFree(PORT))) throw new Error(`port ${PORT} is in use: not starting a test database`);
    server = new EmbeddedPostgres({
      databaseDir: dir, user: "postgres", password: "test-only", port: PORT, persistent: false,
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
      postgresFlags: ["-c", "listen_addresses=127.0.0.1"], onLog: () => {}, onError: () => {},
    });
    await server.initialise();
    await server.start();
    pool = createPool(`postgresql://postgres:test-only@127.0.0.1:${PORT}/postgres`);
  }
  await migrate(pool);
  await seedSources(pool);
  // The app's own database() returns this pool; every statement is recorded.
  const real = pool;
  const recorded = Object.assign(Object.create(real), {
    query: (text: unknown, ...rest: unknown[]) => {
      statements.push(typeof text === "string" ? text : String((text as { text?: string })?.text ?? text));
      return (real.query as (...a: unknown[]) => unknown).call(real, text, ...rest);
    },
  });
  (globalThis as { safetyDeskPool?: unknown }).safetyDeskPool = recorded;
  return real;
}

export async function stopDatabase() {
  await pool?.end().catch(() => {});
  await server?.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}

// A made-up account and a session row the stood-in sign-in points at.
export async function account(p: Pool, id: string, role: "user" | "admin", startedMinutesAgo = 1) {
  await p.query(
    `INSERT INTO "user"(id,name,email,"emailVerified",role,banned,"createdAt","updatedAt") VALUES($1,$2,$3,true,$4,false,now(),now()) ON CONFLICT (id) DO NOTHING`,
    [id, `Test ${id}`, `${id}@northfield.example`, role],
  );
  const sessionId = `s-${id}-${randomUUID()}`;
  await p.query(
    `INSERT INTO "session"(id,"userId",token,"expiresAt","createdAt","updatedAt") VALUES($1,$2,$3,now()+interval '1 day',now()-make_interval(mins => $4::int),now())`,
    [sessionId, id, `t-${sessionId}`, startedMinutesAgo],
  );
  return { user: { id }, session: { id: sessionId, createdAt: new Date(Date.now() - startedMinutesAgo * 60_000) } };
}
