import type { SupabaseClient } from "@supabase/supabase-js";
import { LIMITS, STORAGE_BUCKET } from "@reellm/config";
import { IngestJobPayload, isPdfBytes, isPlainTextBytes, toPgVector } from "@reellm/core";
import { chunkPages, sha256Hex, type Chunk, type PageText } from "@reellm/core/node";
import { UserFacingError } from "../errors";
import { parsePdf, type ParseResult } from "../pdf/parse";

export interface IngestDeps {
  db: SupabaseClient;
  embed: (text: string) => Promise<number[]>;
  parse?: (bytes: Uint8Array) => Promise<ParseResult>;
  /** Called when ingestion finishes, to start reel planning (Day 2). */
  enqueueOutline: (payload: IngestJobPayload) => Promise<void>;
}

export interface IngestResult {
  skipped?: "source_missing";
  pages?: number;
  chunks?: number;
  embeddingsReused?: number;
}

const PARSE_MESSAGES: Record<string, string> = {
  encrypted: "This PDF is password-protected. Remove the password and upload it again.",
  too_many_pages: `This PDF has more than ${LIMITS.maxPdfPages} pages. Try splitting it.`,
  invalid: "We couldn't read this file as a PDF. Check that it opens on your device.",
  timeout: "This PDF took too long to read. Try a smaller file.",
  out_of_memory: "This PDF is too complex to read. Try a smaller file.",
};

const SCANNED_MESSAGE = "This looks like a scanned PDF. Scanned support is coming soon — try pasting your notes instead.";

async function setStatus(db: SupabaseClient, sourceId: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("sources").update(patch).eq("id", sourceId);
  if (error) throw new Error(`update source failed: ${error.message}`);
}

/**
 * ingest job: validate → extract pages → chunk → embed → store. Idempotent: rows are
 * upserted by deterministic keys and stale chunks for the source are removed.
 */
export async function processIngest(raw: unknown, deps: IngestDeps): Promise<IngestResult> {
  const payload = IngestJobPayload.parse(raw);
  const { db } = deps;

  // Ownership check: the service role bypasses RLS, so verify against the DB.
  const { data: source, error } = await db
    .from("sources")
    .select("id, user_id, notebook_id, kind, sha256, storage_path, status")
    .eq("id", payload.sourceId)
    .maybeSingle();
  if (error) throw new Error(`load source failed: ${error.message}`);
  if (!source) return { skipped: "source_missing" }; // deleted while queued
  if (source.user_id !== payload.userId || source.notebook_id !== payload.notebookId) {
    throw new UserFacingError("ownership_mismatch", "This source could not be processed.");
  }
  if (!source.storage_path) throw new UserFacingError("no_file", "The upload did not finish. Try again.");

  await setStatus(db, source.id, { status: "reading", error: null });

  const { data: blob, error: dlError } = await db.storage.from(STORAGE_BUCKET).download(source.storage_path);
  if (dlError || !blob) throw new Error(`download failed: ${dlError?.message ?? "empty"}`);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  if (bytes.byteLength > LIMITS.maxPdfBytes) {
    throw new UserFacingError("too_large", "This file is over 25 MB. Try splitting it.");
  }
  if (sha256Hex(bytes) !== source.sha256) {
    throw new UserFacingError("hash_mismatch", "The uploaded file didn't match what was expected. Upload it again.");
  }

  let pages: PageText[];
  if (source.kind === "pdf") {
    if (!isPdfBytes(bytes)) throw new UserFacingError("not_pdf", PARSE_MESSAGES.invalid!);
    const parsed = await (deps.parse ?? parsePdf)(bytes);
    if (!parsed.ok) throw new UserFacingError(`pdf_${parsed.code}`, PARSE_MESSAGES[parsed.code] ?? PARSE_MESSAGES.invalid!);
    pages = parsed.pages;
    const chars = pages.reduce((n, p) => n + p.text.replace(/\s/g, "").length, 0);
    if (chars < LIMITS.minExtractedChars) throw new UserFacingError("no_text", SCANNED_MESSAGE);
  } else if (source.kind === "text") {
    if (!isPlainTextBytes(bytes)) throw new UserFacingError("not_text", "These notes couldn't be read as text.");
    const text = new TextDecoder().decode(bytes);
    if (text.length > LIMITS.maxTextChars) {
      throw new UserFacingError("too_long", `Notes can be up to ${LIMITS.maxTextChars.toLocaleString("en")} characters.`);
    }
    pages = [{ page: 1, text }];
  } else {
    throw new UserFacingError("unsupported_kind", "Links aren't supported yet.");
  }

  // Page text for the citation viewer.
  const pageRows = pages.map((p) => ({ source_id: source.id, user_id: source.user_id, page: p.page, text: p.text }));
  for (let i = 0; i < pageRows.length; i += 100) {
    const { error: pErr } = await db.from("source_pages").upsert(pageRows.slice(i, i + 100), { onConflict: "source_id,page" });
    if (pErr) throw new Error(`upsert pages failed: ${pErr.message}`);
  }
  await setStatus(db, source.id, { page_count: pages.length });

  const chunks = chunkPages(source.id, pages);
  if (chunks.length === 0) throw new UserFacingError("no_text", SCANNED_MESSAGE);

  // FR-1.5: reuse embeddings for identical chunk content (embeddings are not personal data).
  const reused = await existingEmbeddings(db, chunks);
  let reusedCount = 0;
  const rows = [];
  for (const [ord, c] of chunks.entries()) {
    let embedding = reused.get(c.contentHash);
    if (embedding) reusedCount++;
    else embedding = toPgVector(await deps.embed(c.text));
    rows.push({
      id: c.id,
      source_id: source.id,
      user_id: source.user_id,
      page_start: c.pageStart,
      page_end: c.pageEnd,
      token_estimate: c.tokenEstimate,
      ord,
      text: c.text,
      content_hash: c.contentHash,
      embedding,
    });
  }
  for (let i = 0; i < rows.length; i += 50) {
    const { error: cErr } = await db.from("chunks").upsert(rows.slice(i, i + 50), { onConflict: "id" });
    if (cErr) throw new Error(`upsert chunks failed: ${cErr.message}`);
  }
  // Remove chunks from an earlier run that no longer exist (idempotent re-runs).
  const ids = rows.map((r) => r.id);
  const { error: delErr } = await db
    .from("chunks")
    .delete()
    .eq("source_id", source.id)
    .not("id", "in", `(${ids.map((id) => `"${id}"`).join(",")})`);
  if (delErr) throw new Error(`prune chunks failed: ${delErr.message}`);

  await setStatus(db, source.id, { status: "planning", error: null });
  await deps.enqueueOutline(payload);

  return { pages: pages.length, chunks: chunks.length, embeddingsReused: reusedCount };
}

async function existingEmbeddings(db: SupabaseClient, chunks: Chunk[]): Promise<Map<string, string>> {
  const hashes = [...new Set(chunks.map((c) => c.contentHash))];
  const found = new Map<string, string>();
  for (let i = 0; i < hashes.length; i += 100) {
    const { data, error } = await db
      .from("chunks")
      .select("content_hash, embedding")
      .in("content_hash", hashes.slice(i, i + 100));
    if (error) throw new Error(`lookup embeddings failed: ${error.message}`);
    for (const row of data ?? []) {
      if (typeof row.embedding === "string") found.set(row.content_hash as string, row.embedding);
    }
  }
  return found;
}
