// One question, one deadline (slow-path, Nov 30, 2026). The ask route stops
// at 30 seconds (maxDuration in src/app/api/ask/route.ts). Each outside wait
// of a question has its own limit: the stored vectors and the question's
// embedding (up to 7 s each) and the model (up to 20 s). Added up, with a
// second pass after a library change, they could pass 30 s, and the platform
// would then end the request before the answer was sent and before the paid
// model call was written to question_log. The route now sets one deadline
// when a question arrives; every outside wait reads it here and ends by it.
//
// The deadline travels with the request through AsyncLocalStorage, so the
// steps between the route and the waits pass nothing new. Outside a deadline
// (scripts, the indexer, tests that set none) each wait keeps its own limit.
import { AsyncLocalStorage } from "node:async_hooks";

// Every outside wait of a question ends this long after the request arrived.
// About 6 seconds of the route's 30 stay for the library check after the
// answer, the question log row and the reply.
export const ASK_ANSWER_BUDGET_MS = 24_000;
// A model call with less time than this left is not started: it could not
// finish, and a cut call may still be billed.
export const MIN_MODEL_MS = 2000;

const current = new AsyncLocalStorage<number>();

// Runs work with every outside wait inside it ending by `deadline` (a time
// from Date.now()).
export function withDeadline<T>(deadline: number, work: () => Promise<T>): Promise<T> {
  return current.run(deadline, work);
}

// How long a wait whose own limit is `own` milliseconds may last now: its own
// limit, or the time left before the question's deadline when that is
// shorter. Never below 0.
export function waitLimit(own: number): number {
  const deadline = current.getStore();
  if (deadline === undefined) return own;
  return Math.max(0, Math.min(own, deadline - Date.now()));
}
