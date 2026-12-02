import { NextResponse } from "next/server";
import { LIMITS, STORAGE_BUCKET } from "@reellm/config";
import { CreateSourceBody, sanitizeFileName } from "@reellm/core";
import { sha256Hex } from "@reellm/core/node";
import { ApiError, assertSameOrigin, readJson, requireUser, route, uuidOr404 } from "@/lib/api";
import { bumpCounter, enqueueIngest, INGEST_BACKPRESSURE_DEPTH, ingestQueueDepth } from "@/lib/queue";
import { sourceStoragePath } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

import { SOURCE_COLUMNS } from "@/lib/sources";

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const notebookId = uuidOr404((await ctx.params).id);
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("sources")
    .select(SOURCE_COLUMNS)
    .eq("notebook_id", notebookId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return NextResponse.json({ sources: data });
});

/**
 * Register a source.
 *  - PDF: returns a short-lived signed upload token; the browser uploads straight to private
 *    storage, then calls POST /api/sources/:id/commit.
 *  - Text: stored and queued immediately.
 * Same file twice in one notebook returns the existing source (FR-1.5, I-02).
 */
export const POST = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const notebookId = uuidOr404((await ctx.params).id);
  const { user, supabase } = await requireUser();
  const body = await readJson(req, CreateSourceBody);

  const { data: nb, error: nbErr } = await supabase.from("notebooks").select("id").eq("id", notebookId).maybeSingle();
  if (nbErr) throw nbErr;
  if (!nb) throw new ApiError(404, "Not found.");

  const textBytes = body.kind === "text" ? new TextEncoder().encode(body.text) : null;
  const sha256 = body.kind === "pdf" ? body.sha256 : sha256Hex(textBytes!);

  // Dedupe before spending quota.
  const { data: existing, error: exErr } = await supabase
    .from("sources")
    .select(SOURCE_COLUMNS)
    .eq("notebook_id", notebookId)
    .eq("sha256", sha256)
    .maybeSingle();
  if (exErr) throw exErr;
  if (existing && existing.status !== "uploading") {
    return NextResponse.json({ source: existing, duplicate: true });
  }

  if (!existing) {
    const { count, error: cErr } = await supabase
      .from("sources")
      .select("id", { count: "exact", head: true })
      .eq("notebook_id", notebookId);
    if (cErr) throw cErr;
    if ((count ?? 0) >= LIMITS.sourcesPerNotebook) {
      throw new ApiError(429, `A notebook can have up to ${LIMITS.sourcesPerNotebook} sources.`);
    }
    if ((await ingestQueueDepth()) > INGEST_BACKPRESSURE_DEPTH) {
      throw new ApiError(429, "Busy right now — try again in a few minutes.", { retryAfterSeconds: 120 });
    }
    const today = new Date().toISOString().slice(0, 10);
    const uploads = await bumpCounter(`quota:uploads:${user.id}:${today}`, 86_400);
    if (uploads > LIMITS.uploadsPerDay) {
      throw new ApiError(429, `You can add up to ${LIMITS.uploadsPerDay} sources a day. Try again tomorrow.`);
    }
  }

  const sourceId = existing?.id ?? crypto.randomUUID();
  const storagePath = sourceStoragePath(user.id, sourceId, body.kind);
  const name = sanitizeFileName(body.name);

  if (!existing) {
    const { error: insErr } = await supabase.from("sources").insert({
      id: sourceId,
      notebook_id: notebookId,
      user_id: user.id,
      kind: body.kind,
      name,
      sha256,
      size_bytes: body.kind === "pdf" ? body.size : textBytes!.byteLength,
      status: "uploading",
      storage_path: storagePath,
    });
    if (insErr) {
      if (insErr.code === "23505") throw new ApiError(409, "This file is already being added. Refresh the page.");
      throw insErr;
    }
  }

  if (body.kind === "text") {
    const { error: upErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, textBytes!, { contentType: "text/plain", upsert: true });
    if (upErr) throw upErr;
    const { data: queued, error: qErr } = await supabase
      .from("sources")
      .update({ status: "queued" })
      .eq("id", sourceId)
      .select(SOURCE_COLUMNS)
      .single();
    if (qErr) throw qErr;
    await enqueueIngest({ userId: user.id, notebookId, sourceId });
    return NextResponse.json({ source: queued }, { status: 201 });
  }

  const { data: signed, error: sErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: true });
  if (sErr || !signed) throw sErr ?? new Error("no signed url");

  const { data: source, error: gErr } = await supabase.from("sources").select(SOURCE_COLUMNS).eq("id", sourceId).single();
  if (gErr) throw gErr;
  return NextResponse.json({ source, upload: { path: signed.path, token: signed.token } }, { status: 201 });
});
