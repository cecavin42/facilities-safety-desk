// First step of the Vercel build (see vercel.json). A production build stops here,
// before any database migration, when a required setting is missing or malformed,
// or when the deployment would go live with nobody able to sign in.
// Vercel then keeps serving the previous deployment. Setting values are never printed.
//
// Preview builds: a preview without a database of its own (PREVIEW_DB_SETUP not
// set) has no sign-in, so only browser-visible keys are checked. A preview with PREVIEW_DB_SETUP=1
// is checked like production, and stops if its Preview settings are incomplete.
import { pathToFileURL } from "node:url";
import { createPool } from "../src/lib/db/pool";
import {
  claudeSettings,
  publicClaudeKeyProblems,
} from "../src/lib/assistant/claude-settings";
import {
  embeddingSettings,
  publicEmbeddingsKeyProblems,
} from "../src/lib/assistant/embedding-settings";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

// The connection must be encrypted with the server's certificate checked
// (pg 8 treats prefer, require and verify-ca as verify-full; see
// src/lib/db/pool.ts). A database on the same computer is exempt.
function encryptionProblem(name: string, address: URL) {
  if (LOCAL_HOSTS.has(address.hostname.toLowerCase())) return undefined;
  const mode = address.searchParams.get("sslmode")?.toLowerCase();
  const libpq = address.searchParams.get("uselibpqcompat") === "true";
  const ssl = address.searchParams.get("ssl");
  const strong = libpq
    ? mode === "verify-full"
    : mode
      ? ["prefer", "require", "verify-ca", "verify-full"].includes(mode)
      : ssl === "true" || ssl === "1";
  if (strong) return undefined;
  return mode
    ? `${name} sets sslmode=${mode}${libpq ? " with uselibpqcompat=true" : ""}, which leaves the database connection unencrypted or the server unchecked. Use sslmode=verify-full (or require)`
    : `${name} has no sslmode, so the database connection would not be encrypted. Add sslmode=verify-full (or require)`;
}

// The provider's pooled host name differs from the direct one only by "-pooler".
const databaseOf = (address: URL) =>
  `${address.hostname.toLowerCase().replace(/^([^.]+)-pooler\./, "$1.")}${decodeURIComponent(address.pathname)}`;

// Migrations and the administrator check use DATABASE_URL_UNPOOLED first, the
// app uses DATABASE_URL: both must name one database. Values are never printed.
function addressProblems(env: NodeJS.ProcessEnv) {
  const addresses: [string, URL][] = [];
  for (const name of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
    const value = env[name];
    if (!value) continue;
    // An address that cannot be read is reported by the database step.
    try {
      addresses.push([name, new URL(value)]);
    } catch {}
  }
  const problems = addresses
    .map(([name, address]) => encryptionProblem(name, address))
    .filter((problem): problem is string => Boolean(problem));
  if (
    addresses.length === 2 &&
    databaseOf(addresses[0][1]) !== databaseOf(addresses[1][1])
  )
    problems.push(
      "DATABASE_URL_UNPOOLED names a different database from DATABASE_URL (host or database name), so migrations would change another database than the one the app uses",
    );
  return problems;
}

export function settingProblems(env: NodeJS.ProcessEnv, target: string) {
  const required =
    target === "preview"
      ? ["DATABASE_URL", "BETTER_AUTH_SECRET"]
      : ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"];
  const problems = required
    .filter((name) => !env[name])
    .map((name) => `${name} is not set`);
  const secret = env.BETTER_AUTH_SECRET;
  if (secret && secret.length < 32)
    problems.push("BETTER_AUTH_SECRET must be at least 32 characters");
  const baseUrl = env.BETTER_AUTH_URL;
  if (baseUrl && target !== "preview") {
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== "https:")
        problems.push("BETTER_AUTH_URL must start with https://");
      // Vercel names the production host itself; a typo in the setting would
      // otherwise go live and break every sign-in.
      const productionHost = env.VERCEL_PROJECT_PRODUCTION_URL;
      if (
        target === "production" &&
        productionHost &&
        url.host !== productionHost
      )
        problems.push(
          `BETTER_AUTH_URL must be https://${productionHost} (the project's production address)`,
        );
    } catch {
      problems.push("BETTER_AUTH_URL is not a valid URL");
    }
  }
  if (target === "production" || target === "preview")
    problems.push(...addressProblems(env));
  return problems;
}

// The first administrator is created during the build from these three
// settings. A partial or malformed set is reported here.
function adminSettingProblems(env: NodeJS.ProcessEnv) {
  const problems: string[] = [];
  const admin = [
    env.FSA_ADMIN_NAME,
    env.FSA_ADMIN_EMAIL,
    env.FSA_ADMIN_PASSWORD,
  ];
  if (!admin.some(Boolean)) return problems;
  if (!admin.every(Boolean))
    problems.push(
      "FSA_ADMIN_NAME, FSA_ADMIN_EMAIL and FSA_ADMIN_PASSWORD must all be set, or none of them",
    );
  if (
    env.FSA_ADMIN_EMAIL &&
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.FSA_ADMIN_EMAIL)
  )
    problems.push("FSA_ADMIN_EMAIL is not an email address");
  if (
    env.FSA_ADMIN_PASSWORD &&
    (env.FSA_ADMIN_PASSWORD.length < 15 || env.FSA_ADMIN_PASSWORD.length > 128)
  )
    problems.push("FSA_ADMIN_PASSWORD must be 15 to 128 characters");
  return problems;
}

