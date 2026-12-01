// Semantic search: ranking passages by how close their meaning is to the
// question's, using embeddings (one list of numbers per text, made by an
// embedding model). Nothing here talks to a network or a database. The
// provider and the stored vectors are passed in, so this file can be tested
// with a stand-in.
//
// The result is fused with the keyword ranking (see retrieveCandidates in
// ../search.ts), which reorders the list before it is cut: a passage found by
// meaning can take a keyword passage's place, and when several passages are on
// both lists, even the first keyword passage can drop out of the few shown.
// On the page, whether anything is shown stays a keyword decision; the
// passages sent to the model may be found by meaning alone.
// Whenever it cannot be trusted for a question (no provider, a passage
// without a vector, a failed or slow call), semanticRanking returns undefined
// and the caller ranks by keywords exactly as before.
import { createHash } from "node:crypto";
import { sharesAWord, type SemanticRanking } from "../search";
import { waitLimit } from "./time-budget";
import {
  eligiblePassages,
  readableText,
  type Catalog,
  type SourcePassage,
} from "../source-types";

export type EmbeddingKind = "query" | "document";
export type Embedded = { vectors: Float32Array[]; tokens: number };
export type EmbeddingProvider = {
  // Stored beside every vector this provider makes. Vectors made under
  // different ids are never compared with each other.
  id: string;
  embed(
    texts: string[],
    kind: EmbeddingKind,
    signal?: AbortSignal,
  ): Promise<Embedded>;
};

// A provider failure the caller can name without reading an error message.
export class EmbeddingError extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

// Unit length, so the similarity of two vectors is a plain dot product.
// Undefined for anything that is not a usable vector.
export function unitVector(values: ArrayLike<number>): Float32Array | undefined {
  if (!values || !values.length) return undefined;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
    sum += v * v;
  }
  if (!sum) return undefined;
  const norm = Math.sqrt(sum);
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) out[i] = values[i] / norm;
  return out;
}

export function similarity(a: Float32Array, b: Float32Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// The fingerprint stored beside a vector: the exact text that was embedded.
export function textHash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export type SemanticSearch = {
  provider: EmbeddingProvider;
  // How long one question may wait for its embedding.
  timeoutMs: number;
  // The stored vectors of this provider for the catalog's passages, by passage
  // id. A passage that has none, or whose text changed since, is left out.
  vectors(catalog: Catalog): Promise<Map<string, Float32Array>>;
};

// How many passages the ranking by meaning lists. The fusion in ../search.ts
// uses the first few; the rest are there for a caller that wants to look.
const MAX_RANKED = 32;
// A title line or a page footer on its own tells a reader nothing, however
// close its few words are to the question (the same floor as the passages
// sent to the model).
const MIN_PASSAGE_CHARS = 120;

const paused = new WeakMap<SemanticSearch, number>();
const remembered = new WeakMap<SemanticSearch, Map<string, Float32Array>>();
// After a failed call the provider is left alone for this long, so a provider
// that is down costs one question a short wait and not every question.
const PAUSE_MS = 30_000;

// The question as a cache key: case and spacing do not make it a new
// question. Only for keys; the model and the log get the text as typed.
export function questionKey(question: string): string {
  return question
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ (?=[?.!,;:])/g, "")
    .trim();
}

async function questionVector(
  question: string,
  search: SemanticSearch,
  signal?: AbortSignal,
): Promise<Float32Array | undefined> {
  let memory = remembered.get(search);
  if (!memory) remembered.set(search, (memory = new Map()));
  const key = questionKey(question);
  const hit = memory.get(key);
  if (hit) return hit;
  if ((paused.get(search) ?? 0) > Date.now()) return undefined;
  // slow-path: no longer than the question's deadline allows (time-budget.ts).
  const ms = waitLimit(search.timeoutMs);
  if (ms <= 0) return undefined;
  const limit = AbortSignal.timeout(ms);
  try {
    const { vectors } = await search.provider.embed(
      [question],
      "query",
      signal ? AbortSignal.any([signal, limit]) : limit,
    );
    const vector = vectors.length === 1 ? unitVector(vectors[0]) : undefined;
    if (!vector) throw new EmbeddingError("bad-response");
    memory.set(key, vector);
    if (memory.size > 200) memory.delete(memory.keys().next().value!);
    return vector;
  } catch (error) {
    // The person closing the page is not the provider's fault, and a refusal
    // of this one question's text says nothing about the next question.
    // A wait cut short by the question's deadline is not the provider's
    // fault either (slow-path).
    const outOfTime = ms < search.timeoutMs && limit.aborted;
    if (!signal?.aborted) {
      if (
        !outOfTime &&
        !(error instanceof EmbeddingError && error.reason === "bad-request")
      )
        paused.set(search, Date.now() + PAUSE_MS);
      console.warn(
        `[assistant] semantic search fell back to keywords: ${outOfTime ? "out-of-time" : error instanceof EmbeddingError ? error.reason : "error"}`,
      );
    }
    return undefined;
  }
}

