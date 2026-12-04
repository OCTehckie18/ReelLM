import type { SupabaseClient } from "@supabase/supabase-js";
import { InvalidOutputError, parseJsonObject, type LLMProvider } from "@reellm/llm";
import {
  overlapFailures,
  PROMPT_VERSION,
  Reel,
  ReelJobPayload,
  scriptPrompt,
  validateReel,
  Verification,
  verifyPrompt,
  type Reel as ReelT,
  type Tone,
} from "@reellm/core";
import { UserFacingError } from "../errors";
import { callLLM } from "../llm-call";
import { resolveSceneMedia, type MediaDeps } from "../media";

/** First try + one regeneration (FR-2.5). */
export const MAX_SCRIPT_ATTEMPTS = 2;

export interface ReelDeps {
  db: SupabaseClient;
  llm: LLMProvider;
  jobId: string;
  media: Omit<MediaDeps, "db">;
}

export interface ReelResult {
  skipped?: "topic_missing";
  status?: "ready" | "flagged";
  attempts?: number;
  problems?: string[];
}

export function sortKey(sourceCreatedAt: string, topicPosition: number, reelPosition: number): string {
  return `${new Date(sourceCreatedAt).toISOString()}|${String(topicPosition).padStart(3, "0")}|${String(reelPosition).padStart(2, "0")}`;
}

/**
 * reel job: script (LLM, JSON) → schema + deterministic checks → verification (overlap + LLM)
 * → regenerate once with the problems → media → save. Two failures → 'flagged' (hidden).
 */
