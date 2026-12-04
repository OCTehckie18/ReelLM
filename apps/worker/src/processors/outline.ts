import type { SupabaseClient } from "@supabase/supabase-js";
import type { LLMProvider } from "@reellm/llm";
import { parseJsonObject } from "@reellm/llm";
import {
  IngestJobPayload,
  normalizeTopics,
  Outline,
  outlinePrompt,
  planSeries,
  type ReelJobPayload,
} from "@reellm/core";
import { UserFacingError } from "../errors";
import { callLLM } from "../llm-call";

/** 10 topics × ≤ 6 reels = the 60-reels-per-source cap (PRD §9.2). */
export const MAX_TOPICS = 10;
/** Chunks per outline call; each is shown by its opening words to keep the prompt small. */
const OUTLINE_BATCH = 40;
const SNIPPET_WORDS = 60;

export interface OutlineDeps {
  db: SupabaseClient;
  llm: LLMProvider;
  jobId: string;
  enqueueReel: (payload: ReelJobPayload, priority: number) => Promise<void>;
}

export interface OutlineResult {
  skipped?: "source_missing";
  topics?: number;
  reels?: number;
}

/**
 * outline job: chunks → topics (LLM) → series plan (deterministic) → one reel job per reel.
 * Idempotent: topics upsert by (source_id, position); reel job IDs are deterministic.
 */
export async function processOutline(raw: unknown, deps: OutlineDeps): Promise<OutlineResult> {
  const payload = IngestJobPayload.parse(raw);
  const { db } = deps;

  const { data: source, error } = await db
    .from("sources")
    .select("id, user_id, notebook_id")
    .eq("id", payload.sourceId)
    .maybeSingle();
  if (error) throw new Error(`load source failed: ${error.message}`);
  if (!source) return { skipped: "source_missing" };
  if (source.user_id !== payload.userId || source.notebook_id !== payload.notebookId) {
    throw new UserFacingError("ownership_mismatch", "This source could not be processed.");
  }

  const { data: chunks, error: cErr } = await db
    .from("chunks")
    .select("id, page_start, page_end, text, ord")
    .eq("source_id", source.id)
    .order("ord", { ascending: true });
  if (cErr) throw new Error(`load chunks failed: ${cErr.message}`);
  if (!chunks || chunks.length === 0) throw new UserFacingError("no_chunks", "We couldn't find any text to make reels from.");

  const ordered = chunks.map((c) => c.id as string);
  const rawTopics: { title: string; chunk_ids: string[] }[] = [];
  for (let i = 0; i < chunks.length; i += OUTLINE_BATCH) {
    const batch = chunks.slice(i, i + OUTLINE_BATCH);
    const share = Math.max(1, Math.round((MAX_TOPICS * batch.length) / chunks.length));
    const prompt = outlinePrompt(
      batch.map((c) => ({
        id: c.id as string,
        pageStart: c.page_start as number,
        pageEnd: c.page_end as number,
        text: (c.text as string).split(/\s+/).slice(0, SNIPPET_WORDS).join(" "),
      })),
      share,
    );
    const res = await callLLM(deps.llm, db, { ...prompt, json: true, maxTokens: 1200, temperature: 0.2, stage: "outline" }, {
      userId: source.user_id as string,
      jobId: deps.jobId,
    });
    const parsed = Outline.safeParse(parseJsonObject(res.text));
    // An unusable outline batch falls back to one topic for the batch rather than failing the source.
    if (parsed.success) rawTopics.push(...parsed.data.topics);
    else rawTopics.push({ title: "Overview", chunk_ids: batch.map((c) => c.id as string) });
  }

  const topics = normalizeTopics(rawTopics, ordered, MAX_TOPICS);

  const topicRows = topics.map((t, position) => ({
    source_id: source.id,
    user_id: source.user_id,
    title: t.title,
    position,
    chunk_ids: t.chunkIds,
    planned_reels: planSeries(t.chunkIds).length,
  }));
  const { data: saved, error: tErr } = await db
    .from("topics")
    .upsert(topicRows, { onConflict: "source_id,position" })
    .select("id, position, chunk_ids, title");
  if (tErr || !saved) throw new Error(`upsert topics failed: ${tErr?.message}`);
  // Remove topics left from an earlier, longer outline (cascades their reels).
  await db.from("topics").delete().eq("source_id", source.id).gte("position", topics.length);

  await db.from("sources").update({ status: "generating", error: null }).eq("id", source.id);

  let reelCount = 0;
  const byPosition = [...saved].sort((a, b) => (a.position as number) - (b.position as number));
  for (const topic of byPosition) {
    const plan = planSeries(topic.chunk_ids as string[]);
    for (const reel of plan) {
      // FR-2.6: the first 3 reels of the first topic jump the queue so the feed opens fast.
      const priority = topic.position === 0 && reel.position < 3 ? 1 : 10 + (topic.position as number);
      await deps.enqueueReel(
        {
          userId: payload.userId,
          notebookId: payload.notebookId,
          sourceId: payload.sourceId,
          topicId: topic.id as string,
          position: reel.position,
          kind: reel.kind,
          total: plan.length,
          chunkIds: reel.chunkIds,
          traceId: payload.traceId,
        },
        priority,
      );
      reelCount++;
    }
  }
  return { topics: topics.length, reels: reelCount };
}
