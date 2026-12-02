import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { database } from "./database";
import { transaction } from "./db/repository";
import { HttpError } from "./server-access";
import { isSourceId, requireAdminInTransaction } from "./admin-check";
import {
  catalogOf,
  readableText,
  type Catalog,
  type SourceDocument,
  type SourcePassage,
} from "./source-types";
import { configuredProvider } from "./assistant/embedding-client";
import { dropRetiredEmbeddings, indexVersion } from "./assistant/embedding-store";

// Semantic search (optional, off without an embeddings key): the passages of
// a version are embedded when it is uploaded, and whatever is still missing
// when it is activated. Best effort and time-boxed: an upload or an activation
// never fails, and never waits long, because of it. Until every active passage
// has its embedding the assistant keeps using keyword search, and
// `npm run embeddings:index` (also a step of the Vercel build) fills the gaps.
const INDEX_AT_UPLOAD_MS = 20_000;
async function indexForSearch(versionId: string, passages: SourcePassage[]) {
  const configured = configuredProvider();
  if (!configured) return undefined;
  try {
    const result = await indexVersion(
      database(),
      configured.provider,
      versionId,
      // The same text the assistant searches.
      passages.map((p) => ({ id: p.id, text: readableText(p.text) })),
      { signal: AbortSignal.timeout(INDEX_AT_UPLOAD_MS), retries: 1 },
    );
    if (result.stopped || result.refused)
      console.warn(
        `[sources] semantic index incomplete (${result.stopped ?? `refused by the provider: ${result.refused!.join(", ")}`}): ${result.already + result.embedded} of ${result.passages} passages`,
      );
    return result;
  } catch {
    console.warn("[sources] semantic index could not be updated");
    return undefined;
  }
}
// gate-19: a version's passages never change after upload; only which
// versions are active does. So each call reads the ids of the active versions
// (and xmin, which changes with any update of a row), and the whole library
// only when those differ from the read before. Before, every question read it
// in full twice, also one that a rule turned away.
type Query = (
  text: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
) => Promise<{ rows: any[] }>;
let held: { key: string; catalog: Catalog } | undefined;
const keyOf = (rows: { id: string; row: string }[]) =>
  rows.map((r) => `${r.id}:${r.row}`).join(",");
