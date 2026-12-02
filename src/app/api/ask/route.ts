import { answerWithLatestCatalog } from "@/lib/assistant/service";
import { ASK_ANSWER_BUDGET_MS, withDeadline } from "@/lib/assistant/time-budget";
import {
  requireUser,
  readBody,
  json,
  failure,
  HttpError,
} from "@/lib/server-access";
import { activeCatalog } from "@/lib/sources";
import { logRule, logStopReason } from "@/lib/assistant/answer";
import { database } from "@/lib/database";
import {
  checkQuestionLimit,
  holdQuestion,
  releaseQuestionHold,
} from "@/lib/question-limit";
import { PERSONAL_QUESTION_LOGGED } from "@/lib/question-log";
import { readQuestion } from "@/lib/assistant/question-input";
import {
  claudeSettings,
  modelCallLimits,
} from "@/lib/assistant/claude-settings";
// A model-written answer waits on one outside request (15 seconds at most by
// default). Without a model key the route answers in milliseconds.
export const maxDuration = 30;

const DAILY_LIMIT =
  "The daily limit for AI-written answers has been reached. This response shows the matching passages instead.";

// Model calls in the last 24 hours, counted from the question log: every row
// where the model was tried, except answers reused from memory. If the count
// cannot be read, no model call is made (the cost stays bounded).
async function modelLimitReached(userId: string): Promise<boolean> {
  if (!claudeSettings().on) return false;
  const limits = modelCallLimits();
  if ("problem" in limits) return true;
  try {
    const { rows } = await database().query<{ mine: string; total: string }>(
      "SELECT count(*) FILTER (WHERE asked_by = $1) AS mine, count(*) AS total FROM question_log WHERE asked_at > now() - interval '1 day' AND model_outcome IS NOT NULL AND model_outcome <> 'cached'",
      [userId],
    );
    return (
      Number(rows[0]?.mine) >= limits.perAccount ||
      Number(rows[0]?.total) >= limits.total
    );
  } catch {
    return true;
  }
}
export async function POST(request: Request) {
  // slow-path: one deadline for every outside wait of this question (stored
  // vectors, the question's embedding, the model), counted from now, so the
  // answer, its question_log row and the release of its hold are done inside
  // maxDuration.
  const deadline = Date.now() + ASK_ANSWER_BUDGET_MS;
  let hold: string | undefined;
  try {
    const user = await requireUser(request);
    const body = await readBody(request, 4096);
    const question = readQuestion(body.question);
    // Length in Unicode code points: an emoji or a rare letter is one
    // character to the person typing it, not two UTF-16 units.
    if (!question || [...question].length > 500)
      throw new HttpError("Please enter a question of 1 to 500 characters.");
    // A broken character code (a lone surrogate) would reach the model and
    // embeddings requests as-is while the log stored U+FFFD (safety-402).
    if (!question.isWellFormed())
      throw new HttpError("Please remove hidden characters from your question.");
    await checkQuestionLimit(user.id, (text, values) =>
      database().query(text, values),
    );
    // gate-18 race: questions sent at the same moment are counted and
    // reserved one at a time, so no more than the ceiling get through.
    hold = await holdQuestion(user.id, database());
    const catalog = await activeCatalog();
    // cost-302: past the day's model-call limit (per account or in all) the
    // question is answered from the passages, with a notice.
    const overLimit = await modelLimitReached(user.id);
    // If the sources change while the model writes, the step checks the
    // latest catalog and keeps or rebuilds the answer (finding answers-304).
    const {
      answer,
      trace,
      catalog: answeredFrom,
    } = await withDeadline(deadline, () =>
      answerWithLatestCatalog(
        question,
        request.signal,
        catalog,
        activeCatalog,
        overLimit ? null : undefined,
      ),
    );
    const result = overLimit
      ? {
          ...answer,
          notice: [answer.notice, DAILY_LIMIT].filter(Boolean).join(" "),
        }
      : answer;
    // safety-502: a question turned away as personal (pay, medical, a
    // decision about one person) is logged without its words. The account
    // stays on the row, so both limits above still count it.
    const rule = logRule(question, result);
    try {
      // The model columns record what each question cost, whether or not the
      // written answer was used.
      await database().query(
        "INSERT INTO question_log(question,answered,asked_by,model_written,model,model_outcome,input_tokens,output_tokens,scope_rule,stop_reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          rule ? PERSONAL_QUESTION_LOGGED : question,
          result.answered,
          user.id,
          result.method === "ai-written",
          trace?.model || null,
          trace ? trace.outcome : null,
          trace ? trace.inputTokens : null,
          trace ? trace.outputTokens : null,
          rule,
          logStopReason(question, result, answeredFrom, request.signal.aborted),
        ],
      );
    } catch {
      return json({
        ...result,
        notice: [
          result.notice,
          "This response could not be added to the question statistics.",
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
    return json(result);
  } catch (error) {
    return failure(error);
  } finally {
    // The log row is written (or the answer failed): the hold goes.
    await releaseQuestionHold(hold, (text, values) =>
      database().query(text, values),
    );
  }
}
