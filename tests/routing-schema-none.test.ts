import test from "node:test";
import assert from "node:assert/strict";
import * as protocol from "../src/lib/assistant/model-protocol";
import { parseRouting } from "../src/lib/assistant/model-protocol";

// answers-504: the schema sent to the local model must never offer an id that
// parseRouting then rejects (the old placeholder "none").
type Schema = { properties: Record<string, { maxItems?: number; items: { enum?: string[] } }> };
const build = (topics: string[], passages: string[]): Schema => {
  const fn = (protocol as Record<string, unknown>).routingSchema;
  assert.equal(typeof fn, "function", "routingSchema(topics, passages) is exported");
  return (fn as (t: string[], p: string[]) => Schema)(topics, passages);
};

test("answers-504: empty lists give a schema with no placeholder id, and every schema-valid reply parses", () => {
  const schema = build([], []);
  assert.ok(!JSON.stringify(schema).includes('"none"'));
  assert.equal(schema.properties.topicIds.maxItems, 0);
  assert.equal(schema.properties.passageIds.maxItems, 0);
  assert.deepEqual(
    parseRouting('{"topicIds":[],"passageIds":[],"fullyCovered":false}', [], []),
    { topicIds: [], passageIds: [], fullyCovered: false },
  );
});

test("answers-504 guard: non-empty lists keep exact enums and limits; unknown ids still rejected", () => {
  const topics = ["northfield-ladders-1979"];
  const passages = ["northfield-p1", "northfield-p2"];
  const schema = build(topics, passages);
  assert.deepEqual(schema.properties.topicIds.items.enum, topics);
  assert.deepEqual(schema.properties.passageIds.items.enum, passages);
  assert.equal(schema.properties.topicIds.maxItems, 4);
  assert.equal(schema.properties.passageIds.maxItems, 3);
  assert.throws(() => parseRouting('{"topicIds":[],"passageIds":["none"],"fullyCovered":false}', [], []));
  assert.throws(() => parseRouting('{"topicIds":["none"],"fullyCovered":false}', passages, []));
  assert.throws(() => parseRouting('{"topicIds":[],"passageIds":["northfield-p9"],"fullyCovered":false}', passages, topics));
});