export async function activeCatalog(
  query: Query = (text) => database().query(text),
) {
  const { rows: active } = await query(
    "SELECT id,xmin::text AS row FROM source_versions WHERE state='active' ORDER BY document_id,id",
  );
  if (held && held.key === keyOf(active)) return held.catalog;
  const { rows } = await query(
    "SELECT id,xmin::text AS row,document_id,title,publisher,revision,version,source_url,scope,credit,origin,passages FROM source_versions WHERE state='active' ORDER BY document_id,id",
  );
  const catalog = catalogOf(
    rows.map(
      (r) =>
        ({
          id: r.document_id,
          title: r.title,
          owner: r.publisher,
          dated: `${r.revision} · version ${r.version}`,
          url: r.source_url,
          credit: r.credit,
          origin: r.origin,
          scope: r.scope,
          versionId: r.id,
        }) satisfies SourceDocument,
    ),
    rows.flatMap((r) =>
      (r.passages as SourcePassage[]).map((p) => ({
        ...p,
        text: readableText(p.text),
      })),
    ),
  );
  held = { key: keyOf(rows), catalog };
  return catalog;
}
export async function listSources(admin: boolean) {
  // With semantic search on, an administrator also sees how many passages of
  // each version have an embedding. Off, the query is the one it always was.
  const model = admin ? configuredProvider()?.provider.id : undefined;
  return (
    await database().query(
      `SELECT id,document_id AS "documentId",version,title,publisher,revision,source_url AS "sourceUrl",scope,credit,origin,state,file_name AS "fileName",created_at AS "createdAt",activated_at AS "activatedAt",jsonb_array_length(passages) AS "passageCount"${model ? `,(SELECT count(*)::int FROM passage_embeddings e WHERE e.version_id=source_versions.id AND e.model=$1) AS "indexedCount"` : ""} FROM source_versions ${admin ? "" : "WHERE state='active'"} ORDER BY title,version DESC`,
      model ? [model] : [],
    )
  ).rows;
}
export async function sourceDetail(id: string, admin: boolean) {
  if (!isSourceId(id))
    throw new HttpError("Source not found.", 404);
  const {
    rows: [row],
  } = await database().query(
    `SELECT id,document_id AS "documentId",title,publisher,revision,source_url AS "sourceUrl",scope,credit,state,version,passages,file_name AS "fileName" FROM source_versions WHERE id=$1 AND ($2::boolean OR state='active')`,
    [id, admin],
  );
  if (!row) throw new HttpError("Source not found.", 404);
  return row;
}
export async function extractPages(bytes: Uint8Array, type: string) {
  if (type === "text/plain" || type === "text/markdown") {
    try {
      const text = new TextDecoder("utf-8", { fatal: true })
        .decode(bytes)
        .replace(/^\uFEFF/, "");
      return [{ page: 1, text }];
    } catch {
      throw new HttpError("Save text documents as UTF-8 and retry.");
    }
  }
  if (
    type !== "application/pdf" ||
    new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-"
  )
    throw new HttpError("Choose a text PDF, TXT, or Markdown file.");
  // Loaded only when a PDF is uploaded. The PDF library needs native files
  // that are not present on every server, and nothing else in the app, the
  // assistant included, should fail when it cannot load.
  let PDFParse: typeof import("pdf-parse").PDFParse;
  try {
    ({ PDFParse } = await import("pdf-parse"));
  } catch {
    throw new HttpError(
      "PDF reading is not available on this server. Upload a TXT or Markdown file instead.",
    );
  }
  // The PDF library takes over the array it is given and leaves it empty, so
  // it reads a copy. The caller still fingerprints and stores the original.
  const parser = new PDFParse({ data: bytes.slice() });
  try {
    const info = await parser.getInfo();
    if (info.total > 100)
      throw new HttpError("Choose a document of 100 pages or fewer.");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      parser.getText(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new HttpError(
                "PDF extraction took too long. Use a smaller text PDF.",
              ),
            ),
          20000,
        );
      }),
    ]).finally(() => clearTimeout(timer));
    return result.pages.map((p) => ({ page: p.num, text: p.text }));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    // The reason is logged for whoever runs the server. It is not shown to the user.
    console.error(
      "PDF extraction failed:",
      e instanceof Error ? e.message.slice(0, 300) : "unknown error",
    );
    throw new HttpError(
      "The PDF could not be read. Use an unlocked, text-based PDF.",
    );
  } finally {
    await parser.destroy();
  }
}
export function chunkPages(
  documentId: string,
  versionId: string,
  pages: { page: number; text: string }[],
): SourcePassage[] {
  const total = pages.reduce((n, p) => n + p.text.length, 0);
  if (total > 200_000)
    throw new HttpError("The extracted text is too large. Split the document.");
  if (total < 40)
    throw new HttpError(
      "No usable text was found. Scanned PDFs need OCR before upload.",
    );
  const chunks: SourcePassage[] = [];
  for (const page of pages) {
    const text = readableText(page.text.replace(/\r/g, "")).trim();
    if (!text) continue;
    const paragraphs = text.split(/\n\s*\n/);
    let chunk = "";
    // Inside a page, each passage starts with the last sentence of the one
    // before, so that a list keeps the sentence that says what it is ("The
    // following items are NOT permitted:"). The pieces of one long paragraph
    // overlap already and do not get it. The carried sentence does not count
    // toward the 1,600 characters, so no passage is added.
    // A lead that only introduces a list ("...NOT permitted:") is carried only
    // when this passage goes on with that list (rag-402).
    let lead = { text: "", forList: false };
    const push = (overlapping = false) => {
      const body = chunk.trim();
      if (body) {
        const carry =
          !overlapping &&
          lead.text &&
          (!lead.forList || isListItem(body.split("\n", 1)[0].trim()));
        chunks.push({
          id: `${versionId}:${chunks.length + 1}`,
          docId: documentId,
          label: `page ${page.page}`,
          text: carry ? `${lead.text}\n\n${body}` : body,
        });
        lead = leadFrom(body);
      }
      chunk = "";
    };
    for (const paragraph of paragraphs) {
      if (chunk.length + paragraph.length > 1600) push();
      if (paragraph.length > 1600) {
        for (let start = 0; start < paragraph.length; start += 1400) {
          chunk = paragraph.slice(start, start + 1600);
          push(start > 0);
          // A further piece only while text is left that this piece does not
          // hold: after the piece that reaches the end, the next would only
          // repeat its tail.
          if (!paragraph.slice(start + 1600).trim()) break;
        }
      } else chunk += (chunk ? "\n\n" : "") + paragraph;
    }
    push();
  }
  // Pages of blank lines can pass the length check and still leave nothing.
  if (!chunks.length)
    throw new HttpError(
      "No usable text was found. Scanned PDFs need OCR before upload.",
    );
  return chunks;
}
// The last CARRY characters of a text at most, from the start of a line (or
// of a word, when there is no line break there).
const CARRY = 300;
function tailOf(text: string) {
  if (text.length <= CARRY) return text;
  const tail = text.slice(-CARRY);
  const line = tail.indexOf("\n");
  if (line >= 0) return tail.slice(line + 1).trim();
  const space = tail.search(/\s/);
  return space >= 0 ? tail.slice(space + 1).trim() : "";
}
// The text after the last full stop, question or exclamation mark of a passage.
function lastSentence(text: string) {
  return text.split(/(?<=[.!?])\s+/).at(-1)!.trim();
}
// A line that starts with a list mark: "-", "*", "•", "1.", "2)", "a.".
function isListItem(line: string) {
  return /^(?:[-*•▪◦–]|\d{1,3}[.)]|[a-z][.)])\s/i.test(line);
}
// What the next passage starts with (rag-402). List items rarely end in a full
// stop, so the "last sentence" can hold a lead-in, a whole list and the line
// after it; its tail would then be bare list items without the words that ban
// them. So: when the passage ends inside a marked list, carry the list's
// lead-in line (the last line ending in ":"), and only if the next passage
// goes on with the list; when the list ended before, carry only the lines
// after it; never a tail that starts inside a list.
function leadFrom(body: string) {
  const sentence = lastSentence(body);
  const lines = sentence
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const lastItem = lines.findLastIndex(isListItem);
  if (lastItem < 0) return { text: tailOf(sentence), forList: false };
  if (lastItem < lines.length - 1)
    return {
      text: tailOf(lines.slice(lastItem + 1).join("\n")),
      forList: false,
    };
  const leadIn = lines.findLastIndex((l) => l.endsWith(":"));
  return {
    text: leadIn >= 0 && leadIn < lastItem ? tailOf(lines[leadIn]) : "",
    forList: true,
  };
}
export async function createSource(
  actorId: string,
  fields: Record<string, string>,
  file: File,
) {
  // Vercel refuses request bodies over 4.5 MB with its own error page, so the
  // app's limit stays below that and the user sees this message instead.
  if (file.size > 4_000_000 || file.size === 0)
    throw new HttpError("Choose a nonempty file up to 4 MB.");
  for (const key of [
    "title",
    "publisher",
    "revision",
    "sourceUrl",
    "scope",
    "credit",
  ])
    if (!fields[key]?.trim() || fields[key].length > 500)
      throw new HttpError(
        "Complete the title, publisher, revision, source URL, scope and usage credit.",
      );
  let url: URL;
  try {
    url = new URL(fields.sourceUrl);
  } catch {
    throw new HttpError("Enter an HTTPS source URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password)
    throw new HttpError("Enter an HTTPS source URL.");
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const type =
    extension === "pdf"
      ? "application/pdf"
      : extension === "txt"
        ? "text/plain"
        : extension === "md"
          ? "text/markdown"
          : "";
  if (!type) throw new HttpError("Use PDF, TXT, or MD format.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pages = await extractPages(bytes, type);
  const id = randomUUID();
  const documentId = fields.documentId || randomUUID();
  const passages = chunkPages(documentId, id, pages);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const created = await transaction(database(), async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(5563,4)");
    await requireAdminInTransaction(client, actorId);
    const earlier = fields.documentId
      ? await client.query(
          "SELECT id,origin FROM source_versions WHERE document_id=$1 ORDER BY version",
          [documentId],
        )
      : undefined;
    if (earlier && !earlier.rowCount)
      throw new HttpError("Choose an existing source to replace.");
    // A new version keeps the origin of the first one: a corrected copy of a
    // bundled regulation stays a regulation and never passes for the
    // organisation's own procedure (rag-403).
    const origin =
      earlier?.rows[0]?.origin === "bundled" ? "bundled" : "upload";
    const {
      rows: [next],
    } = await client.query(
      "SELECT COALESCE(max(version),0)+1 AS version FROM source_versions WHERE document_id=$1",
      [documentId],
    );
    if (
      (
        await client.query(
          "SELECT id FROM source_versions WHERE document_id=$1 AND content_hash=$2",
          [documentId, hash],
        )
      ).rowCount
    )
      throw new HttpError(
        "This file is already a version of that source.",
        409,
      );
    await client.query(
      "INSERT INTO source_versions(id,document_id,version,title,publisher,revision,source_url,scope,credit,origin,state,passages,content_hash,file_name,file_type,file_bytes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$16,'draft',$10,$11,$12,$13,$14,$15)",
      [
        id,
        documentId,
        next.version,
        fields.title.trim(),
        fields.publisher.trim(),
        fields.revision.trim(),
        url.toString(),
        fields.scope.trim(),
        fields.credit.trim(),
        JSON.stringify(passages),
        hash,
        file.name.slice(0, 180),
        type,
        Buffer.from(bytes),
        actorId,
        origin,
      ],
    );
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id) VALUES($1,'source.draft_created',$2)",
      [actorId, id],
    );
    return { id, version: next.version, passageCount: passages.length };
  });
  // After the version is saved, and outside the transaction: an outside call
  // must never hold a database lock.
  const index = await indexForSearch(id, passages);
  return index
    ? { ...created, indexedCount: index.already + index.embedded }
    : created;
}
export async function transitionSource(
  actorId: string,
  id: string,
  state: "active" | "retired",
) {
  if (!isSourceId(id))
    throw new HttpError("Source not found.", 404);
  await transaction(database(), async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(5563,4)");
    await requireAdminInTransaction(client, actorId);
    const {
      rows: [row],
    } = await client.query(
      "SELECT document_id,state,version,jsonb_array_length(passages) AS passage_count FROM source_versions WHERE id=$1 FOR UPDATE",
      [id],
    );
    if (!row) throw new HttpError("Source not found.", 404);
    // A version without passages would silently take the document's text out
    // of what the assistant reads, so it never replaces the working version.
    // (passages is NOT NULL, so the database always returns a count here.)
    if (
      state === "active" &&
      row.passage_count !== undefined &&
      !(Number(row.passage_count) > 0)
    )
      throw new HttpError(
        "This version has no readable text; it cannot be activated.",
        409,
      );
    // A repeated click changes nothing: the dates and the activity log keep
    // the moment the version really changed state. (An activation still
    // retries missing embeddings below, after the transaction.)
    if (row.state === state) return;
    if (state === "active") {
      // The version this one replaces is retired with its own entry in the
      // activity log, so the log says when it stopped counting, and who did it.
      const { rows: replaced } = await client.query(
        "UPDATE source_versions SET state='retired',retired_at=now() WHERE document_id=$1 AND state='active' AND id<>$2 RETURNING id,version",
        [row.document_id, id],
      );
      for (const old of replaced)
        await client.query(
          "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,'source.retired',$2,$3)",
          [
            actorId,
            old.id,
            JSON.stringify({ version: old.version, replacedBy: row.version }),
          ],
        );
    }
    await client.query(
      "UPDATE source_versions SET state=$2,activated_at=CASE WHEN $2='active' THEN now() ELSE activated_at END,retired_at=CASE WHEN $2='retired' THEN now() ELSE NULL END WHERE id=$1",
      [id, state],
    );
    // A version this change retired is no longer searched by meaning.
    await dropRetiredEmbeddings(client, row.document_id);
    await client.query(
      "INSERT INTO audit_log(actor_id,action,target_id,details) VALUES($1,$2,$3,$4)",
      [
        actorId,
        `source.${state === "active" ? "activated" : "retired"}`,
        id,
        JSON.stringify({ version: row.version }),
      ],
    );
  });
  // A version whose embeddings could not be made at upload gets a second
  // chance here, when it starts to count.
  if (state === "active" && configuredProvider()) {
    const passages = await database()
      .query("SELECT passages FROM source_versions WHERE id=$1", [id])
      .then(
        ({ rows }) => rows[0]?.passages as SourcePassage[] | undefined,
        () => undefined,
      );
    if (passages) await indexForSearch(id, passages);
  }
}
