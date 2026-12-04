import type { Mood } from "./schemas/reel";

export interface MusicTrack {
  file: string;
  title: string;
  artist: string;
  mood: Mood;
  bpm: number;
  duration_s: number;
  license: string;
  source_url: string;
}

/** Small stable string hash (FNV-1a), for choices that must not change between replays. */
export function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Pick a track for a reel: filter by mood (fallback: any), choose by hash of reel ID (U-09). */
export function pickTrack(tracks: MusicTrack[], mood: Mood, reelId: string): MusicTrack | null {
  if (tracks.length === 0) return null;
  const pool = tracks.filter((t) => t.mood === mood);
  const list = pool.length > 0 ? pool : tracks;
  return list[stableHash(reelId) % list.length]!;
}

/** Snap a scene start to the nearest beat when within 150 ms (U-08). */
export function snapToBeat(seconds: number, bpm: number, toleranceS = 0.15): number {
  if (!(bpm > 0)) return seconds;
  const beat = 60 / bpm;
  const nearest = Math.round(seconds / beat) * beat;
  return Math.abs(nearest - seconds) <= toleranceS ? nearest : seconds;
}

/** Deterministic gradient for a query, used when no stock media is found. */
export function gradientFor(seed: string, tone: "dark" | "light"): string {
  const h = stableHash(seed);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40 + ((h >>> 9) % 80)) % 360;
  return tone === "dark"
    ? `linear-gradient(160deg, hsl(${hue1} 45% 18%), hsl(${hue2} 50% 8%))`
    : `linear-gradient(160deg, hsl(${hue1} 60% 88%), hsl(${hue2} 55% 72%))`;
}