// Read-only. Answers undefined when the database cannot be read; the database
// step that follows then reports the connection problem itself.
async function administratorExists(env: NodeJS.ProcessEnv) {
  let pool: ReturnType<typeof createPool> | undefined;
  try {
    pool = createPool(env.DATABASE_URL_UNPOOLED || env.DATABASE_URL);
    const {
      rows: [table],
    } = await pool.query(`SELECT to_regclass('public."user"') AS name`);
    if (!table?.name) return false;
    const found = await pool.query(
      "SELECT 1 FROM \"user\" WHERE role='admin' AND COALESCE(banned,false)=false LIMIT 1",
    );
    return Boolean(found.rowCount);
  } catch {
    return undefined;
  } finally {
    await pool?.end().catch(() => {});
  }
}

async function main() {
  const env = process.env;
  const target = env.VERCEL_ENV ?? "local";
  if (target === "preview" && env.PREVIEW_DB_SETUP !== "1") {
    // A key in a browser-visible setting stops every build, previews included.
    const exposed = [
      ...publicClaudeKeyProblems(env),
      ...publicEmbeddingsKeyProblems(env),
    ];
    if (exposed.length) {
      console.error(
        `Preview build stopped:\n${exposed.map((problem) => `- ${problem}`).join("\n")}\nRemove these from the Preview settings. See docs/DEPLOYMENT.md.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      'Preview build: sign-in is off on this preview, because it has no database of its own. To review by preview, see docs/DEPLOYMENT.md, "Previews that can sign in".',
    );
    return;
  }
  const problems = settingProblems(env, target);
  const adminProblems = adminSettingProblems(env);
  const adminSettingsPresent = Boolean(
    env.FSA_ADMIN_NAME || env.FSA_ADMIN_EMAIL || env.FSA_ADMIN_PASSWORD,
  );
  if (target === "production") {
    const exists = problems.length ? undefined : await administratorExists(env);
    if (exists === true) {
      // Leftover administrator settings must never block a later deployment.
      if (adminSettingsPresent)
        console.log(
          "An administrator already exists. The FSA_ADMIN settings are not needed and can be removed.",
        );
    } else {
      problems.push(...adminProblems);
      // Sign-in is useless without an administrator. If none exists and the
      // deployment is not going to create one, stop instead of locking the site.
      if (exists === false && !adminSettingsPresent)
        problems.push(
          "No administrator exists yet, and FSA_ADMIN_NAME, FSA_ADMIN_EMAIL and FSA_ADMIN_PASSWORD are not set",
        );
    }
  } else {
    problems.push(...adminProblems);
  }
  // Model-written answers are optional. A malformed setting stops the build
  // rather than leaving the feature quietly off, and a key in a
  // browser-visible setting always stops it.
  const claude = claudeSettings(env);
  problems.push(...claude.problems);
  console.log(
    claude.on
      ? `Assistant AI writing: on (model ${claude.model}).`
      : claude.problems.length
        ? "Assistant AI writing: off until its settings are fixed."
        : "Assistant AI writing: off (ASSISTANT_CLAUDE_API_KEY is not set). Answers come from the source guides and search.",
  );
  // Semantic search is optional too, and held to the same rules.
  const embeddings = embeddingSettings(env);
  problems.push(...embeddings.problems);
  console.log(
    embeddings.on
      ? `Assistant semantic search: on (${embeddings.id}).`
      : embeddings.problems.length
        ? "Assistant semantic search: off until its settings are fixed."
        : "Assistant semantic search: off (ASSISTANT_EMBEDDINGS_API_KEY is not set). Passages are found by keywords.",
  );
  // One question waits for its embedding, then for Claude (no retry), and the
  // question route stops at 30 seconds (route.ts in the ask folder). About 5
  // seconds stay for the database, so the passages can still answer in time.
  if (
    claude.on &&
    embeddings.on &&
    claude.timeoutMs + embeddings.timeoutMs > 25_000
  )
    problems.push(
      "ASSISTANT_CLAUDE_TIMEOUT_MS and ASSISTANT_EMBEDDINGS_TIMEOUT_MS together must be 25000 or less (the question route stops at 30 seconds)",
    );
  const list = problems.map((problem) => `- ${problem}`).join("\n");
  if (!problems.length) {
    console.log(
      `Deployment settings check passed (${target}${target === "preview" ? ", own database" : ""}).`,
    );
  } else if (target === "production") {
    console.error(
      `Production build stopped. No database change was made.\n${list}\nAdd the settings in the Vercel project, then redeploy. See docs/DEPLOYMENT.md.`,
    );
    process.exitCode = 1;
  } else if (target === "preview") {
    console.error(
      `Preview build stopped. PREVIEW_DB_SETUP=1 is set for Preview, so these must be right for the Preview environment:\n${list}\nSee docs/DEPLOYMENT.md, "Previews that can sign in".`,
    );
    process.exitCode = 1;
  } else {
    console.warn(
      `Sign-in will not work on this ${target} build until these are fixed:\n${list}`,
    );
  }
}

// Runs when started as a script; a test imports settingProblems alone.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  main().catch(() => {
    console.error("The deployment settings check could not run.");
    process.exitCode = 1;
  });
