// Written by Claude (big run task fix-ux-201, Nov 30, 2026). Finding: ux-201.
// The assistant read the reply body as JSON before checking the status and then
// showed error.message for any Error, so a plain-text 504 or a lost connection put
// a programmer's parse error ("Unexpected token ... is not valid JSON", "fetch failed")
// in the alert box, and the friendly fallback could never appear.
// Invented fixtures only (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import SafetyAssistant from "../../../src/components/SafetyAssistant";
import { readAskResponse, askErrorMessage, COULD_NOT_REACH, DID_NOT_ANSWER } from "../../../src/lib/assistant/ask-response";

const technical = /JSON|Unexpected token|fetch failed|Failed to fetch|Load failed|SyntaxError|TypeError/;

async function messageFor(response: Response): Promise<string> {
  try {
    await readAskResponse(response);
  } catch (error) {
    return askErrorMessage(error);
  }
  throw new Error("expected readAskResponse to throw");
}

test("[ux-201] a plain-text 504 (platform timeout) shows a plain sentence, not a parse error", async () => {
  const message = await messageFor(new Response("An error occurred with your deployment", { status: 504, headers: { "content-type": "text/plain" } }));
  assert.doesNotMatch(message, technical);
  assert.equal(message, DID_NOT_ANSWER);
  assert.match(message, /question is kept/i);
});

test("[ux-201] a lost connection (fetch rejects with TypeError) shows the could-not-reach text", () => {
  for (const error of [new TypeError("fetch failed"), new TypeError("Failed to fetch"), new SyntaxError("Unexpected token 'A'")]) {
    const message = askErrorMessage(error);
    assert.equal(message, COULD_NOT_REACH);
    assert.doesNotMatch(message, technical);
  }
});

test("[ux-201] a 401 with no JSON body asks the person to sign in again", async () => {
  const message = await messageFor(new Response("", { status: 401 }));
  assert.match(message, /sign in again/i);
  assert.doesNotMatch(message, technical);
});

test("[ux-201] a 200 with a non-JSON body is an incomplete response, not a parse error", async () => {
  const message = await messageFor(new Response("<html>Northfield proxy page</html>", { status: 200, headers: { "content-type": "text/html" } }));
  assert.match(message, /incomplete response/i);
  assert.doesNotMatch(message, technical);
});

// Guards: what must not change.
test("[ux-201 guard] the server's own JSON error text is still shown (for example the hourly limit)", async () => {
  const serverText = "Northfield demo limit reached for 1979. Please try again in an hour.";
  const message = await messageFor(Response.json({ error: serverText }, { status: 429 }));
  assert.equal(message, serverText);
});

test("[ux-201 guard] a non-string error field is not shown raw", async () => {
  const message = await messageFor(Response.json({ error: { code: "X", detail: "555-0142" } }, { status: 500 }));
  assert.equal(message, DID_NOT_ANSWER);
});

test("[ux-201 guard] a good JSON reply comes back unchanged", async () => {
  const body = { answered: true, sections: [], evidence: [], message: "Northfield" };
  assert.deepEqual(await readAskResponse(Response.json(body)), body);
});

test("[ux-201 guard] the component uses the helpers and no longer shows error.message for any Error", () => {
  const source = readFileSync(new URL("../../../src/components/SafetyAssistant.tsx", import.meta.url), "utf8");
  assert.match(source, /readAskResponse\(response\)/);
  assert.match(source, /askErrorMessage\(error\)/);
  assert.doesNotMatch(source, /error instanceof Error \? error\.message/);
  assert.doesNotMatch(source, /await response\.json\(\)/);
});

test("[ux-201 guard] the assistant page still renders", () => {
  const page = renderToStaticMarkup(createElement(SafetyAssistant, { sources: [] }));
  assert.match(page, /Safety assistant/);
});