const storePaused = new WeakMap<SemanticSearch, number>();
const loading = new WeakMap<
  SemanticSearch,
  { version: string; load: Promise<Map<string, Float32Array> | undefined> }
>();

// The stored vectors, within the same time limit as the question's embedding.
// A slow load is not cancelled: it goes on in the background (one at a time),
// so a later question finds it done. A failed load leaves the store alone for
// PAUSE_MS, like a failed provider.
async function storedVectors(
  catalog: Catalog,
  search: SemanticSearch,
  signal?: AbortSignal,
): Promise<Map<string, Float32Array> | undefined> {
  if (signal?.aborted) return undefined;
  if ((storePaused.get(search) ?? 0) > Date.now()) return undefined;
  // slow-path: no longer than the question's deadline allows (time-budget.ts).
  const ms = waitLimit(search.timeoutMs);
  if (ms <= 0) return undefined;
  let pending = loading.get(search);
  if (!pending || pending.version !== catalog.version) {
    const load = search
      .vectors(catalog)
      .catch(() => {
        storePaused.set(search, Date.now() + PAUSE_MS);
        console.warn("[assistant] semantic search fell back to keywords: store");
        return undefined;
      })
      .finally(() => {
        if (loading.get(search) === pending) loading.delete(search);
      });
    pending = { version: catalog.version, load };
    loading.set(search, pending);
  }
  const limit = AbortSignal.timeout(ms);
  const stop = signal ? AbortSignal.any([signal, limit]) : limit;
  let onStop!: () => void;
  const stopped = new Promise<undefined>((resolve) => {
    onStop = () => resolve(undefined);
    stop.addEventListener("abort", onStop, { once: true });
  });
  try {
    const vectors = await Promise.race([pending.load, stopped]);
    // The person closing the page is not the store's fault.
    if (!vectors && limit.aborted && !signal?.aborted)
      console.warn(
        `[assistant] semantic search fell back to keywords: ${ms < search.timeoutMs ? "out-of-time" : "store-slow"}`,
      );
    return vectors;
  } finally {
    stop.removeEventListener("abort", onStop);
  }
}

// slow-path: what search by meaning has had to leave to keyword search, per
// search (one per server process in the running app), since the process
// started.
type SearchStatus = {
  // Questions answered by keywords because a passage they may use has no
  // stored vector.
  missingVectors: number;
  lastReason?: string;
  // The library version whose gap was last said in the server log.
  saidFor?: string;
};
const searchStatus = new WeakMap<SemanticSearch, SearchStatus>();
function statusOf(search: SemanticSearch): SearchStatus {
  let seen = searchStatus.get(search);
  if (!seen) searchStatus.set(search, (seen = { missingVectors: 0 }));
  return seen;
}
export function meaningSearchStatus(search: SemanticSearch) {
  const seen = searchStatus.get(search);
  return { missingVectors: seen?.missingVectors ?? 0, lastReason: seen?.lastReason };
}

// slow-path: how many active passages have no stored vector, for the page a
// Safety manager reads. While any is missing, search by meaning is held back
// for nearly every question. Undefined when none is missing.
export async function meaningSearchGap(catalog: Catalog, search: SemanticSearch) {
  const vectors = await search.vectors(catalog);
  const missing = catalog.passages.filter((p) => !vectors.has(p.id)).length;
  return missing ? { missing, total: catalog.passages.length } : undefined;
}

