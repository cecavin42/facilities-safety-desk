// Backlog row docs (audit finding org-05, Dec 1, 2026). README.md said three things the code
// does not bear out: under "Not included" it listed "A hosted AI model" although the same file
// describes answers written by Anthropic's Claude API; its first lines called all data in the app
// fictional although the assistant's documents are real regulations and the university's own
// policies; and its check tables said "Result on this version" for counts from November that name
// no backlog script. Written by Claude (Dec 1, 2026). Invented fixtures only.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const repo = path.join(__dirname, "..", "..");
const readme = readFileSync(path.join(repo, "README.md"), "utf8").replace(/\r\n/g, "\n");
const scripts: Record<string, string> = JSON.parse(readFileSync(path.join(repo, "package.json"), "utf8")).scripts;
const between = (from: string, to: string) => readme.slice(readme.indexOf(from), readme.indexOf(to));
const TEN = ["test:app", "test:assistant", "test:claude", "test:semantic", "test:catalog", "test:auth-config",
  "test:client", "test:source-bytes", "test:backlog", "test:backlog-ui"];

test("[org-05] the README does not list a hosted AI model as not included while it describes Claude's answers", () => {
  assert.ok(existsSync(path.join(repo, "src", "lib", "assistant", "claude-client.ts")), "no Claude client in the code");
  assert.match(readme, /Anthropic's Claude API/);
  const notIncluded = between("## Not included", "## Credits");
  assert.ok(notIncluded.length > 0, "no 'Not included' section");
  assert.doesNotMatch(notIncluded, /hosted AI model/i);
});

test("[org-05] the README's first lines say which data is made up and that the documents are real", () => {
  const intro = readme.slice(0, readme.indexOf("\n## "));
  assert.doesNotMatch(intro, /All data in the app is fictional/);
  assert.match(intro, /incident reports in the app are made up/i);
  assert.match(intro, /The assistant's documents are real/);
  assert.doesNotMatch(intro, /documents are (?:made up|fictional)|no policy documents/i);
  assert.match(intro, /policy documents/);
});

test("[org-05] the check section names all ten test scripts, dates its tables and names only scripts the tables lack", () => {
  const checks = between("## Checks", "## Deploying");
  for (const name of TEN)
    assert.ok(checks.includes(`\`${name}\``) || checks.includes(`npm run ${name}\``), `${name} is not named under "Checks"`);
  assert.doesNotMatch(checks, /on this version/);
  assert.match(checks, /November 5 to 16, 2026/);
  assert.match(checks, /December 1, 2026/);
  // Every script the text says the tables lack is really missing from both tables.
  const lacking = /Some scripts are not in the tables, among them ([^.]+)\./.exec(checks);
  assert.ok(lacking, "the check section does not say which scripts the tables lack");
  const named = [...lacking[1].matchAll(/`([a-z][a-z0-9:-]*)`/g)].map((m) => m[1]);
  assert.ok(named.length >= 3, lacking[1]);
  const rows = checks.split("\n").filter((l) => l.startsWith("| `"));
  assert.ok(rows.length > 10, "the check tables were not found");
  for (const name of named) {
    assert.ok(scripts[name], `${name} is not a package script`);
    assert.ok(!rows.some((r) => r.includes(`npm run ${name}\``)), `${name} is in a table although the text says it is not`);
  }
});

// Guard: what must not change.
test("[org-05 guard] every package script the README names exists", () => {
  const named = new Set([
    ...[...readme.matchAll(/npm(?:\.cmd)? run ([a-z][a-z0-9:-]*)/g)].map((m) => m[1]),
    ...[...readme.matchAll(/`(test:[a-z0-9:-]+)`/g)].map((m) => m[1]),
  ]);
  assert.ok(named.size > 10, "the README names fewer scripts than expected");
  for (const name of named) assert.ok(scripts[name], `README names "${name}", which package.json does not have`);
});
