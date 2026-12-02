// gate-19 / efficiency-101: the library is read from the database once, not
// twice per question. A version's passages never change after upload, so while
// the same versions are active the catalog read before is reused. Guards: a
// library change (a changed row, another version) is still read in full and
// gives a new catalog version, so the ask route's change check keeps working.
// A stand-in database only; invented fixtures (Northfield, 555-01xx, 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { activeCatalog } from "../../src/lib/sources";

function standIn() {
  const rows = [
    {
      id: "nf-v-1",
      row: "100",
      document_id: "nf-boiler",
      title: "Northfield Boiler Room Procedure",
      publisher: "Northfield College (fictional)",
      revision: "1979",
      version: 1,
      source_url: "https://example.invalid/nf-boiler",
      scope: "Fictional college policy",
      credit: "Fictional text for tests.",
      origin: "upload",
      passages: [
        {
          id: "nf-boiler-1",
          docId: "nf-boiler",
          label: "page 1",
          text: "Report a boiler leak in Northfield Hall to Facilities at 555-0142.",
        },
      ],
    },
  ];
  const texts: string[] = [];
  const query = async (text: string) => {
    texts.push(text);
    return {
      rows: /\bpassages\b/.test(text)
        ? rows
        : rows.map((r) => ({ id: r.id, row: r.row })),
    };
  };
  const fullReads = () => texts.filter((t) => /\bpassages\b/.test(t)).length;
  return { rows, query, fullReads };
}

test("gate-19: an unchanged library is not read in full a second time", async () => {
  const db = standIn();
  const first = await activeCatalog(db.query);
  const second = await activeCatalog(db.query);
  assert.equal(db.fullReads(), 1);
  assert.equal(second.version, first.version);
  assert.equal(first.passages[0].id, "nf-boiler-1");
  assert.match(first.passages[0].text, /555-0142/);
  assert.equal(first.documents[0].versionId, "nf-v-1");
});

test("gate-19 guard: a changed row or another version is read in full", async () => {
  const db = standIn();
  // Not the library the test above left in memory.
  db.rows[0].row = "200";
  const first = await activeCatalog(db.query);
  db.rows[0].row = "201";
  db.rows[0].passages[0].text = "Report a boiler leak to Facilities at 555-0143.";
  const changed = await activeCatalog(db.query);
  assert.equal(db.fullReads(), 2);
  assert.match(changed.passages[0].text, /555-0143/);
  assert.notEqual(changed.version, first.version);
  db.rows[0].id = "nf-v-2";
  db.rows[0].version = 2;
  const next = await activeCatalog(db.query);
  assert.equal(db.fullReads(), 3);
  assert.equal(next.documents[0].versionId, "nf-v-2");
  assert.notEqual(next.version, changed.version);
});
