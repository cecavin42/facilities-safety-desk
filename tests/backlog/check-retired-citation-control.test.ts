// robustness-402: test:sources asked the forklift question only after the
// bundled document was retired and checked that it was not cited. If the
// question never cited that document (an empty catalog, a scope or topic
// change), the check still passed. The shared step now asks first while the
// document is active and requires the citation, then retires and requires it
// gone. Written by Claude (Nov 30, 2026). Fakes only: no server, no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRetirementRemovesCitation } from "../../scripts/source-retirement-check";

const DOC = "northfield-1979-lift";
const QUESTION = "How often does the Northfield lift have to be inspected?";

const fakeDesk = (citesWhileActive: boolean, citesWhileRetired: boolean) => {
  let retired = false;
  const asked: string[] = [];
  return {
    asked,
    get retired() {
      return retired;
    },
    ask: async (question: string) => {
      asked.push(`${retired ? "retired" : "active"}:${question}`);
      const cites = retired ? citesWhileRetired : citesWhileActive;
      return {
        evidence: cites
          ? [{ documentId: DOC }, { documentId: "northfield-555-0142" }]
          : [{ documentId: "northfield-555-0142" }],
      };
    },
    retire: async () => {
      retired = true;
    },
  };
};

test("[robustness-402] the check fails when the question never cited the document, even while active", async () => {
  const desk = fakeDesk(false, false);
  await assert.rejects(
    checkRetirementRemovesCitation({ question: QUESTION, documentId: DOC, ask: desk.ask, retire: desk.retire }),
    /while it is active/,
  );
  assert.equal(desk.retired, false, "nothing is retired when the positive control fails");
});

test("[robustness-402] guard: the check passes when the active document is cited and the retired one is not", async () => {
  const desk = fakeDesk(true, false);
  await checkRetirementRemovesCitation({ question: QUESTION, documentId: DOC, ask: desk.ask, retire: desk.retire });
  assert.deepEqual(desk.asked, [`active:${QUESTION}`, `retired:${QUESTION}`]);
  assert.equal(desk.retired, true);
});

test("[robustness-402] guard: the check still fails when a retired document is cited", async () => {
  const desk = fakeDesk(true, true);
  await assert.rejects(
    checkRetirementRemovesCitation({ question: QUESTION, documentId: DOC, ask: desk.ask, retire: desk.retire }),
    /after it is retired/,
  );
});
