// gate-18: one account can ask only so many questions an hour, because each
// question can be a paid model call. The count is the account's own rows in
// question_log of the last hour. The ceiling is set with
// ASSISTANT_QUESTIONS_PER_HOUR (a whole number of 1 or more); anything else
// keeps the default. Written by Claude (big run, ws3-4, Nov 30, 2026).
import { HttpError } from "./server-access";

export const DEFAULT_QUESTIONS_PER_HOUR = 60;

export function questionsPerHour(
  value: string | undefined = process.env.ASSISTANT_QUESTIONS_PER_HOUR,
): number {
  const text = (value ?? "").trim();
  if (!/^\d+$/.test(text)) return DEFAULT_QUESTIONS_PER_HOUR;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= 1 ? n : DEFAULT_QUESTIONS_PER_HOUR;
}

type Query = (
  text: string,
  values: unknown[],
) => Promise<{ rows: { n: number | string }[] }>;

/** Throws a plain 429 when this account has reached its hourly ceiling. */
export async function checkQuestionLimit(
  userId: string,
  query: Query,
  limit = questionsPerHour(),
): Promise<void> {
  const {
    rows: [row],
  } = await query(
    "SELECT count(*)::int AS n FROM question_log WHERE asked_by = $1 AND asked_at > now() - interval '1 hour'",
    [userId],
  );
  if (Number(row?.n ?? 0) >= limit)
    throw new HttpError(
      `You have asked ${limit} questions in the last hour, the most one account can ask. Please try again later. In an emergency, call 911.`,
      429,
    );
}