export async function semanticRanking(
  question: string,
  catalog: Catalog,
  search: SemanticSearch,
  signal?: AbortSignal,
  // eligiblePassages for the same question and catalog, when the caller has
  // already worked them out.
  given?: SourcePassage[],
): Promise<SemanticRanking | undefined> {
  const eligible = given ?? eligiblePassages(question, catalog);
  // A greeting, or a question none of whose words occur in the documents, is
  // not sent to the provider at all.
  if (!eligible.length || !sharesAWord(question, eligible)) return undefined;
  const vectors = await storedVectors(catalog, search, signal);
  if (!vectors) return undefined;
  // One passage without a vector could never be found by meaning, and the
  // ranking would quietly favor the rest. Keyword search treats every passage
  // alike, so it answers alone until the index is complete.
  if (eligible.some((p) => !vectors.has(p.id))) {
    // slow-path: no longer quiet. Counted for every question, and said in
    // the server log once per library version, with the passage ids (never
    // their text). A Safety manager sees the gap on the assistant page
    // (meaningSearchGap). The answer itself is unchanged.
    const seen = statusOf(search);
    seen.missingVectors++;
    seen.lastReason = "missing-vectors";
    if (seen.saidFor !== catalog.version) {
      seen.saidFor = catalog.version;
      const gap = catalog.passages.filter((p) => !vectors.has(p.id));
      console.warn(
        `[assistant] semantic search fell back to keywords: missing-vectors (${gap.length} of ${catalog.passages.length} active passages have no stored vector: ${gap
          .slice(0, 5)
          .map((p) => p.id)
          .join(", ")}${gap.length > 5 ? ", ..." : ""}). Until they are indexed, nearly every question finds its passages by keyword search only.`,
      );
    }
    return undefined;
  }
  const vector = await questionVector(question, search, signal);
  if (!vector) return undefined;
  const scored: { id: string; similarity: number }[] = [];
  for (const passage of eligible) {
    const stored = vectors.get(passage.id)!;
    // Vectors of another size were made by another model: a provider failure
    // like any other, so the provider is left alone for a while.
    if (stored.length !== vector.length) {
      paused.set(search, Date.now() + PAUSE_MS);
      console.warn(
        "[assistant] semantic search fell back to keywords: vector size",
      );
      return undefined;
    }
    if (passage.text.length >= MIN_PASSAGE_CHARS)
      scored.push({ id: passage.id, similarity: similarity(vector, stored) });
  }
  return {
    model: search.provider.id,
    ids: scored
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, MAX_RANKED)
      .map((s) => s.id),
  };
}

// Whether a question can be sent to the provider with the index as it is.
// semanticRanking sends a question once every passage eligible for it has a
// vector, and a question may search only part of the catalog (a phone number
// searches the uploaded documents only). So one indexed active passage is
// enough; only with none at all can nothing be sent. The page shows its
// "your question is sent to ..." notice on this (finding ux-206).
export async function questionsMayBeSent(catalog: Catalog, search: SemanticSearch) {
  const vectors = await search.vectors(catalog);
  return catalog.passages.some((p) => vectors.has(p.id));
}

// The text that is embedded for a passage. It is cleaned here, the same way
// the catalog cleans what is searched, so a caller that forgets to clean
// still stores a vector whose fingerprint matches (robustness-504).
export function passageText(text: string) {
  return readableText(text);
}

const STAND_IN_STOP = new Set(
  "a an and are as at be by do does for from how i if in is it me my of on or our that the their them then there these they this to us was we what when where which who why will with you your".split(
    " ",
  ),
);

// A deterministic stand-in for tests and local checks: no network, no model,
// nothing leaves the process. Each word of a text adds weight to one slot of a
// fixed-size vector, chosen by a hash of the word. Words listed together in
// sameMeaning share one slot and weigh three times as much, which is how a
// test says "these words mean the same thing, and it matters". It knows
// nothing else about meaning.
export function standInEmbeddings(
  sameMeaning: string[][] = [],
  dimensions = 256,
  id = "stand-in",
): EmbeddingProvider {
  const group = new Map<string, string>();
  for (const words of sameMeaning)
    for (const word of words)
      group.set(word.toLowerCase(), words[0].toLowerCase());
  const slot = (word: string) => {
    // FNV-1a, so the result is the same on every machine.
    let hash = 0x811c9dc5;
    for (let i = 0; i < word.length; i++) {
      hash ^= word.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0) % dimensions;
  };
  return {
    id,
    async embed(texts) {
      let tokens = 0;
      const vectors = texts.map((text) => {
        const values = new Float32Array(dimensions);
        const words = new Set(
          (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
            (w) => w.length > 1 && !STAND_IN_STOP.has(w),
          ),
        );
        tokens += words.size;
        for (const word of words) {
          const shared = group.get(word);
          values[slot(shared ?? word)] += shared ? 3 : 1;
        }
        // A text with no words still needs a direction of its own.
        if (!words.size) values[0] = 1;
        return unitVector(values)!;
      });
      return { vectors, tokens };
    },
  };
}

// A semantic search held in memory: every passage of the catalog embedded
// once with the given provider. For tests and local measurements.
export async function memorySearch(
  provider: EmbeddingProvider,
  catalog: Catalog,
  timeoutMs = 2500,
): Promise<SemanticSearch> {
  const { vectors } = await provider.embed(
    catalog.passages.map((p) => passageText(p.text)),
    "document",
  );
  const stored = new Map(catalog.passages.map((p, i) => [p.id, vectors[i]]));
  return { provider, timeoutMs, vectors: async () => stored };
}
