// Shared made-up fixtures for the backlog tests of the assistant, copied by
// Claude (task 06, Nov 28, 2026) from tests/assistant-claude.test.ts of the
// live code (0f07525), lines 10-102, and exported. Every text is invented.
import { BUILTIN_CATALOG, catalogOf } from "../../src/lib/source-types";
import {
  checkReply,
  type ModelCall,
  type Transport,
  type WriterPassage,
} from "../../src/lib/assistant/written-answer";

export const upload = (id: string, title: string, dated: string) => ({
  id,
  title,
  owner: "Northfield College (fictional)",
  dated: `${dated} · version 1`,
  url: "https://example.invalid/" + id,
  credit: "Fictional text for tests.",
  origin: "upload",
  scope: "Fictional college policy",
});
export const MOLD =
  "Report suspected mold to Facilities Services at 555-0142 or facilities@northfield.example. Facilities inspects a reported area within 2 business days. Do not disturb visible mold. An area larger than 10 square feet is handled by a licensed contractor.";
export const INJURY =
  "An employee who is hurt at work tells a supervisor immediately and completes the First Report form within 24 hours. The college provides a panel of three clinics for treatment. If the employee is admitted to a hospital, the supervisor calls Risk Management the same day.";
export const NOTICE =
  "An injured employee chooses a treating provider from the posted panel of five clinics. Bring the Choice of Provider form to the first visit.";
export const CATALOG = catalogOf(
  [
    ...BUILTIN_CATALOG.documents,
    upload("nf-mold", "Northfield Mold Response Procedure", "Adopted March 3, 2025"),
    upload("nf-injury", "Northfield Employee Injury Guide", "2026 edition"),
    upload("nf-notice", "Northfield Workers' Compensation Notice", "Effective July 1, 2019"),
  ],
  [
    ...BUILTIN_CATALOG.passages,
    { id: "nf-mold-1", docId: "nf-mold", label: "page 2", text: MOLD },
    { id: "nf-injury-1", docId: "nf-injury", label: "page 4", text: INJURY },
    { id: "nf-notice-1", docId: "nf-notice", label: "page 1", text: NOTICE },
  ],
);

export const MOLD_QUESTION = "How do I report mold, and how fast does Facilities inspect it?";
export const reply = (value: unknown) => JSON.stringify(value);
export const point = (text: string, cites = ["P1"], heading = "Reporting mold") => ({
  heading,
  text,
  cites,
});
export const full = (...points: unknown[]) =>
  reply({ supported: "full", points, not_covered: "" });

// A stand-in model: records what it was sent and answers with a fixed text.
export function fake(text: string | (() => never)) {
  const calls: ModelCall[] = [];
  const transport: Transport = async (call) => {
    calls.push(call);
    if (typeof text === "function") text();
    return {
      text: text as string,
      model: "stand-in-model",
      inputTokens: 900,
      outputTokens: 120,
    };
  };
  return { transport, calls };
}

export const passage = (tag: string, text: string, extra: Partial<WriterPassage> = {}) => ({
  tag,
  id: tag.toLowerCase(),
  title: "Northfield Mold Response Procedure",
  publisher: "Northfield College (fictional)",
  dated: "Adopted March 3, 2025",
  label: "page 2",
  text,
  upload: true,
  ...extra,
});
export const SENT = [
  passage("P1", MOLD),
  passage("P2", INJURY, { title: "Northfield Employee Injury Guide", label: "page 4" }),
];
export const check = (value: unknown, question = MOLD_QUESTION) =>
  checkReply(typeof value === "string" ? value : reply(value), question, SENT);
export const reasonOf = (value: unknown, question?: string) => {
  const r = check(value, question);
  return r.ok ? "ok" : r.reason;
};

