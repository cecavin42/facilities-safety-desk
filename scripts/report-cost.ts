// Prints what model-written answers have cost, per day and model, from the
// tokens question_log records (migration 008). It only reads the log, from
// the database named by DATABASE_URL in the environment.
//
//   npm run report:cost
//   npm run report:cost -- --days 7
//
// Prices come from src/lib/assistant/model-cost.ts; check them against the
// current price list before quoting a figure.
import { Pool } from "pg";
import { costReport, type UsageRow } from "../src/lib/assistant/model-cost";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the database to read.");
  const i = process.argv.indexOf("--days");
  const days = i > 0 ? Number(process.argv[i + 1]) : 30;
  if (!Number.isInteger(days) || days < 1) throw new Error("--days must be a whole number of 1 or more.");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const { rows } = await pool.query<UsageRow>(
      "SELECT model, asked_at, input_tokens, output_tokens FROM question_log WHERE model IS NOT NULL AND asked_at >= now() - make_interval(days => $1) ORDER BY asked_at",
      [days],
    );
    const report = costReport(rows);
    console.log(`Model-written answers in the last ${days} day(s), cost in US dollars:`);
    if (!report.length) console.log("  none");
    for (const line of report)
      console.log(
        `  ${line.day}  ${line.model.padEnd(20)} ${String(line.questions).padStart(5)} questions  ${String(line.inputTokens).padStart(9)} in  ${String(line.outputTokens).padStart(8)} out  ${line.costUsd === undefined ? "price not listed" : "$" + line.costUsd.toFixed(5)}`,
      );
    const total = report.reduce((n, l) => n + (l.costUsd ?? 0), 0);
    console.log(`  Total (listed prices only): $${total.toFixed(5)}`);
  } finally {
    await pool.end();
  }
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : "The cost report failed.");
  process.exitCode = 1;
});
