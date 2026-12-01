// Backlog tests for sign-in, accounts, the platform and storage rows whose
// quality-pass tests import helpers the live code does not have. Written by
// Claude (task 06, Nov 28, 2026) for the live code (0f07525). Most are source
// checks: they read the code (no server, no database) and say so in their
// name. Each fails on the live code for the reason in its name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createPool } from "../../src/lib/db/pool";

const root = path.join(__dirname, "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(root, ...parts), "utf8");
const allSource = (dir: string): string =>
  readdirSync(path.join(root, dir), { withFileTypes: true })
    .map((e) => (e.isDirectory() ? allSource(path.join(dir, e.name)) : /\.(ts|tsx)$/.test(e.name) ? read(dir, e.name) : ""))
    .join("\n");
const migrations = () => readdirSync(path.join(root, "db", "migrations")).map((f) => read("db", "migrations", f)).join("\n");

test("[auth-03] the audit page can reach entries older than the newest 100 (source check)", () => {
  const route = read("src", "app", "api", "admin", "audit", "route.ts");
  const fixed = /LIMIT 100'/.test(route) && !/searchParams|before|offset|cursor/.test(route);
  assert.ok(!fixed, "the audit route always returns the newest 100 rows and takes no way to ask for older ones");
});

// Round 2 (Claude, Nov 29, 2026): auth-04 and auth-19 read the sign-in route
// with the files next to it that it imports (the quality pass moved this code
// into handler.ts and src/lib/sign-in-limit.ts), and they no longer look for
// one exact line of the live code.
test("[auth-04] after a password change with two-step sign-in on, the new session keeps its two-step proof (source check)", () => {
  const code = withLocalImports("src", "app", "api", "auth", "[...all]", "route.ts");
  const after = code.slice(Math.max(0, code.search(/\bresponse\s*=\s*await\b/)));
  // The step that marks the new session as past the second step, and the
  // condition in front of it (the code that reads the library's reply).
  const mark = after.search(/mfa_verified\s*=\s*true/);
  assert.ok(mark > 0, "no step marks a new session as past the second step");
  // A comment saying change-password is not enough: the route name as a string.
  assert.match(after.slice(Math.max(0, mark - 2500), mark), /["']change-password["']/, "the new session after a password change has mfa_verified false, so the next click signs the user out");
});

// Round 2 (Claude, Nov 29, 2026): the route and the files next to it that it
// imports ("./create" in the quality pass's repair 00cbad4) are read; the
// check used to read route.ts alone and could not see that repair.
const withLocalImports = (...parts: string[]) => {
  const file = read(...parts);
  const near = [...file.matchAll(/from\s+["']\.\/([\w-]+)["']/g)].map((m) => {
    const p = path.join(root, ...parts.slice(0, -1), `${m[1]}.ts`);
    return existsSync(p) ? readFileSync(p, "utf8") : "";
  });
  return [file, ...near].join("\n");
};

test("[auth-05] creating an account records the role it was given (source check)", () => {
  const route = withLocalImports("src", "app", "api", "admin", "users", "route.ts");
  const insert = route.match(/INSERT INTO audit_log\([^)]*\) VALUES\([^)]*'account\.created'[^)]*\)/)?.[0] ?? "";
  assert.match(insert, /details/, "the account.created entry says nothing about the role");
});

test("[auth-10] Create account does not preselect Safety manager for a whole e-mail domain (source check)", () => {
  const page = read("src", "app", "(workspace)", "admin", "page.tsx");
  assert.doesNotMatch(page, /ADMIN_EMAIL_DOMAINS\.includes\(domain\) \? "admin" : "user"/, "every address of the institution's domain gets the manager role unless someone changes the list");
});

test("[auth-13] a two-step code that has been used once is refused the second time (source check)", () => {
  const sources = allSource("src");
  assert.ok(/used_totp|totp_used|used_codes|usedCodes/i.test(migrations() + sources), "nothing remembers a used code, so it works again for about 90 seconds");
});

test("[auth-14] two-step set-up also shows the key as text, not a QR picture only (source check)", () => {
  const settings = read("src", "components", "TwoFactorSettings.tsx");
  const start = settings.indexOf("{setup && (");
  const block = settings.slice(start, settings.indexOf("<form onSubmit={verify}", start));
  assert.ok(start > 0 && block.length > 0, "the set-up block was not found");
  // (Round 2: "setupKey" and "type this key", the quality pass's repair b61fa72, count too.)
  assert.match(block, /<code|setup ?key|secret|type (?:the|this) key|enter (?:the|this) key/i, "a screen-reader user, or one whose authenticator is on the same phone, cannot finish set-up");
});

test("[auth-17] creating an account writes the user, the password and the audit line in one transaction (source check)", () => {
  // (Round 2: with the files next to the route that it imports, as for auth-05.)
  const route = withLocalImports("src", "app", "api", "admin", "users", "route.ts");
  assert.match(route, /transaction\(|BEGIN/, "a dropped connection leaves an account that cannot sign in and an address that is taken");
});

test("[auth-19] a refused sign-in or a lock leaves a record a manager or the host log can see (source check)", () => {
  const limit = path.join(root, "src", "lib", "sign-in-limit.ts");
  const code = [withLocalImports("src", "app", "api", "auth", "[...all]", "route.ts"), existsSync(limit) ? readFileSync(limit, "utf8") : ""].join("\n");
  // Round 2b, after the review: the lock may go to the activity log (the
  // quality pass writes 'account.sign_in_locked' from src/lib/sign-in-limit.ts,
  // 2e9abca) or to the host log next to the lock; the live code writes neither.
  assert.match(code, /audit_log[^;]{0,200}lock|sign_in_lock|lock\w*[^;\n]{0,120}console\.(?:warn|info|error)|console\.(?:warn|info|error)\([^)]{0,120}lock/i, "a lock or a refused sign-in leaves no trace");
});

test("[plat-01] counts of sign-in tries whose fifteen minutes are over are removed (source check)", () => {
  const sources = allSource("src");
  assert.match(sources, /DELETE FROM auth_attempts WHERE[^"'`]*resets_at/, "every made-up address leaves a row that nothing removes");
});

test("[plat-04] a production build does not load the made-up incidents unless a setting asks for them (source check)", () => {
  const cli = read("scripts", "db-cli.ts");
  const seedLine = cli.split("\n").find((l) => /await seed\(pool\)/.test(l)) ?? "";
  assert.match(seedLine, /process\.env|DEMO|SAMPLE|demo/i, `the build step 'db:setup' seeds 150 made-up incidents into any database: ${seedLine.trim()}`);
});

test("[plat-08] the pool waits for a connection at least as long as a slow statement may run", async () => {
  const pool = createPool("postgresql://nobody:none@127.0.0.1:1/none");
  try {
    const options = (pool as unknown as { options: { connectionTimeoutMillis?: number; statement_timeout?: number } }).options;
    assert.ok(
      (options.connectionTimeoutMillis ?? 0) >= (options.statement_timeout ?? 0),
      `waits ${options.connectionTimeoutMillis} ms for a connection, a statement may run ${options.statement_timeout} ms`,
    );
  } finally {
    await pool.end();
  }
});

test("[plat-11] one command runs every unit suite, and a workflow runs it for each pull request (source check)", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  const single = Object.entries(pkg.scripts).some(([name, cmd]) => /^(test|test:unit|check|test:all)$/.test(name) && /test:assistant/.test(cmd) && /test:app/.test(cmd));
  const workflow = existsSync(path.join(root, ".github", "workflows"));
  assert.ok(single && workflow, `single command: ${single}; workflow for pull requests: ${workflow}`);
});

test("[plat-14] Next.js is at 16.4.6 or later, past the published security fix", () => {
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
  const [major, minor, patch] = pkg.dependencies.next.replace(/^[^\d]*/, "").split(".").map(Number);
  assert.ok(major > 16 || (major === 16 && (minor > 4 || (minor === 4 && patch >= 6))), `next ${pkg.dependencies.next} carries advisory GHSA-mfr8-8qww-v76h`);
});

test("[plat-15] the storage tests remove the database folder they make, and start from an administrator shell (source check)", () => {
  const storage = read("tests", "database.test.ts");
  const scripts = allSource("scripts");
  assert.match(storage, /rm(Sync)?\([^)]*(\.test-db|databaseDir|folder|dir)/, "every run of test:db leaves a folder under .test-db");
  assert.match(scripts, /pg_ctl/, "PostgreSQL refuses a direct start from a Windows administrator shell and nothing falls back");
});

test("[plat-16] the end-to-end checks can run against another local copy, not only port 3103 (source check)", () => {
  const check = read("scripts", "check-access.ts");
  assert.doesNotMatch(check, /const base = "http:\/\/127\.0\.0\.1:3103";/, "a second work copy (a sandbox on another port) cannot be checked");
});

test("[search-15] embeddings of retired versions and unused models are removed (source check)", () => {
  const sources = allSource("src");
  assert.match(sources, /DELETE FROM passage_embeddings/, "every retired version and every model tried keeps its rows for good");
});

test("[gate-21] the question log records where each question stopped (rule, guide, nothing found, model, check, cancelled) (source check)", () => {
  const route = read("src", "app", "api", "ask", "route.ts");
  const columns = (route.match(/INSERT INTO question_log\(([^)]*)\)/)?.[1] ?? "").split(",").map((c) => c.trim());
  const known = ["question", "answered", "asked_by", "model_written", "model", "model_outcome", "input_tokens", "output_tokens"];
  // Round 2 (Claude, Nov 29, 2026): a new column must say where the question
  // stopped. Any new column used to count, so priv-02's scope_rule (which rule
  // turned a question away) made this test pass without gate-21's repair.
  assert.ok(columns.some((c) => !known.includes(c) && /stop|stage|step|where|outcome|reason|path|end/i.test(c)), `the log keeps only ${columns.join(", ")}: it cannot say why a question went unanswered`);
});

test("[rec-05] a saved report can be corrected or deleted by a Safety manager (source check)", () => {
  const route = read("src", "app", "api", "records", "[id]", "route.ts");
  assert.match(route, /export async function DELETE|correction|description|eventDate/, "the record route changes the status only: nothing can be fixed or removed");
});

test("[plat-07] the deployment settings check looks inside DATABASE_URL: TLS, and the same database for app and migrations (source check)", () => {
  const check = read("scripts", "check-deploy-config.ts");
  assert.match(check, /sslmode/, "an address without TLS passes the production check");
  assert.match(check, /DATABASE_URL_UNPOOLED[\s\S]{0,400}(same|differ|pathname|host)/, "two different databases for the app and the migrations pass");
});
