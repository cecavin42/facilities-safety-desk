// What model-written answers cost, from the tokens each question records in
// question_log (migration 008). The evaluation script prices its own runs
// with the same table, and `npm run report:cost` prices the app's real use.

// US dollars per million tokens, input and output, for prompts up to 100,000
// tokens. Read on 2026-11-03; check the current price list before quoting.
export const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-opus-5-5": [4, 20],
};

/** Dollars for these tokens on this model, or undefined when the price is not listed. */
export function tokenCost(model: string, inputTokens: number, outputTokens: number) {
  const price = PRICES[model];
  return price ? (inputTokens * price[0] + outputTokens * price[1]) / 1e6 : undefined;
}

/** One question_log row, as far as cost is concerned. */
export type UsageRow = {
  model: string | null;
  asked_at: Date | string;
  input_tokens: number | null;
  output_tokens: number | null;
};

export type CostLine = {
  day: string;
  model: string;
  questions: number;
  inputTokens: number;
  outputTokens: number;
  // undefined when the model's price is not listed
  costUsd: number | undefined;
};

/**
 * Sums the logged tokens per day (UTC) and model and prices them. Rows with no
 * model never reached a model and cost nothing, so they are left out.
 */
export function costReport(rows: UsageRow[]): CostLine[] {
  const lines = new Map<string, CostLine>();
  for (const row of rows) {
    if (!row.model) continue;
    const day = new Date(row.asked_at).toISOString().slice(0, 10);
    const key = `${day} ${row.model}`;
    const line =
      lines.get(key) ??
      { day, model: row.model, questions: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    line.questions += 1;
    line.inputTokens += row.input_tokens ?? 0;
    line.outputTokens += row.output_tokens ?? 0;
    lines.set(key, line);
  }
  return [...lines.values()]
    .map((line) => ({ ...line, costUsd: tokenCost(line.model, line.inputTokens, line.outputTokens) }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.model.localeCompare(b.model));
}
