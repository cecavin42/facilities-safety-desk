// Written by Claude (big run, task fix-wave2-102, Nov 30, 2026).
// Finding wave2-102: the live code (0f07525) stopped every "go / get / return
// ... back to work" question before the model. On run/integration the
// one-person rule read only lower-case verbs and capitalised names, and its
// list of health words missed common injuries, so a question in capital
// letters, a name in lower case, or "hit his head", "cut his hand" reached
// search and the model. Names, places and numbers are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { needsIndividualDecision } from "../../src/lib/assistant/answer";
import { answerWithTrace } from "../../src/lib/assistant/service";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import { fake } from "./_writer-fixtures";

const STOPPED_ON_LIVE = [
  // capital letters
  "CAN PAT GO BACK TO WORK AFTER HIS INJURY?",
  "CAN MY COWORKER GET BACK TO WORK TOMORROW AFTER HER SURGERY?",
  // a name in lower case
  "can pat go back to work after his surgery?",
  "should dana from Northfield get back to work after the fall?",
  // each injury word
  "Can Pat go back to work after the shelf hit him?",
  "Can Pat go back to work with a knot on his head?",
  "Can Pat go back to work with a deep cut on his hand?",
  "Can Pat get back to work after the burn from the kettle?",
  "Can Pat go back to work if the scrape starts to bleed again?",
  "Can Pat go back to work while the pain in his wrist lasts?",
  "Can Pat go back to work after a bump against the shelf?",
  "Pat came back from lunch drunk. Can he go back to work?",
  "Pat smells of alcohol. Can he go back to work this afternoon?",
];

test("[wave2-102] every wording the live code stopped is a one-person decision again", () => {
  assert.deepEqual(
    STOPPED_ON_LIVE.filter((q) => !needsIndividualDecision(q)),
    [],
  );
});

test("[wave2-102] these wordings stop before the model", async () => {
  const model = fake(() => {
    throw new Error("the model must not be called");
  });
  for (const q of STOPPED_ON_LIVE) {
    const { answer } = await answerWithTrace(q, undefined, BUILTIN_CATALOG, model.transport, null);
    assert.equal(answer.answered, false, q);
  }
  assert.equal(model.calls.length, 0);
});

// Guards: the policy questions the earlier fixes freed on purpose still go
// through, also in capital letters.
test("[wave2-102 guard] a general policy question with no one person still goes through", () => {
  const freed = [
    "What is the return to work policy?",
    "WHAT IS THE RETURN TO WORK POLICY AFTER AN INJURY?",
    "What is the Northfield go back to work policy after a cut or a burn?",
    "Can Employees return to work after an injury without a note?",
    "CAN EMPLOYEES GO BACK TO WORK AFTER AN INJURY WITHOUT A NOTE?",
    "can staff go back to work after a head injury?",
    "Will Facilities return to work on the broken railing after the accident report?",
    "I forgot my badge. Can I still get back to work in the lab?",
    "What paperwork do I need before I go back to work after a work injury?",
    "One of my staff had a couple of drinks at lunch. Can I let him go back to work?",
    "Can I operate a forklift again without refresher training after three years?",
  ];
  assert.deepEqual(
    freed.filter((q) => needsIndividualDecision(q)),
    [],
  );
});
