// Backlog test for finding answers-304 (big run, Nov 30, 2026). Written by
// Claude. If the sources change while a question waits on the model, the
// route threw the written answer away and showed the plain keyword answer.
// Every text is made up (Northfield, 555-01xx, 1979). Tests marked [guard]
// passed before the change and must keep passing.
import test from "node:test";
import assert from "node:assert/strict";
import * as service from "../../src/lib/assistant/service";
import { catalogOf, type Catalog } from "../../src/lib/source-types";
import { CATALOG, MOLD_QUESTION, fake, full, point, upload } from "./_writer-fixtures";

type Latest = (
  question: string,
  signal: AbortSignal | undefined,
  catalog: Catalog,
  latest: () => Promise<Catalog>,
  transport?: unknown,
  semantic?: null,
) => Promise<{
  answer: { method: string; notice?: string; evidence: { id: string }[] };
  trace?: service.ModelTrace;
}>;
const answerWithLatestCatalog = (service as unknown as { answerWithLatestCatalog?: Latest })
  .answerWithLatestCatalog;

const written = () =>
  fake(
    full(
      point("Report suspected mold to Facilities Services at 555-0142."),
      point("Facilities inspects a reported area within 2 business days.", ["P1"], "Response time"),
    ),
  );

// A source added while the model writes; the mold passage is unchanged.
const ADDED = catalogOf(
  [...CATALOG.documents, upload("nf-boiler", "Northfield Boiler Log", "Adopted May 2, 1979")],
  [
    ...CATALOG.passages,
    { id: "nf-boiler-1", docId: "nf-boiler", label: "page 1", text: "The boiler room log is signed each shift. Questions go to 555-0177." },
  ],
);
// The mold procedure retired while the model writes.
const RETIRED = catalogOf(
  CATALOG.documents.filter((d) => d.id !== "nf-mold"),
  CATALOG.passages.filter((p) => p.docId !== "nf-mold"),
);

test("[answers-304] the service offers one step that checks the catalog after the model", () => {
  assert.equal(typeof answerWithLatestCatalog, "function");
});

test("[answers-304] a written answer whose passages are all still active is kept when another source is added", async () => {
  assert.ok(answerWithLatestCatalog);
  const model = written();
  const { answer, trace } = await answerWithLatestCatalog(
    MOLD_QUESTION, undefined, CATALOG, async () => ADDED, model.transport, null,
  );
  assert.equal(model.calls.length, 1);
  assert.equal(answer.method, "ai-written");
  assert.equal(trace?.outcome, "written");
});

test("[answers-304] when a cited source is retired, the answer is rebuilt without a second model call and the log says why", async () => {
  assert.ok(answerWithLatestCatalog);
  const model = written();
  const { answer, trace } = await answerWithLatestCatalog(
    MOLD_QUESTION, undefined, CATALOG, async () => RETIRED, model.transport, null,
  );
  assert.equal(model.calls.length, 1);
  assert.notEqual(answer.method, "ai-written");
  assert.ok(answer.evidence.every((e) => !e.id.startsWith("nf-mold")));
  assert.match(answer.notice ?? "", /source collection changed/);
  assert.equal(trace?.outcome, "discarded-catalog-changed");
  assert.equal(trace?.inputTokens, 900);
});

test("[answers-304] the ask route uses that step instead of the plain keyword answer", async () => {
  const { readFile } = await import("node:fs/promises");
  const route = await readFile(new URL("../../src/app/api/ask/route.ts", import.meta.url), "utf8");
  assert.match(route, /answerWithLatestCatalog\(/);
  assert.doesNotMatch(route, /answerFromTopics\(/);
});

test("[guard] with no change in the catalog the answer is the plain answerWithTrace result", async () => {
  const fn = answerWithLatestCatalog ?? ((q: string, s: AbortSignal | undefined, c: Catalog, _l: unknown, t?: unknown) =>
    service.answerWithTrace(q, s, c, t as never, null));
  const { answer, trace } = await fn(MOLD_QUESTION, undefined, CATALOG, async () => CATALOG, written().transport, null);
  const plain = await service.answerWithTrace(MOLD_QUESTION, undefined, CATALOG, written().transport, null);
  assert.deepEqual(answer, plain.answer);
  assert.deepEqual(trace, plain.trace);
});
