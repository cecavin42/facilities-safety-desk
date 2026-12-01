// Settings for model-written answers. The feature is off unless
// ASSISTANT_CLAUDE_API_KEY is set. The names are this app's own, so a key that
// happens to be on a developer's machine is never picked up by a test run.
// Values are read here and never printed.
export const DEFAULT_CLAUDE_MODEL = "claude-haiku-5-5";
const DEFAULT_BASE_URL = "https://api.anthropic.com";
const EFFORTS = ["low", "medium", "high"] as const;
// Values up to 25000 are accepted; anything above this is held to it.
export const CLAUDE_TIMEOUT_CAP_MS = 20_000;

export type ClaudeSettings =
  | { on: false; problems: string[] }
  | {
      on: true;
      problems: [];
      apiKey: string;
      baseURL: string;
      model: string;
      effort: (typeof EFFORTS)[number];
      timeoutMs: number;
    };

// A browser-visible setting would publish the key to every visitor. Caught by
// its name, or by its value: a Claude key (sk-ant-) or the app's own key.
// The deployment check runs this on every build, previews included.
export function publicClaudeKeyProblems(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const key = env.ASSISTANT_CLAUDE_API_KEY?.trim();
  const problems: string[] = [];
  for (const name of Object.keys(env)) {
    if (!/^NEXT_PUBLIC_/i.test(name) || !env[name]) continue;
    const value = env[name].trim();
    if (
      /(CLAUDE|ANTHROPIC)/i.test(name) ||
      value.startsWith("sk-ant-") ||
      (key && value === key)
    )
      problems.push(
        `${name} would be sent to every browser; remove it and use ASSISTANT_CLAUDE_API_KEY`,
      );
  }
  return problems;
}

export function claudeSettings(
  env: NodeJS.ProcessEnv = process.env,
): ClaudeSettings {
  const problems = publicClaudeKeyProblems(env);
  const apiKey = env.ASSISTANT_CLAUDE_API_KEY?.trim();
  if (!apiKey) return { on: false, problems };

  let baseURL = DEFAULT_BASE_URL;
  const base = env.ASSISTANT_CLAUDE_BASE_URL?.trim();
  if (base) {
    try {
      const url = new URL(base);
      const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
      // Plain http would send the key unencrypted. Only a stand-in on this
      // machine may use it.
      if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
        problems.push("ASSISTANT_CLAUDE_BASE_URL must start with https://");
      // The SDK adds "/v1/messages" to the address: a query or fragment would
      // swallow that path, a "/v1" would double it, and Node refuses to send
      // a request whose address holds a user name or password.
      else if (url.search || url.hash || /[?#]/.test(base))
        problems.push(
          "ASSISTANT_CLAUDE_BASE_URL must not contain a query (?) or fragment (#)",
        );
      else if (url.username || url.password)
        problems.push(
          "ASSISTANT_CLAUDE_BASE_URL must not contain a user name or password",
        );
      else if (/\/v1\/?$/i.test(url.pathname))
        problems.push(
          "ASSISTANT_CLAUDE_BASE_URL must not end in /v1; the app adds it",
        );
      else baseURL = url.toString().replace(/\/$/, "");
    } catch {
      problems.push("ASSISTANT_CLAUDE_BASE_URL is not a valid URL");
    }
  }
  const model = env.ASSISTANT_CLAUDE_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;
  if (!/^[a-z0-9][a-z0-9.:@_-]{2,80}$/i.test(model))
    problems.push("ASSISTANT_CLAUDE_MODEL is not a model name");
  const effort = env.ASSISTANT_CLAUDE_EFFORT?.trim().toLowerCase() || "low";
  if (!(EFFORTS as readonly string[]).includes(effort))
    problems.push("ASSISTANT_CLAUDE_EFFORT must be low, medium or high");
  const timeout = env.ASSISTANT_CLAUDE_TIMEOUT_MS?.trim();
  const timeoutMs = timeout ? Number(timeout) : 15_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 25_000)
    problems.push("ASSISTANT_CLAUDE_TIMEOUT_MS must be 1000 to 25000");
  // A broken call limit turns the model off rather than lifting the limit.
  const limits = modelCallLimits(env);
  if ("problem" in limits) problems.push(limits.problem);
  if (problems.length) return { on: false, problems };
  return {
    on: true,
    problems: [],
    apiKey,
    baseURL,
    model,
    effort: effort as (typeof EFFORTS)[number],
    // The ask route stops at 30 seconds, after the embedding wait (at most
    // 7) and the catalog reads. A longer wait would end in a platform error
    // with the paid call missing from question_log (cost-301).
    timeoutMs: Math.min(timeoutMs, CLAUDE_TIMEOUT_CAP_MS),
  };
}

// How many model calls the app makes in one day (the last 24 hours), per
// signed-in account and for all accounts together. Past either limit a
// question is answered from the passages with a notice, never by the model,
// so a script or a long session cannot run up the bill (cost-302). The
// provider's own spending cap stays the outer limit.
export type ModelCallLimits = { perAccount: number; total: number };
export function modelCallLimits(
  env: NodeJS.ProcessEnv = process.env,
): ModelCallLimits | { problem: string } {
  const read = (name: string, fallback: number) => {
    const raw = env[name]?.trim();
    const value = raw ? Number(raw) : fallback;
    return Number.isInteger(value) && value >= 0 && value <= 1_000_000
      ? value
      : undefined;
  };
  const perAccount = read("ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT", 200);
  const total = read("ASSISTANT_CLAUDE_DAILY_CALLS", 2000);
  if (perAccount === undefined)
    return { problem: "ASSISTANT_CLAUDE_DAILY_CALLS_PER_ACCOUNT must be a whole number from 0 to 1000000" };
  if (total === undefined)
    return { problem: "ASSISTANT_CLAUDE_DAILY_CALLS must be a whole number from 0 to 1000000" };
  return { perAccount, total };
}
