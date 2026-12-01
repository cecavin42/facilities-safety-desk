// Backlog row docs (audit finding org-06, Dec 1, 2026). docs/DEPLOYMENT.md, the guide the Vercel
// project owner follows, did not match the code: its list of what stops a production build left
// out three stops (an unencrypted database address, two addresses that name different databases,
// and the two time settings adding up to more than 25000 when AI writing and search by meaning are
// both on); it told the owner to leave DATABASE_URL "as it is"; the Claude time row did not say that
// a value above the cap is held to it, or that all outside waits of one question end at one
// deadline; the hourly question limit had no row; two lines still described the merge that added
// sign-in (the rollback line, and "has not been deployed to the team's Vercel project"); and it
// quoted the spec for "pgvector for retrieval", which the spec no longer says. Where the guide
// states a rule (which sslmode values pass, the defaults, the caps), the test reads the values from
// the guide and asks the code. Written by Claude (Dec 1, 2026). Invented addresses only (Northfield,
// 1979); no database is reached.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { settingProblems } from "../../scripts/check-deploy-config";
import { CLAUDE_TIMEOUT_CAP_MS, claudeSettings } from "../../src/lib/assistant/claude-settings";
import { EMBEDDINGS_TIMEOUT_CAP_MS, embeddingSettings } from "../../src/lib/assistant/embedding-settings";
import { ASK_ANSWER_BUDGET_MS } from "../../src/lib/assistant/time-budget";
import { DEFAULT_QUESTIONS_PER_HOUR, questionsPerHour } from "../../src/lib/question-limit";

const repo = path.join(__dirname, "..", "..");
const read = (...p: string[]) => readFileSync(path.join(repo, ...p), "utf8");
const guide = read("docs", "DEPLOYMENT.md").replace(/\r\n/g, "\n");
const check = read("scripts", "check-deploy-config.ts");
const flat = (s: string) => s.replace(/\s+/g, " ");
const between = (from: string, to: string) => {
  const start = guide.indexOf(from);
  assert.ok(start >= 0, `no "${from}" in the guide`);
  const end = guide.indexOf(to, start + from.length);
  assert.ok(end > start, `no "${to}" after "${from}" in the guide`);
  return flat(guide.slice(start, end));
};
// Step 1 of "What the production build does": the list of what stops the build.
const stops = () => between("1. `npm run check:deploy`", "2. `npm run db:setup`");
const row = (name: string) => flat(guide.split("\n").find((l) => l.startsWith(`| \`${name}\``)) ?? "");
const line = (start: string) => flat(guide.split("\n").find((l) => l.trimStart().startsWith(start)) ?? "");

const base = { BETTER_AUTH_SECRET: "n".repeat(40), BETTER_AUTH_URL: "https://safety.northfield.example" };
const address = "postgresql://db.northfield.example/appdb";
const problemsFor = (env: Record<string, string>) =>
  settingProblems({ ...base, ...env } as unknown as NodeJS.ProcessEnv, "production");
const stopsOn = (query: string) => problemsFor({ DATABASE_URL: `${address}${query}` }).some((p) => /sslmode/.test(p));

