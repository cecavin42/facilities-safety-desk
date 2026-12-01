import type { IncidentRecord } from "./options";

export type NewIncident = Omit<IncidentRecord, "id" | "createdAt" | "status">;
export type QuestionLogEntry = {
  question: string;
  answered: boolean;
  askedAt: string;
  // Model use (migration 008); absent in browser-only data and old rows.
  modelWritten?: boolean;
  inputTokens?: number | null;
  outputTokens?: number | null;
  // Why an unanswered question is not listed to managers (wiring-107).
  scopeRule?: string | null;
};
export type AppData = {
  records: IncidentRecord[];
  questions: QuestionLogEntry[];
};
