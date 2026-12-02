// [plat-07] / wiring-705: the deployment settings check
// (scripts/check-deploy-config.ts) looks inside the database addresses of a
// production or own-database preview build: the connection must be encrypted,
// and the migration address (DATABASE_URL_UNPOOLED) must name the same
// database as the app's (DATABASE_URL). Written by Claude (Nov 30, 2026).
// Invented addresses only (Northfield); no database is reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import { settingProblems } from "../../scripts/check-deploy-config";

const base = {
  BETTER_AUTH_SECRET: "n".repeat(40),
  BETTER_AUTH_URL: "https://safety.northfield.example",
};
const direct = "postgresql://app:pw1979@db.northfield.example/appdb";
const pooled = "postgresql://app:pw1979@db-pooler.northfield.example/appdb?sslmode=require";
const problemsFor = (env: Record<string, string>, target = "production") =>
  settingProblems({ ...base, ...env } as unknown as NodeJS.ProcessEnv, target);

test("[plat-07] app and migration addresses naming different databases stop a production build", () => {
  for (const other of [
    "postgresql://app:pw1979@other.northfield.example/appdb?sslmode=require",
    "postgresql://app:pw1979@db.northfield.example/otherdb?sslmode=require",
  ]) {
    const problems = problemsFor({ DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: other });
    assert.equal(problems.length, 1, other);
    assert.match(problems[0], /DATABASE_URL_UNPOOLED/);
    // Never the address, its host or its password.
    assert.doesNotMatch(problems[0], /pw1979|northfield|otherdb/);
  }
});

test("[plat-07] an address with no sslmode, or a weak one, stops a production build", () => {
  for (const address of [
    direct,
    `${direct}?sslmode=disable`,
    `${direct}?sslmode=allow`,
    `${direct}?sslmode=no-verify`,
    `${direct}?sslmode=require&uselibpqcompat=true`,
  ]) {
    const problems = problemsFor({ DATABASE_URL: address });
    assert.equal(problems.length, 1, address);
    assert.match(problems[0], /DATABASE_URL.*sslmode/);
    assert.doesNotMatch(problems[0], /pw1979|northfield/);
  }
  // A preview with its own database is checked like production.
  assert.equal(problemsFor({ DATABASE_URL: direct }, "preview").length, 1);
  // The migration address is checked too.
  assert.equal(
    problemsFor({ DATABASE_URL: `${direct}?sslmode=require`, DATABASE_URL_UNPOOLED: direct }).length,
    1,
  );
});

test("[plat-07] guard: what passed before still passes", () => {
  // The provider's pooled and direct names of one database are the same database.
  assert.deepEqual(
    problemsFor({ DATABASE_URL: pooled, DATABASE_URL_UNPOOLED: `${direct}?sslmode=require` }),
    [],
  );
  for (const address of [
    `${direct}?sslmode=require&channel_binding=require`,
    `${direct}?sslmode=verify-full`,
    `${direct}?sslmode=prefer`,
    `${direct}?ssl=true`,
    `${direct}?sslmode=verify-full&uselibpqcompat=true`,
    "postgresql://app:pw1979@127.0.0.1:5432/appdb",
    "postgresql://app:pw1979@localhost/appdb",
  ])
    assert.deepEqual(problemsFor({ DATABASE_URL: address }), [], address);
  // A local build is not checked for addresses.
  assert.deepEqual(problemsFor({ DATABASE_URL: direct }, "local"), []);
  // The checks that were there stay.
  assert.deepEqual(problemsFor({ DATABASE_URL: "" }), ["DATABASE_URL is not set"]);
  assert.ok(
    problemsFor({ DATABASE_URL: pooled, BETTER_AUTH_SECRET: "short" }).includes(
      "BETTER_AUTH_SECRET must be at least 32 characters",
    ),
  );
});
