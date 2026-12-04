import type { SupabaseClient } from "@supabase/supabase-js";
import { gradientFor, type SceneMedia, type Tone } from "@reellm/core";

/** Pixabay asks API users to cache requests for 24 h (FR-3.3, SECURITY §13). */
export const MEDIA_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Mobile budget: ≤ 720p-ish, ≤ 4 MB per clip (DESIGN §11). */
const MAX_CLIP_BYTES = 4 * 1024 * 1024;

interface PixabayRendition {
  url: string;
  width: number;
  height: number;
  size: number;
  thumbnail?: string;
}
interface PixabayHit {
  id: number;
  pageURL: string;
  videos: Partial<Record<"large" | "medium" | "small" | "tiny", PixabayRendition>>;
}

/** Candidate stored in the cache: the fields we need, nothing else. */
export interface VideoCandidate {
  id: string;
  url: string;
  poster?: string;
  pageUrl: string;
  portrait: boolean;
}

export function normalizeQuery(q: string): string {
  return q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 4)
    .join(" ");
}

/** Pick the rendition that fits the mobile budget: small (≈960p) → tiny (≈640p). */
export function chooseRendition(hit: PixabayHit): PixabayRendition | null {
  for (const key of ["small", "tiny"] as const) {
    const r = hit.videos[key];
    if (r?.url && (r.size === 0 || r.size <= MAX_CLIP_BYTES)) return r;
  }
  return null;
}

export interface MediaDeps {
  db: SupabaseClient;
  pixabayKey?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

async function pixabaySearch(query: string, deps: MediaDeps): Promise<VideoCandidate[]> {
  if (!deps.pixabayKey) return [];
  const url = new URL("https://pixabay.com/api/videos/");
  url.searchParams.set("key", deps.pixabayKey);
  url.searchParams.set("q", query); // only a short phrase leaves the server, never source text
  url.searchParams.set("safesearch", "true"); // always (FR-3.2, U-31)
  url.searchParams.set("per_page", "20");
  const res = await (deps.fetchImpl ?? fetch)(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`pixabay ${res.status}`);
  const data = (await res.json()) as { hits?: PixabayHit[] };
  const out: VideoCandidate[] = [];
  for (const hit of data.hits ?? []) {
    const r = chooseRendition(hit);
    if (!r) continue;
    out.push({ id: `pixabay:${hit.id}`, url: r.url, poster: r.thumbnail, pageUrl: hit.pageURL, portrait: r.height > r.width });
  }
  // Portrait first: no cropping needed on a 9:16 reel.
  return out.sort((a, b) => Number(b.portrait) - Number(a.portrait));
}

/** Cached lookup: cache → Pixabay. Failures degrade to [] so the reel still gets a gradient (I-15). */
export async function videoCandidates(query: string, tone: Tone, deps: MediaDeps): Promise<VideoCandidate[]> {
  const q = normalizeQuery(query);
  if (!q) return [];
  const key = `pixabay|video|${tone}|${q}`;
  const now = deps.now?.() ?? Date.now();
  const { data: cached } = await deps.db.from("media_cache").select("result, expires_at").eq("query_key", key).maybeSingle();
  if (cached && Date.parse(cached.expires_at as string) > now) return cached.result as VideoCandidate[];
  try {
    const found = await pixabaySearch(q, deps);
    if (deps.pixabayKey) {
      await deps.db.from("media_cache").upsert(
        { query_key: key, result: found, expires_at: new Date(now + MEDIA_CACHE_TTL_MS).toISOString() },
        { onConflict: "query_key" },
      );
    }
    return found;
  } catch {
    return cached ? (cached.result as VideoCandidate[]) : [];
  }
}

/**
 * Resolve background media for each scene: cache → Pixabay video → gradient (ADR-013).
 * `usedIds` holds media already used in this series so a series does not repeat clips (U-34).
 */
export async function resolveSceneMedia(
  scenes: { id: string; media_query: string }[],
  tone: Tone,
  usedIds: Set<string>,
  deps: MediaDeps,
): Promise<SceneMedia[]> {
  const out: SceneMedia[] = [];
  for (const s of scenes) {
    const gradient = gradientFor(s.media_query + s.id, tone);
    const candidates = await videoCandidates(s.media_query, tone, deps);
    const pick = candidates.find((c) => !usedIds.has(c.id));
    if (pick) {
      usedIds.add(pick.id);
      out.push({
        scene_id: s.id,
        provider: "pixabay",
        kind: "video",
        url: pick.url,
        poster: pick.poster,
        media_id: pick.id,
        gradient,
        credit: { text: "Video: Pixabay", href: pick.pageUrl },
      });
    } else {
      out.push({ scene_id: s.id, provider: "gradient", kind: "gradient", gradient });
    }
  }
  return out;
}
