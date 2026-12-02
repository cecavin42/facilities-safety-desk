import assert from "node:assert/strict";

// robustness-402: a "not cited after retiring" check only means something if
// the same question cited the document while it was active. Ask first, require
// the citation, then retire and require it gone.
export async function checkRetirementRemovesCitation(opts: {
  question: string;
  documentId: string;
  ask: (question: string) => Promise<{ evidence: { documentId: string }[] }>;
  retire: () => Promise<void>;
}) {
  const cites = (r: { evidence: { documentId: string }[] }) =>
    r.evidence.some((e) => e.documentId === opts.documentId);
  assert.ok(
    cites(await opts.ask(opts.question)),
    `${opts.documentId} is not cited for the question while it is active`,
  );
  await opts.retire();
  assert.ok(
    !cites(await opts.ask(opts.question)),
    `${opts.documentId} is still cited after it is retired`,
  );
}
