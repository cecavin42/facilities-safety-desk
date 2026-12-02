// Written by Claude (fix-answers-207, Nov 30, 2026). Finding answers-207.
// A quotation is checked against the passages whatever quote marks the model
// picks: double, single, guillemets or low-high marks. Apostrophes ("don't",
// "the workers' tags") are not quotations.
// Made-up text only ("Northfield College", 1979).
import test from "node:test";
import assert from "node:assert/strict";
import { checkReply, type WriterPassage } from "../../src/lib/assistant/written-answer";

const u = String.fromCharCode;
const SENT: WriterPassage[] = [
  {
    tag: "P1",
    id: "p1",
    title: "Northfield Lockout Procedure",
    publisher: "Northfield College (fictional)",
    dated: "Adopted 1979",
    label: "page 4",
    text: "Lockout applies to every job on powered equipment. There is no exception for short jobs. Each worker keeps a personal lock and tag.",
    upload: true,
  },
];
const reasonOf = (body: string) => {
  const r = checkReply(
    JSON.stringify({ supported: "full", points: [{ heading: "Lockout", text: body, cites: ["P1"] }], not_covered: "" }),
    "Can I skip lockout for a quick job?",
    SENT,
  );
  return r.ok ? "ok" : r.reason;
};

const MADE_UP = "lockout may be skipped for quick jobs";
const REAL = "There is no exception for short jobs";

test("[answers-207] an invented quotation in single quotes is held back", () => {
  assert.equal(reasonOf(`The manual says '${MADE_UP}'.`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0x2018)}${MADE_UP}${u(0x2019)}.`), "unsupported-quote");
});

test("[answers-207] an invented quotation in guillemets or low-high marks is held back", () => {
  assert.equal(reasonOf(`The manual says ${u(0xab)}${MADE_UP}${u(0xbb)}.`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0xab)} ${MADE_UP} ${u(0xbb)}.`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0x201e)}${MADE_UP}${u(0x201c)}.`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0x201a)}${MADE_UP}${u(0x2018)}.`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0x2039)}${MADE_UP}${u(0x203a)}.`), "unsupported-quote");
});

test("[answers-207 guard] a real quotation passes in every quote form", () => {
  assert.equal(reasonOf(`The manual says "${REAL}".`), "ok");
  assert.equal(reasonOf(`The manual says '${REAL}'.`), "ok");
  assert.equal(reasonOf(`The manual says ${u(0xab)}${REAL}${u(0xbb)}.`), "ok");
  assert.equal(reasonOf(`The manual says ${u(0x201e)}${REAL}${u(0x201c)}.`), "ok");
});

test("[answers-207 guard] apostrophes are not quotations", () => {
  assert.equal(reasonOf("Don't skip lockout: it's required, and each worker's lock stays on until the job's done."), "ok");
  assert.equal(reasonOf("Put the 'lockout' tag on and keep the workers' locks on every powered machine."), "ok");
  assert.equal(reasonOf("Lockout is 'required' on every job; the workers' locks and tags stay on."), "ok");
});

test("[answers-207 guard] an invented double-quoted quotation is still held back", () => {
  assert.equal(reasonOf(`The manual says "${MADE_UP}".`), "unsupported-quote");
  assert.equal(reasonOf(`The manual says ${u(0x201c)}${MADE_UP}${u(0x201d)}.`), "unsupported-quote");
});