export async function processReel(raw: unknown, deps: ReelDeps): Promise<ReelResult> {
  const p = ReelJobPayload.parse(raw);
  const { db } = deps;

  const { data: topic, error } = await db
    .from("topics")
    .select("id, user_id, source_id, title, position, chunk_ids")
    .eq("id", p.topicId)
    .maybeSingle();
  if (error) throw new Error(`load topic failed: ${error.message}`);
  if (!topic) return { skipped: "topic_missing" }; // source deleted while queued
  if (topic.user_id !== p.userId || topic.source_id !== p.sourceId) {
    throw new UserFacingError("ownership_mismatch", "This reel could not be processed.");
  }
  const topicChunks = new Set(topic.chunk_ids as string[]);
  if (!p.chunkIds.every((id) => topicChunks.has(id))) {
    throw new UserFacingError("chunk_mismatch", "This reel could not be processed.");
  }

  const { data: source, error: sErr } = await db
    .from("sources")
    .select("id, created_at, notebook_id, notebooks(style)")
    .eq("id", p.sourceId)
    .maybeSingle();
  if (sErr) throw new Error(`load source failed: ${sErr.message}`);
  if (!source) return { skipped: "topic_missing" };
  const tone: Tone = ((source.notebooks as unknown as { style?: string } | null)?.style === "light" ? "light" : "dark");

  const { data: chunks, error: cErr } = await db
    .from("chunks")
    .select("id, page_start, page_end, text")
    .in("id", p.chunkIds);
  if (cErr) throw new Error(`load chunks failed: ${cErr.message}`);
  const chunkById = new Map((chunks ?? []).map((c) => [c.id as string, c]));
  const promptChunks = p.chunkIds
    .map((id) => chunkById.get(id))
    .filter((c): c is NonNullable<typeof c> => !!c)
    .map((c) => ({ id: c.id as string, pageStart: c.page_start as number, pageEnd: c.page_end as number, text: c.text as string }));
  if (promptChunks.length === 0) throw new UserFacingError("no_chunks", "This reel's source text is missing.");
  const allowed = promptChunks.map((c) => c.id);
  const chunkText = new Map(promptChunks.map((c) => [c.id, c.text]));
  const meta = { userId: p.userId, jobId: deps.jobId };

  let reel: ReelT | null = null;
  let lastDraft: unknown = null;
  let problems: string[] = [];
  let model = "unknown";
  let attempts = 0;

  for (attempts = 1; attempts <= MAX_SCRIPT_ATTEMPTS; attempts++) {
    const prompt = scriptPrompt({
      topicTitle: topic.title as string,
      position: p.position,
      total: p.total,
      kind: p.kind,
      tone,
      chunks: promptChunks,
      previousProblems: problems,
    });
    const res = await callLLM(deps.llm, db, { ...prompt, json: true, maxTokens: 1200, temperature: 0.3, stage: "script" }, meta);
    model = res.model;

    let json: unknown;
    try {
      json = parseJsonObject(res.text);
    } catch (err) {
      if (!(err instanceof InvalidOutputError)) throw err;
      problems = ["Output was not valid JSON. Return a single JSON object."];
      continue;
    }
    lastDraft = json;
    const parsed = Reel.safeParse(json);
    if (!parsed.success) {
      problems = parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "root"}: ${i.message}`);
      continue;
    }
    const issues = validateReel(parsed.data, allowed, p.kind);
    if (issues.length > 0) {
      problems = issues.map((i) => i.message);
      continue;
    }

    // Verification: deterministic overlap first (free), then the LLM check (ARCHITECTURE §6.2).
    const noOverlap = overlapFailures(parsed.data, chunkText);
    const vPrompt = verifyPrompt(
      parsed.data.scenes.map((s) => ({
        id: s.id,
        narration: s.narration,
        citedText: s.citations.map((id) => chunkText.get(id) ?? "").join("\n"),
      })),
    );
    const vRes = await callLLM(deps.llm, db, { ...vPrompt, json: true, maxTokens: 600, temperature: 0, stage: "verify" }, meta);
    let unsupported: string[] = [];
    try {
      const v = Verification.parse(parseJsonObject(vRes.text));
      const verdict = new Map(v.results.map((r) => [r.scene_id, r]));
      unsupported = parsed.data.scenes
        .filter((s) => verdict.get(s.id)?.supported !== true)
        .map((s) => `Scene ${s.id} is not supported by its cited text${verdict.get(s.id)?.reason ? `: ${verdict.get(s.id)!.reason}` : ""}.`);
    } catch {
      unsupported = ["The verification step could not confirm the scenes."];
    }
    const failed = [...noOverlap.map((id) => `Scene ${id} uses no words from its cited text.`), ...unsupported];
    if (failed.length > 0) {
      problems = failed;
      continue;
    }
    reel = parsed.data;
    break;
  }

  const base = {
    topic_id: p.topicId,
    user_id: p.userId,
    notebook_id: p.notebookId,
    source_id: p.sourceId,
    position: p.position,
    kind: p.kind,
    sort_key: sortKey(source.created_at as string, topic.position as number, p.position),
    prompt_version: PROMPT_VERSION,
    model,
  };

  if (!reel) {
    // Hidden from the feed; the draft is kept for debugging and v2 "regenerate".
    await upsertReel(db, { ...base, script: lastDraft ?? {}, media: null, status: "flagged" });
    await finalizeSource(db, p.sourceId);
    return { status: "flagged", attempts: MAX_SCRIPT_ATTEMPTS, problems };
  }

  // Diversity: avoid clips already used by other reels of this series.
  const { data: siblings } = await db.from("reels").select("media").eq("topic_id", p.topicId).neq("position", p.position);
  const used = new Set<string>();
  for (const s of siblings ?? []) for (const m of (s.media as { media_id?: string }[] | null) ?? []) if (m.media_id) used.add(m.media_id);
  const media = await resolveSceneMedia(reel.scenes, reel.tone, used, { ...deps.media, db });

  await upsertReel(db, { ...base, script: reel, media, status: "ready" });
  await finalizeSource(db, p.sourceId);
  return { status: "ready", attempts };
}

async function upsertReel(db: SupabaseClient, row: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("reels").upsert(row, { onConflict: "topic_id,position" });
  if (error) throw new Error(`upsert reel failed: ${error.message}`);
}

/** Mark the source 'ready' once every planned reel has settled (ready or flagged). */
export async function finalizeSource(db: SupabaseClient, sourceId: string): Promise<void> {
  const { data: topics } = await db.from("topics").select("planned_reels").eq("source_id", sourceId);
  const planned = (topics ?? []).reduce((n, t) => n + ((t.planned_reels as number) ?? 0), 0);
  const { count } = await db
    .from("reels")
    .select("id", { count: "exact", head: true })
    .eq("source_id", sourceId)
    .in("status", ["ready", "flagged"]);
  if (planned > 0 && (count ?? 0) >= planned) {
    await db.from("sources").update({ status: "ready" }).eq("id", sourceId).eq("status", "generating");
  }
}
