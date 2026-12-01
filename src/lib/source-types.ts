import { createHash } from "node:crypto";
import { DOCUMENTS, PASSAGES, TOPICS } from "./assistant/topics";
export type SourceDocument = {
  id: string;
  title: string;
  owner: string;
  dated: string;
  url: string;
  credit: string;
  origin?: string;
  scope?: string;
  versionId?: string;
};
export type SourcePassage = {
  id: string;
  docId: string;
  label: string;
  text: string;
};
export type Catalog = {
  documents: SourceDocument[];
  passages: SourcePassage[];
  version: string;
};
export function catalogOf(
  documents: SourceDocument[],
  passages: SourcePassage[],
): Catalog {
  return {
    documents,
    passages,
    version: createHash("sha256")
      .update(
        JSON.stringify({
          documents,
          passages,
          guides: TOPICS.map((t) => [t.id, t.summary, t.evidence]),
        }),
      )
      .digest("hex")
      .slice(0, 16),
  };
}
export const BUILTIN_CATALOG = catalogOf(DOCUMENTS, PASSAGES);

// Some PDFs store a space as an invisible control character. Left in, the
// words run together on screen and a phrase copied from the page no longer
// matches the stored text. Tabs and line breaks are kept. One replace, not a
// character loop: it runs for every passage, twice per question.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
export function readableText(text: string) {
  return text.replace(CONTROL_CHARACTERS, " ");
}

// A question that asks for a local fact (who holds a post now, a phone
// number, a safety data sheet, a chemical clean-up) is answered from the
// organisation's own documents only: a general regulation must not pass for
// its own procedure. Naming the campus ("at our campus", the university's
// name) is not such a question, so it no longer hides the regulations.
export const LOCAL_FACT =
  /current.*(?:director|officer)|who is.*(?:ehs|safety)|(?:phone|contact) number|\bSDS\b|safety data sheet|neutraliz|(?:chemical|acid|bleach|acetone).*(?:clean|spill)|(?:clean|spill).*(?:chemical|acid|bleach|acetone)/i;

export function eligiblePassages(question: string, catalog: Catalog) {
  const local = LOCAL_FACT.test(question);
  // "OSHA" is not on this list: people say it for the Tennessee reporting
  // duty too (TOSHA runs the state plan).
  const federal = /\bfederal\b|\bCFR\b/i.test(question);
  const state = /\bTOSHA\b|Tennessee.*(?:report|rule)/i.test(question);
  return catalog.passages.filter((p) => {
    const d = catalog.documents.find((d) => d.id === p.docId);
    if (!d) return false;
    if (local) return d.origin === "upload";
    // The organisation's own documents are always searched. "Federal" or
    // "Tennessee" only choose between the two bundled regulations; many
    // uploaded passages use those words themselves.
    if (d.origin === "upload") return true;
    if (federal && !state) return d.id === "cfr-1910-178";
    if (state && !federal) return d.id === "tn-0800-01-03-05";
    return true;
  });
}
