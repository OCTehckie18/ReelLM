import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256Hex } from "@reellm/core/node";
import { processIngest, type IngestDeps } from "../src/processors/ingest";
import { UserFacingError } from "../src/errors";
import type { ParseResult } from "../src/pdf/parse";
import { FakeSupabase } from "./fake-supabase";

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NB = "33333333-3333-4333-8333-333333333333";
const SRC = "44444444-4444-4444-8444-444444444444";

const PDF_BYTES = new TextEncoder().encode("%PDF-1.7 fake bytes, parse is stubbed");
const longText = (seed: string) =>
  Array.from({ length: 400 }, (_, i) => `${seed} sentence ${i} about wave functions and operators.`).join(" ");

function setup(opts: { kind?: "pdf" | "text"; bytes?: Uint8Array; owner?: string; sha?: string } = {}) {
  const db = new FakeSupabase();
  const bytes = opts.bytes ?? PDF_BYTES;
  const path = `users/${USER}/${SRC}.pdf`;
  db.files.set(path, bytes);
  db.rows("sources").push({
    id: SRC,
    user_id: opts.owner ?? USER,
    notebook_id: NB,
    kind: opts.kind ?? "pdf",
    sha256: opts.sha ?? sha256Hex(bytes),
    storage_path: path,
    status: "queued",
  });
  const embed = vi.fn(async (_t: string) => Array(384).fill(0.05));
  const enqueueOutline = vi.fn(async () => {});
  const parse = vi.fn(
    async (): Promise<ParseResult> => ({
      ok: true,
      numPages: 3,
      pages: [
        { page: 1, text: longText("p1") },
        { page: 2, text: "" },
        { page: 3, text: longText("p3") },
      ],
    }),
  );
  const deps: IngestDeps = { db: db as unknown as SupabaseClient, embed, enqueueOutline, parse };
  const payload = { userId: USER, notebookId: NB, sourceId: SRC, traceId: "trace-123456" };
  return { db, deps, embed, enqueueOutline, parse, payload };
}

describe("processIngest", () => {
  let ctx: ReturnType<typeof setup>;
  beforeEach(() => {
    ctx = setup();
  });

  it("extracts pages, stores chunks with embeddings and hands off to planning (I-01 slice)", async () => {
    const r = await processIngest(ctx.payload, ctx.deps);
    expect(r.pages).toBe(3);
    expect(r.chunks).toBeGreaterThan(2);
    const source = ctx.db.rows("sources")[0]!;
    expect(source.status).toBe("planning");
    expect(source.page_count).toBe(3);
    expect(ctx.db.rows("source_pages")).toHaveLength(3);
    const chunks = ctx.db.rows("chunks");
    expect(chunks).toHaveLength(r.chunks!);
    for (const c of chunks) {
      expect(c.user_id).toBe(USER);
      expect(String(c.embedding)).toMatch(/^\[0\.05(,0\.05){383}\]$/);
    }
    expect(ctx.enqueueOutline).toHaveBeenCalledWith(ctx.payload);
  });

  it("is idempotent: a re-run upserts the same chunks and reuses embeddings", async () => {
    await processIngest(ctx.payload, ctx.deps);
    const first = ctx.db.rows("chunks").map((c) => c.id);
    const calls = ctx.embed.mock.calls.length;
    const r2 = await processIngest(ctx.payload, ctx.deps);
    expect(ctx.db.rows("chunks").map((c) => c.id)).toEqual(first);
    expect(ctx.embed.mock.calls.length).toBe(calls); // FR-1.5: no re-embedding
    expect(r2.embeddingsReused).toBe(first.length);
  });

  it("prunes chunks left over from an earlier run", async () => {
    ctx.db.rows("chunks").push({ id: "c_stale", source_id: SRC, content_hash: "x", embedding: "[0]" });
    await processIngest(ctx.payload, ctx.deps);
    expect(ctx.db.rows("chunks").some((c) => c.id === "c_stale")).toBe(false);
  });

  it("skips quietly when the source was deleted while queued", async () => {
    ctx.db.tables.set("sources", []);
    expect(await processIngest(ctx.payload, ctx.deps)).toEqual({ skipped: "source_missing" });
  });

  it("refuses a job whose user does not own the source (T6)", async () => {
    const c = setup({ owner: OTHER });
    await expect(processIngest(c.payload, c.deps)).rejects.toMatchObject({ code: "ownership_mismatch" });
    expect(c.parse).not.toHaveBeenCalled();
  });

  it("rejects malformed job payloads", async () => {
    await expect(processIngest({ ...ctx.payload, userId: "nope" }, ctx.deps)).rejects.toThrow();
  });

  it("rejects a file whose hash differs from the one registered", async () => {
    const c = setup({ sha: "f".repeat(64) });
    await expect(processIngest(c.payload, c.deps)).rejects.toMatchObject({ code: "hash_mismatch" });
  });

  it("rejects non-PDF bytes uploaded as a PDF (E-08)", async () => {
    const c = setup({ bytes: new TextEncoder().encode("MZ executable") });
    await expect(processIngest(c.payload, c.deps)).rejects.toMatchObject({ code: "not_pdf" });
    expect(c.parse).not.toHaveBeenCalled();
  });

  it("maps encrypted PDFs to a clear message (E-08)", async () => {
    ctx.parse.mockResolvedValueOnce({ ok: false, code: "encrypted" });
    const err = await processIngest(ctx.payload, ctx.deps).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UserFacingError);
    expect((err as UserFacingError).userMessage).toMatch(/password-protected/);
  });

  it("flags scanned PDFs with no extractable text", async () => {
    ctx.parse.mockResolvedValueOnce({ ok: true, numPages: 2, pages: [{ page: 1, text: " " }, { page: 2, text: "12" }] });
    await expect(processIngest(ctx.payload, ctx.deps)).rejects.toMatchObject({ code: "no_text" });
  });

  it("ingests pasted notes as a single page", async () => {
    const text = new TextEncoder().encode(longText("notes"));
    const c = setup({ kind: "text", bytes: text });
    const r = await processIngest(c.payload, c.deps);
    expect(r.pages).toBe(1);
    expect(c.parse).not.toHaveBeenCalled();
    expect(c.db.rows("chunks").every((ch) => ch.page_start === 1 && ch.page_end === 1)).toBe(true);
  });
});
