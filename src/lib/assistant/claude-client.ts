import "server-only";
import { claudeSettings, type ClaudeSettings } from "./claude-settings";
import { WriterError, type ModelUsage, type Transport } from "./written-answer";
import { MIN_MODEL_MS, waitLimit } from "./time-budget";

// Room for the model's own reasoning plus a short structured answer. A reply
// that runs out of room is discarded, never shown half-finished.
const MAX_OUTPUT_TOKENS = 4096;

// The only file that loads the Claude SDK, and only once a key is set.
// loadSdk is replaced only by tests.
export function claudeTransport(
  settings: Extract<ClaudeSettings, { on: true }>,
  loadSdk: () => Promise<typeof import("@anthropic-ai/sdk")> = () =>
    import("@anthropic-ai/sdk"),
): Transport {
  let ready:
    | Promise<{
        client: import("@anthropic-ai/sdk").default;
        sdk: typeof import("@anthropic-ai/sdk");
      }>
    | undefined;
  // A failed load is forgotten, so the next call tries again (answers-502).
  const load = () =>
    (ready ??= loadSdk().then((sdk) => ({
      sdk,
      client: new sdk.default({
        apiKey: settings.apiKey,
        // Always passed, so ANTHROPIC_BASE_URL in the environment is ignored.
        baseURL: settings.baseURL,
        timeout: settings.timeoutMs,
        // A retry would outlast the request. A failed call falls back to the
        // passages instead.
        maxRetries: 0,
      }),
    })).catch((error: unknown) => {
      ready = undefined;
      throw error;
    }));

  return async (call, signal) => {
    // slow-path: the question's deadline (time-budget.ts) can leave less than
    // the model's own limit. With too little left no request is sent
    // ("out-of-time", no model named). A call that was sent and not answered
    // in the time it was given is a time-out like any other, so a hung model
    // still starts the model pause after two in a row (service.ts).
    const timeout = waitLimit(settings.timeoutMs);
    const cutByDeadline = timeout < settings.timeoutMs;
    if (cutByDeadline && timeout < MIN_MODEL_MS)
      throw new WriterError("out-of-time");
    let loaded: Awaited<ReturnType<typeof load>>;
    try {
      loaded = await load();
    } catch {
      // Named like any other failure; the error text is never logged.
      throw new WriterError("error");
    }
    const { client, sdk } = loaded;
    const Anthropic = sdk.default;
    let response: import("@anthropic-ai/sdk").default.Message;
    try {
      response = await client.messages.create(
        {
          model: settings.model,
          max_tokens: MAX_OUTPUT_TOKENS,
          system: call.system,
          messages: [{ role: "user", content: call.user }],
          output_config: {
            effort: settings.effort,
            format: { type: "json_schema", schema: call.schema },
          },
        },
        { signal, timeout },
      );
    } catch (error) {
      // Most specific first. The message text is never read or logged. No
      // usage came back, so the tokens are unknown; the model tried is kept.
      const failed = (reason: string) =>
        new WriterError(reason, undefined, settings.model);
      if (error instanceof Anthropic.APIUserAbortError)
        throw failed("aborted");
      if (error instanceof Anthropic.APIConnectionTimeoutError)
        throw failed("timeout");
      if (error instanceof Anthropic.APIConnectionError)
        throw failed("network");
      if (
        error instanceof Anthropic.AuthenticationError ||
        error instanceof Anthropic.PermissionDeniedError
      )
        throw failed("auth");
      if (error instanceof Anthropic.NotFoundError)
        throw failed("model-not-found");
      if (error instanceof Anthropic.RateLimitError)
        throw failed("rate-limit");
      if (error instanceof Anthropic.BadRequestError)
        throw failed("bad-request");
      if (error instanceof Anthropic.InternalServerError)
        throw failed("server");
      if (error instanceof Anthropic.APIError)
        throw failed("api-error");
      throw failed("error");
    }
    // Cache writes and reads are priced differently from plain input, so
    // they are kept apart; inputTokens stays the total of all three.
    const cacheWriteTokens = response.usage.cache_creation_input_tokens ?? 0;
    const cacheReadTokens = response.usage.cache_read_input_tokens ?? 0;
    const usage: ModelUsage = {
      model: response.model,
      inputTokens:
        response.usage.input_tokens + cacheWriteTokens + cacheReadTokens,
      outputTokens: response.usage.output_tokens,
      cacheWriteTokens,
      cacheReadTokens,
    };
    // Check why the model stopped before reading what it wrote.
    if (response.stop_reason === "refusal")
      throw new WriterError("refusal", usage);
    if (response.stop_reason !== "end_turn")
      throw new WriterError("cut-off", usage);
    // A reply can begin with reasoning blocks; the answer is the text.
    const text = response.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    if (!text.trim()) throw new WriterError("empty", usage);
    return { text, ...usage };
  };
}

let cached: { key: string; transport: Transport } | undefined;

// The transport the running app uses, or null when the feature is off.
export function configuredTransport(
  env: NodeJS.ProcessEnv = process.env,
): Transport | null {
  const settings = claudeSettings(env);
  if (!settings.on) return null;
  const key = [
    settings.apiKey,
    settings.baseURL,
    settings.model,
    settings.effort,
    settings.timeoutMs,
  ].join("\0");
  if (cached?.key !== key)
    cached = { key, transport: claudeTransport(settings) };
  return cached.transport;
}
