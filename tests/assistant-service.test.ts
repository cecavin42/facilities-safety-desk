import test from "node:test";
import assert from "node:assert/strict";
import { answerQuestion } from "../src/lib/assistant/service";
import { POST } from "../src/app/api/ask/route";

test("request boundaries reject malformed, large and cross-site bodies after authentication", async () => {
  const { readBody, HttpError } = await import("../src/lib/server-access");
  const original = process.env.BETTER_AUTH_URL;
  process.env.BETTER_AUTH_URL = "http://localhost";
  try {
    for (const [body, headers, expected] of [
      ["{", { "Content-Type": "application/json" }, 400],
      ["x".repeat(5000), { "Content-Type": "application/json" }, 413],
      [
        JSON.stringify({ question: "test" }),
        {
          "Content-Type": "application/json",
          Origin: "https://example.invalid",
        },
        403,
      ],
      ["test", { "Content-Type": "text/plain" }, 415],
    ] as const) {
      await assert.rejects(
        () =>
          readBody(
            new Request("http://localhost/api/ask", {
              method: "POST",
              headers,
              body,
            }),
            4096,
          ),
        (e: unknown) => e instanceof HttpError && e.status === expected,
      );
    }
    assert.equal(
      (
        await POST(
          new Request("http://localhost/api/ask", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: "" }),
          }),
        )
      ).status,
      401,
    );
  } finally {
    if (original === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = original;
  }
});

// robustness-305: a signed-out caller gets 401 for every bad body, so the
// route checks sign-in before it reads or judges the body.
test("signed-out POSTs with bad bodies get 401 before the body is read", async () => {
  const original = process.env.BETTER_AUTH_URL;
  process.env.BETTER_AUTH_URL = "http://localhost";
  try {
    for (const [label, body, headers] of [
      ["malformed JSON", "{", { "Content-Type": "application/json" }],
      [
        "oversized body",
        "x".repeat(5000),
        { "Content-Type": "application/json" },
      ],
      [
        "cross-site origin",
        JSON.stringify({ question: "Northfield boiler room, 555-0142, 1979?" }),
        {
          "Content-Type": "application/json",
          Origin: "https://northfield.invalid",
        },
      ],
      ["plain text", "Northfield 1979", { "Content-Type": "text/plain" }],
    ] as const) {
      const response = await POST(
        new Request("http://localhost/api/ask", {
          method: "POST",
          headers,
          body,
        }),
      );
      assert.equal(response.status, 401, label);
    }
  } finally {
    if (original === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = original;
  }
});

test("malformed AI output and network failure preserve source-based fallback", async () => {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    process.env.ASSISTANT_OLLAMA_MODEL = "test-local";
    global.fetch = async () =>
      Response.json({
        message: { content: '{"topicIds":["fabricated"],"fullyCovered":true}' },
      });
    const invalid = await answerQuestion(
      "How often should a forklift be inspected? malformed test",
    );
    assert.equal(invalid.method, "source-guide");
    assert.match(invalid.notice!, /unavailable/);
    global.fetch = async () => {
      throw new Error("sensitive backend detail");
    };
    const offline = await answerQuestion(
      "How often should a forklift be inspected? offline test",
    );
    assert.equal(offline.answered, true);
    assert.doesNotMatch(JSON.stringify(offline), /sensitive backend/);
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
});

// robustness-301: each model test counts the calls to the local model and
// checks the method, so it fails if the model call is skipped or short-cut.
function countingModel(content: string) {
  const counter = { calls: 0 };
  global.fetch = async () => {
    counter.calls += 1;
    return Response.json({ message: { content } });
  };
  return counter;
}

test("AI evidence selection can only return exact supplied passages", async () => {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    process.env.ASSISTANT_OLLAMA_MODEL = "test-evidence";
    const model = countingModel(
      '{"topicIds":[],"passageIds":["not-supplied"],"fullyCovered":true}',
    );
    const invalid = await answerQuestion(
      "What are the rules for charging batteries?",
    );
    assert.equal(model.calls, 1, "the model must be asked exactly once");
    assert.equal(invalid.method, "source-search");
    assert.match(invalid.notice ?? "", /unavailable/);
    assert.ok(!invalid.evidence.some((e) => e.id === "not-supplied"));
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
});
test("model selection cannot discard the strong search evidence", async () => {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    // A selected guide whose evidence lacks the strong passage: only the
    // evidence-preserving guard in answerQuestion keeps cfr-1910-178-38.
    process.env.ASSISTANT_OLLAMA_MODEL = "test-preserve-evidence-topic";
    const topicModel = countingModel(
      '{"topicIds":["inspection"],"passageIds":[],"fullyCovered":false}',
    );
    const withTopic = await answerQuestion(
      "Is smoking allowed in a forklift battery charging area?",
    );
    assert.equal(topicModel.calls, 1, "the model must be asked exactly once");
    assert.equal(withTopic.method, "ai-assisted");
    assert.equal(withTopic.answered, false);
    assert.ok(withTopic.evidence.some((e) => e.id === "cfr-1910-178-38"));

    // Guard for what must not change: a passage-only selection still keeps it.
    process.env.ASSISTANT_OLLAMA_MODEL = "test-preserve-evidence";
    const passageModel = countingModel(
      '{"topicIds":[],"passageIds":["cfr-1910-178-37"],"fullyCovered":false}',
    );
    const withPassage = await answerQuestion(
      "Is smoking allowed in a forklift battery charging area?",
    );
    assert.equal(passageModel.calls, 1, "the model must be asked exactly once");
    assert.equal(withPassage.method, "ai-assisted");
    assert.ok(withPassage.evidence.some((e) => e.id === "cfr-1910-178-38"));
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
});
test("a broad model-selected guide cannot hide specific retrieved evidence", async () => {
  const originalFetch = global.fetch;
  const originalModel = process.env.ASSISTANT_OLLAMA_MODEL;
  try {
    process.env.ASSISTANT_OLLAMA_MODEL = "test-guide-evidence";
    const model = countingModel(
      '{"topicIds":["inspection"],"passageIds":[],"fullyCovered":true}',
    );
    const result = await answerQuestion(
      "Is smoking allowed in a forklift battery charging area?",
    );
    assert.equal(model.calls, 1, "the model must be asked exactly once");
    assert.equal(result.method, "ai-assisted");
    assert.equal(result.outcome, "partial");
    assert.equal(result.answered, false);
    assert.ok(result.evidence.some((e) => e.id === "cfr-1910-178-38"));
  } finally {
    global.fetch = originalFetch;
    if (originalModel === undefined) delete process.env.ASSISTANT_OLLAMA_MODEL;
    else process.env.ASSISTANT_OLLAMA_MODEL = originalModel;
  }
});
