import { Pool } from "pg";

// pg 8 already treats sslmode=prefer, require and verify-ca as verify-full
// (encrypted, certificate and host name checked) and warns that pg 9 will give
// them the weaker libpq meanings. Naming verify-full keeps today's behaviour
// through that upgrade and removes the build-log warning. A connection string
// that opts into libpq semantics with uselibpqcompat=true is left as written.
export function withFullSslVerification(connectionString: string) {
  if (/[?&]uselibpqcompat=true(?=&|#|$)/i.test(connectionString))
    return connectionString;
  return connectionString.replace(
    /([?&]sslmode=)(?:prefer|require|verify-ca)(?=&|#|$)/gi,
    "$1verify-full",
  );
}

export function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  const pool = new Pool({
    connectionString: withFullSslVerification(connectionString),
    max: 3,
    // Waiting for a connection outlasts the statement limit, so a request
    // queued behind three stuck statements is served once they are stopped.
    connectionTimeoutMillis: 20_000,
    idleTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    // A transaction left open without a statement frees its connection.
    idle_in_transaction_session_timeout: 30_000,
    allowExitOnIdle: true,
  });
  // Never log connection strings or raw driver errors (which can contain credentials).
  // Only the short SQLSTATE or socket code (for example 57P01, ECONNRESET) is kept.
  pool.on("error", (error) => {
    const code = (error as { code?: unknown }).code;
    console.error("An idle database connection failed.", {
      code: typeof code === "string" && /^[A-Z0-9_]{1,32}$/i.test(code) ? code : "unknown",
    });
  });
  // The pool stops listening to a connection's errors while it is checked
  // out, so a drop inside a transaction would raise an uncaught 'error' event.
  // The request itself still fails with the query's own error.
  pool.on("connect", (client) =>
    client.on("error", () =>
      console.error("A database connection failed while in use."),
    ),
  );
  return pool;
}
