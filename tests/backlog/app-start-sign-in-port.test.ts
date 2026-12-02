// Written by Claude (big run, fix-wiring-708, Nov 30, 2026). Backlog row: gate-23.
// Finding wiring-708: "npm run assistant:local" started the app on port 3102,
// but the only local settings (written by "npm run auth:local") trust sign-in
// from http://127.0.0.1:3103 alone, so nobody could sign in on 3102.
// Rule checked here: every package script that starts the app must start it on
// the port that auth:local writes into BETTER_AUTH_URL.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const repo = path.join(__dirname, "..", "..");

type Files = Record<string, string>;

// Port that the auth:local launcher writes into BETTER_AUTH_URL.
function signInPort(authScript: string): string | undefined {
  return /BETTER_AUTH_URL=http:\/\/127\.0\.0\.1:(\d+)/.exec(authScript)?.[1];
}

// Package scripts whose file starts the app ("next start" with a port) on a
// port other than the sign-in port. Returns "name:port" entries.
function wrongPortStarters(
  scripts: Record<string, string>,
  files: Files,
  port: string,
): string[] {
  const wrong: string[] = [];
  for (const [name, command] of Object.entries(scripts)) {
    const file = /scripts\/[\w.-]+\.(?:ts|mjs|js)/.exec(command)?.[0];
    const text = file ? files[file] : undefined;
    if (!text || !/"start"/.test(text)) continue;
    for (const match of text.matchAll(/"--port",\s*"(\d+)"/g))
      if (match[1] !== port) wrong.push(`${name}:${match[1]}`);
  }
  return wrong;
}

test("[gate-23] helper: flags a starter on another port, invented fixtures", () => {
  const files: Files = {
    "scripts/northfield-auth.ts":
      'const settings = "BETTER_AUTH_URL=http://127.0.0.1:3103\\n";\n' +
      'spawn(node, [next, "start", "--hostname", "127.0.0.1", "--port", "3103"]);',
    "scripts/northfield-1979.mjs":
      'run(["start", "--hostname", "127.0.0.1", "--port", "3102"]); // desk 555-0142',
    "scripts/northfield-report.ts": 'console.log("no server here");',
  };
  const port = signInPort(files["scripts/northfield-auth.ts"]);
  assert.equal(port, "3103");
  assert.deepEqual(
    wrongPortStarters(
      {
        "auth:local": "tsx scripts/northfield-auth.ts",
        "northfield:start": "node scripts/northfield-1979.mjs",
        report: "tsx scripts/northfield-report.ts",
        lint: "eslint .",
      },
      files,
      port!,
    ),
    ["northfield:start:3102"],
  );
});

test("[gate-23] every package script that starts the app uses the sign-in port", () => {
  const pkg = JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8"));
  const files: Files = {};
  for (const command of Object.values<string>(pkg.scripts)) {
    const file = /scripts\/[\w.-]+\.(?:ts|mjs|js)/.exec(command)?.[0];
    if (file && existsSync(path.join(repo, file)))
      files[file] = readFileSync(path.join(repo, file), "utf8");
  }
  const port = signInPort(files["scripts/auth-local.ts"] ?? "");
  // Guards: auth:local stays the supported way to run, on port 3103.
  assert.equal(pkg.scripts["auth:local"], "tsx scripts/auth-local.ts");
  assert.equal(port, "3103");
  assert.deepEqual(wrongPortStarters(pkg.scripts, files, port!), []);
  // A package script must not point at a file that does not exist.
  const missing = Object.entries<string>(pkg.scripts)
    .map(([name, command]) => [name, /scripts\/[\w.-]+\.(?:ts|mjs|js)/.exec(command)?.[0]])
    .filter(([, file]) => file && !existsSync(path.join(repo, file)))
    .map(([name]) => name);
  assert.deepEqual(missing, []);
  // Guard: README still tells a teammate to run auth:local.
  assert.match(readFileSync(path.join(repo, "README.md"), "utf8"), /npm run auth:local/);
});
