import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "pg-connection-string";
import { withFullSslVerification } from "../src/lib/db/pool";

const base = "postgres://app:pw@db.example.invalid/app";

test("SSL modes that pg 8 treats as verify-full are named verify-full", () => {
  for (const mode of ["require", "prefer", "verify-ca", "REQUIRE"])
    assert.equal(
      withFullSslVerification(`${base}?sslmode=${mode}&channel_binding=require`),
      `${base}?sslmode=verify-full&channel_binding=require`,
    );
  assert.equal(
    withFullSslVerification(`${base}?channel_binding=require&sslmode=require`),
    `${base}?channel_binding=require&sslmode=verify-full`,
  );
  // Left alone: no SSL mode, an explicit choice, or libpq semantics requested.
  for (const unchanged of [
    base,
    `${base}?sslmode=disable`,
    `${base}?sslmode=no-verify`,
    `${base}?sslmode=verify-full`,
    `${base}?uselibpqcompat=true&sslmode=require`,
  ])
    assert.equal(withFullSslVerification(unchanged), unchanged);
});

test("the rewrite keeps pg's TLS settings identical and emits no warning", async () => {
  const warnings: string[] = [];
  const listen = (w: Error) => warnings.push(w.message);
  process.on("warning", listen);
  try {
    const rewritten = parse(withFullSslVerification(`${base}?sslmode=require`));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(warnings.length, 0);
    const original = parse(`${base}?sslmode=require`);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(rewritten.ssl, original.ssl);
    // The unchanged string still triggers pg's warning, so the check above is real.
    assert.ok(warnings.some((m) => m.includes("treated as aliases for 'verify-full'")));
  } finally {
    process.off("warning", listen);
  }
});

// database-304: an idle-client error logs its code (SQLSTATE or socket code),
// never the driver message or the connection string.
test("an idle connection error logs its code and never the message or connection string", async () => {
  const { createPool } = await import("../src/lib/db/pool");
  const secretUrl = "postgresql://northfield:pw1979@127.0.0.1:9/northfield";
  const pool = createPool(secretUrl);
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    const cases: [unknown, string][] = [
      [Object.assign(new Error(`terminating connection ${secretUrl} call 555-0142`), { code: "57P01" }), "57P01"],
      [Object.assign(new Error("read ECONNRESET northfield-db:pw1979"), { code: "ECONNRESET" }), "ECONNRESET"],
      [new Error(`no code ${secretUrl}`), "unknown"],
      [Object.assign(new Error("odd"), { code: `x ${secretUrl}` }), "unknown"],
    ];
    for (const [err, code] of cases) pool.emit("error", err);
    assert.equal(logged.length, cases.length);
    logged.forEach((args, i) => {
      const text = JSON.stringify(args);
      assert.equal(args[0], "An idle database connection failed.");
      assert.deepEqual(args[1], { code: cases[i][1] });
      for (const leak of ["pw1979", "northfield", "555-0142", "terminating", "postgresql://"])
        assert.ok(!text.includes(leak), `log must not hold ${leak}: ${text}`);
    });
  } finally {
    console.error = original;
    await pool.end();
  }
});
