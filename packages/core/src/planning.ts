import type { ReelKind } from "./schemas/reel";

export interface PlannedReel {
  position: number;
  kind: ReelKind;
  chunkIds: string[];
}

/** Max chunks per script prompt: ~4 × 650 tokens stays under the 3,500-token budget (ARCHITECTURE §7). */
export const MAX_CHUNKS_PER_REEL = 4;

/**
 * Plan a series for one topic without an LLM call (FR-2.2): concept reels walk through the
 * topic's chunks, then one quiz reel over the topic. 3–6 reels per topic.
 */
export function planSeries(chunkIds: string[]): PlannedReel[] {
  if (chunkIds.length === 0) return [];
  const conceptCount = Math.min(5, Math.max(2, Math.ceil(chunkIds.length / 2)));
  const reels: PlannedReel[] = [];
  for (let i = 0; i < conceptCount; i++) {
    // Spread chunks across concept reels; each reel gets its slice (at least one chunk).
    const start = Math.floor((i * chunkIds.length) / conceptCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * chunkIds.length) / conceptCount));
    reels.push({ position: i, kind: "concept", chunkIds: chunkIds.slice(start, end).slice(0, MAX_CHUNKS_PER_REEL) });
  }
  reels.push({ position: conceptCount, kind: "quiz", chunkIds: spread(chunkIds, MAX_CHUNKS_PER_REEL) });
  return reels;
}

/** Pick up to n items evenly from a list. */
function spread<T>(items: T[], n: number): T[] {
  if (items.length <= n) return [...items];
  return Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]!);
}

/**
 * Normalise LLM topics: drop unknown or duplicate chunk IDs, add unassigned chunks to the
 * nearest topic, merge empty topics away, cap the count, and keep source order.
 */
export function normalizeTopics(
  topics: { title: string; chunk_ids: string[] }[],
  orderedChunkIds: string[],
  maxTopics: number,
): { title: string; chunkIds: string[] }[] {
  const index = new Map(orderedChunkIds.map((id, i) => [id, i]));
  const seen = new Set<string>();
  let out = topics
    .map((t) => ({
      title: t.title.trim().slice(0, 80) || "Topic",
      chunkIds: t.chunk_ids.filter((id) => index.has(id) && !seen.has(id) && (seen.add(id), true)),
    }))
    .filter((t) => t.chunkIds.length > 0);

  if (out.length === 0) out = [{ title: "Overview", chunkIds: [] }];

  // Unassigned chunks join the topic holding the nearest earlier chunk.
  for (const id of orderedChunkIds) {
    if (seen.has(id)) continue;
    const pos = index.get(id)!;
    let best = out[0]!;
    let bestDist = Infinity;
    for (const t of out) {
      for (const c of t.chunkIds) {
        const d = Math.abs(index.get(c)! - pos);
        if (d < bestDist) {
          bestDist = d;
          best = t;
        }
      }
    }
    best.chunkIds.push(id);
    seen.add(id);
  }

  for (const t of out) t.chunkIds.sort((a, b) => index.get(a)! - index.get(b)!);
  out.sort((a, b) => index.get(a.chunkIds[0]!)! - index.get(b.chunkIds[0]!)!);

  while (out.length > maxTopics) {
    // Merge the smallest topic into its neighbour.
    let smallest = 0;
    for (let i = 1; i < out.length; i++) if (out[i]!.chunkIds.length < out[smallest]!.chunkIds.length) smallest = i;
    const into = smallest === 0 ? 1 : smallest - 1;
    out[into]!.chunkIds.push(...out[smallest]!.chunkIds);
    out[into]!.chunkIds.sort((a, b) => index.get(a)! - index.get(b)!);
    out.splice(smallest, 1);
  }
  return out;
}
