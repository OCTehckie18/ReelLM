import { WORDS_PER_MINUTE, type Reel } from "@reellm/core";

export type SegmentKind = "hook" | "scene" | "takeaway";

/** One spoken step of a reel: the hook, each scene, then the takeaway. */
export interface Segment {
  kind: SegmentKind;
  /** Index into reel.scenes whose background and citations apply. */
  sceneIndex: number;
  text: string;
}

/** Playback order (DESIGN §4.2). Quiz reels stop after the scenes and wait for an answer. */
export function segmentsFor(reel: Reel): Segment[] {
  const segs: Segment[] = [{ kind: "hook", sceneIndex: 0, text: reel.hook }];
  reel.scenes.forEach((s, i) => segs.push({ kind: "scene", sceneIndex: i, text: s.narration }));
  if (reel.kind !== "quiz") segs.push({ kind: "takeaway", sceneIndex: reel.scenes.length - 1, text: reel.takeaway });
  return segs;
}

export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Milliseconds per word at the given rate (fallback when speech gives no boundary events). */
export function msPerWord(rate = 1): number {
  return 60_000 / (WORDS_PER_MINUTE * rate);
}

/** Map a character offset from a speech boundary event to a word index. */
export function wordIndexAt(text: string, charIndex: number): number {
  const before = text.slice(0, Math.max(0, charIndex));
  return Math.max(0, splitWords(before).length - (/\s$/.test(before) || before.length === 0 ? 0 : 1));
}

/** Minimum time a segment stays on screen, so short hooks are readable (DESIGN §4.2: hook 2–3 s). */
export function minSegmentMs(kind: SegmentKind): number {
  return kind === "hook" ? 2500 : kind === "takeaway" ? 3000 : 4000;
}