test("[org-06] the guide's encryption stop states the rule the code applies", () => {
  const bullet = line("- `DATABASE_URL`, or `DATABASE_URL_UNPOOLED` if it is set,");
  assert.ok(bullet, "no encryption line in the list of build stops");
  assert.ok(stops().includes(bullet), "the encryption line is not in the list of build stops");
  assert.match(bullet, /does not ask for an encrypted connection/);
  // "neither an `sslmode` nor `ssl=true`": an address with neither stops; ssl=true alone passes.
  assert.match(bullet, /neither an `sslmode` nor `ssl=true`/);
  assert.equal(stopsOn(""), true, "the code no longer stops on an address with neither");
  assert.equal(stopsOn("?ssl=true"), false, "the code now stops on ssl=true");
  // The weak values the guide names stop the build; the values it says pass, pass.
  const weak = /a weak `sslmode` such as `([a-z-]+)` or `([a-z-]+)`/.exec(bullet);
  assert.ok(weak, "the line names no weak sslmode");
  for (const mode of [weak[1], weak[2]]) assert.equal(stopsOn(`?sslmode=${mode}`), true, `sslmode=${mode} does not stop the build`);
  const pass = /\(((?:`[a-z-]+`(?:, | and )?)+) pass;/.exec(bullet);
  assert.ok(pass, "the line does not say which sslmode values pass");
  const passing = [...pass[1].matchAll(/`([a-z-]+)`/g)].map((m) => m[1]);
  assert.ok(passing.length >= 2, pass[1]);
  for (const mode of passing) assert.equal(stopsOn(`?sslmode=${mode}`), false, `sslmode=${mode} stops the build`);
  // "with `uselibpqcompat=true` only `verify-full` passes"
  assert.match(bullet, /with `uselibpqcompat=true` only `verify-full` passes/);
  assert.equal(stopsOn("?sslmode=require&uselibpqcompat=true"), true);
  assert.equal(stopsOn("?sslmode=verify-full&uselibpqcompat=true"), false);
});

test("[org-06] the guide's build stops name the check that both database addresses name one database", () => {
  const other = "postgresql://other.northfield.example/appdb?sslmode=require";
  const problems = problemsFor({ DATABASE_URL: `${address}?sslmode=require`, DATABASE_URL_UNPOOLED: other });
  assert.ok(problems.some((p) => /DATABASE_URL_UNPOOLED/.test(p)), "the code no longer compares the two addresses");
  const list = stops();
  assert.match(list, /`DATABASE_URL_UNPOOLED`/);
  assert.match(list, /The build also stops when the two addresses name different databases/);
});

test("[org-06] the guide's build stops name the time-sum check with the defaults and caps the code uses", () => {
  assert.match(flat(check), /claude\.on && embeddings\.on && claude\.timeoutMs \+ embeddings\.timeoutMs > 25_000/);
  const claude = claudeSettings({ NODE_ENV: "test", ASSISTANT_CLAUDE_API_KEY: "northfield-1979-test-key" } as unknown as NodeJS.ProcessEnv);
  const embeddings = embeddingSettings({ NODE_ENV: "test", ASSISTANT_EMBEDDINGS_API_KEY: "northfield-1979-test-key" } as unknown as NodeJS.ProcessEnv);
  assert.ok(claude.on && embeddings.on, "the default settings no longer switch on with a key");
  const sum = line("- AI-written answers and semantic search are both on,");
  assert.ok(sum && stops().includes(sum), "no time-sum line in the list of build stops");
  assert.ok(sum.includes(`its default (${claude.timeoutMs} and ${embeddings.timeoutMs})`), sum);
  for (const part of ["`ASSISTANT_CLAUDE_TIMEOUT_MS`", "`ASSISTANT_EMBEDDINGS_TIMEOUT_MS`", "more than 25000",
    `above ${CLAUDE_TIMEOUT_CAP_MS} counts as ${CLAUDE_TIMEOUT_CAP_MS}`, `above ${EMBEDDINGS_TIMEOUT_CAP_MS} as ${EMBEDDINGS_TIMEOUT_CAP_MS}`])
    assert.ok(sum.includes(part), `the time-sum line does not say ${part}`);
  assert.doesNotMatch(stops(), /never stops|does not stop the build/);
});

test("[org-06] the guide asks for an encrypted DATABASE_URL instead of leaving it as it is", () => {
  const text = line("`DATABASE_URL` is already set");
  assert.ok(text, "no DATABASE_URL line in step 1");
  assert.doesNotMatch(text, /Leave it as it is/);
  assert.match(text, /The build stops if it does not ask for an encrypted connection/);
});

test("[org-06] the Claude time row names the cap and the one deadline the code uses", () => {
  const timeout = row("ASSISTANT_CLAUDE_TIMEOUT_MS");
  assert.ok(timeout.includes(`held to ${CLAUDE_TIMEOUT_CAP_MS}`), timeout);
  assert.ok(timeout.includes(`${ASK_ANSWER_BUDGET_MS / 1000} seconds`), timeout);
});

test("[org-06] the guide has a row for the hourly question limit with the code's default and rule", () => {
  assert.equal(questionsPerHour(undefined), DEFAULT_QUESTIONS_PER_HOUR);
  assert.equal(questionsPerHour("0"), DEFAULT_QUESTIONS_PER_HOUR);
  assert.equal(questionsPerHour("5"), 5);
  const limit = row("ASSISTANT_QUESTIONS_PER_HOUR");
  assert.ok(limit, "no row for ASSISTANT_QUESTIONS_PER_HOUR");
  assert.ok(limit.includes(`The default is ${DEFAULT_QUESTIONS_PER_HOUR}`), limit);
  assert.match(limit, /1 or more/);
});

test("[org-06] the rollback and 'Not checked' lines say what this version does, not the merge that added sign-in", () => {
  assert.doesNotMatch(guide, /While rolled back, the site is the old version: no sign-in/);
  assert.doesNotMatch(guide, /This version has not been deployed to the team's Vercel project/);
  assert.ok(between("## Rolling back", "## Previews that can sign in").includes("- While rolled back, the site runs the previous production version."));
  assert.ok(between("Not checked:", "## Known limits").includes("- This version has not run as the team's live site."));
});

test("[org-06] the guide does not say that the spec asks for pgvector", () => {
  assert.doesNotMatch(guide, /The spec says "pgvector/);
  assert.match(guide, /does not use the pgvector extension/);
});

// Guard: what must not change.
test("[org-06 guard] the guide still lists the build stops it listed before", () => {
  const list = stops();
  for (const part of ["`BETTER_AUTH_SECRET`", "`BETTER_AUTH_URL`", "`DATABASE_URL`", "No administrator exists yet",
    "AI-written answers", "semantic search", "`NEXT_PUBLIC_`"])
    assert.ok(list.includes(part), `the list of build stops no longer names ${part}`);
});
