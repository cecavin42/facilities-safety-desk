// Ported by Claude (task 06, Nov 28, 2026) from forrest/quality-pass:tests/quality-check-schema.test.ts,
// adapted to run against the live code (0f07525). It must fail there.
// Backlog row: check-03. See 57_Sandbox_Prep_2026-11-28/06_overhaul_backlog/BACKLOG.md.
// The schema sent with each call allows only what the check accepts: tags of
// passages that were sent, and at least one of them per point. Made-up text.
import test from "node:test";
import assert from "node:assert/strict";
import { BUILTIN_CATALOG } from "../../src/lib/source-types";
import {
  writeFromPassages,
  type ModelCall,
  type WriterPassage,
} from "../../src/lib/assistant/written-answer";

const passage = (tag: string): WriterPassage => ({
  tag,
  id: tag.toLowerCase(),
  title: "Northfield Mold Response Procedure",
  publisher: "Northfield College (fictional)",
  dated: "2026 edition",
  label: "page 2",
  text: "Report suspected mold to Facilities Services at 555-0142. Facilities inspects a reported area within 2 business days.",
  upload: true,
});

async function schemaSent(passages: WriterPassage[]) {
  const calls: ModelCall[] = [];
  await writeFromPassages("How do I report mold?", passages, BUILTIN_CATALOG, async (call) => {
    calls.push(call);
    return { text: JSON.stringify({ supported: "none", points: [], not_covered: "" }), model: "stand-in-model", inputTokens: 1, outputTokens: 1 };
  });
  assert.equal(calls.length, 1);
  const schema = calls[0].schema as {
    properties: { points: { items: { properties: { cites: { minItems?: number; items: { enum: string[] } } } } } };
  };
  return schema.properties.points.items.properties.cites;
}

test("[check-03] the schema for two passages allows exactly their tags, and at least one per point", async () => {
  const cites = await schemaSent([passage("P1"), passage("P2")]);
  assert.deepEqual(cites.items.enum, ["P1", "P2"]);
  assert.equal(cites.minItems, 1);
});

test("[check-03] the schema follows the passages of each call", async () => {
  assert.deepEqual((await schemaSent([passage("P1")])).items.enum, ["P1"]);
  const eight = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"];
  assert.deepEqual((await schemaSent(eight.map(passage))).items.enum, eight);
});
