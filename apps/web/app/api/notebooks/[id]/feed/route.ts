import { NextResponse } from "next/server";
import { Reel, SceneMedia } from "@reellm/core";
import { z } from "zod";
import { ApiError, requireUser, route, uuidOr404 } from "@/lib/api";
import type { CitationRef, FeedPage, FeedReel } from "@/lib/feed";

type Ctx = { params: Promise<{ id: string }> };

const PAGE_SIZE = 12;

/** Paged ready reels for a notebook, in source → topic → reel order (ARCHITECTURE §11). */
export const GET = route(async (req: Request, ctx: Ctx) => {
  const notebookId = uuidOr404((await ctx.params).id);
  const { supabase } = await requireUser();
  const cursor = new URL(req.url).searchParams.get("cursor");
  if (cursor && cursor.length > 80) throw new ApiError(400, "Bad cursor.");

  let q = supabase
    .from("reels")
    .select("id, topic_id, source_id, position, kind, script, media, sort_key")
    .eq("notebook_id", notebookId)
    .eq("status", "ready")
    .order("sort_key", { ascending: true })
    .limit(PAGE_SIZE + 1);
  if (cursor) q = q.gt("sort_key", cursor);
  const { data: rows, error } = await q;
  if (error) throw error;

  const page = (rows ?? []).slice(0, PAGE_SIZE);
  const nextCursor = (rows ?? []).length > PAGE_SIZE ? (page.at(-1)?.sort_key as string) : null;
  if (page.length === 0) return NextResponse.json({ reels: [], nextCursor: null } satisfies FeedPage);

  const topicIds = [...new Set(page.map((r) => r.topic_id as string))];
  const reelIds = page.map((r) => r.id as string);

  const [topicsRes, flaggedRes, attemptsRes] = await Promise.all([
    supabase.from("topics").select("id, title, planned_reels").in("id", topicIds),
    supabase.from("reels").select("topic_id").in("topic_id", topicIds).eq("status", "flagged"),
    supabase
      .from("quiz_attempts")
      .select("reel_id, chosen_index, correct, created_at")
      .in("reel_id", reelIds)
      .order("created_at", { ascending: false }),
  ]);
  if (topicsRes.error) throw topicsRes.error;
  const topics = new Map((topicsRes.data ?? []).map((t) => [t.id as string, t]));
  const skipped = new Map<string, number>();
  for (const f of flaggedRes.data ?? []) skipped.set(f.topic_id as string, (skipped.get(f.topic_id as string) ?? 0) + 1);
  const attempts = new Map<string, { chosenIndex: number; correct: boolean }>();
  for (const a of attemptsRes.data ?? []) {
    if (!attempts.has(a.reel_id as string)) attempts.set(a.reel_id as string, { chosenIndex: a.chosen_index as number, correct: a.correct as boolean });
  }

  // Resolve every cited chunk to "file · page".
  const reels: { row: (typeof page)[number]; script: z.infer<typeof Reel>; media: z.infer<typeof SceneMedia>[] }[] = [];
  for (const row of page) {
    const script = Reel.safeParse(row.script);
    if (!script.success) continue; // never render unvalidated output (PRD §9.2)
    const media = z.array(SceneMedia).safeParse(row.media ?? []);
    reels.push({ row, script: script.data, media: media.success ? media.data : [] });
  }
  const chunkIds = [...new Set(reels.flatMap((r) => [...r.script.scenes.flatMap((s) => s.citations), ...(r.script.quiz?.citations ?? [])]))];
  const { data: chunkRows, error: cErr } = await supabase.from("chunks").select("id, source_id, page_start").in("id", chunkIds);
  if (cErr) throw cErr;
  const sourceIds = [...new Set((chunkRows ?? []).map((c) => c.source_id as string))];
  const { data: sources } = await supabase.from("sources").select("id, name").in("id", sourceIds);
  const sourceName = new Map((sources ?? []).map((s) => [s.id as string, s.name as string]));
  const citationOf = new Map<string, CitationRef>();
  for (const c of chunkRows ?? []) {
    citationOf.set(c.id as string, {
      sourceId: c.source_id as string,
      sourceName: sourceName.get(c.source_id as string) ?? "Source",
      page: c.page_start as number,
    });
  }

  const out: FeedReel[] = [];
  for (const { row, script, media } of reels) {
    const ids = [...script.scenes.flatMap((s) => s.citations), ...(script.quiz?.citations ?? [])];
    const citations: Record<string, CitationRef> = {};
    for (const id of ids) {
      const ref = citationOf.get(id);
      if (ref) citations[id] = ref;
    }
    // PRD §9.1: a reel without at least one resolvable citation is never shown.
    if (Object.keys(citations).length === 0) continue;
    const topic = topics.get(row.topic_id as string);
    out.push({
      id: row.id as string,
      kind: script.kind,
      position: row.position as number,
      total: (topic?.planned_reels as number) || (row.position as number) + 1,
      topicId: row.topic_id as string,
      topicTitle: (topic?.title as string) ?? script.title,
      sourceId: row.source_id as string,
      skippedInSeries: skipped.get(row.topic_id as string) ?? 0,
      script,
      media,
      citations,
      attempt: attempts.get(row.id as string) ?? null,
    });
  }
  return NextResponse.json({ reels: out, nextCursor } satisfies FeedPage);
});
