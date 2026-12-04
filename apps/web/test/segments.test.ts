import { describe, expect, it } from "vitest";
import type { Reel } from "@reellm/core";
import { msPerWord, segmentsFor, wordIndexAt } from "../lib/player/segments";

const scene = (id: string) => ({ id, on_screen: "x", narration: `narration ${id}`, emphasis: [], media_query: "q", citations: ["c_a"] });
const reel = (kind: Reel["kind"]): Reel => ({
  kind,
  title: "t",
  hook: "hook text",
  scenes: [scene("s1"), scene("s2")],
  takeaway: "take",
  mood: "calm",
  tone: "dark",
  ...(kind === "quiz" ? { quiz: { question: "q", options: ["a", "b", "c"], answer_index: 0, explanation: "e", citations: ["c_a"] } } : {}),
});

describe("player segments", () => {
  it("orders hook, scenes, takeaway", () => {
    expect(segmentsFor(reel("concept")).map((s) => s.kind)).toEqual(["hook", "scene", "scene", "takeaway"]);
    expect(segmentsFor(reel("concept")).at(-1)!.sceneIndex).toBe(1);
  });
  it("quiz reels stop before the takeaway to wait for an answer", () => {
    expect(segmentsFor(reel("quiz")).map((s) => s.kind)).toEqual(["hook", "scene", "scene"]);
  });
  it("maps boundary char offsets to word indexes", () => {
    const t = "the wave function collapses";
    expect(wordIndexAt(t, 0)).toBe(0);
    expect(wordIndexAt(t, 4)).toBe(1);
    expect(wordIndexAt(t, 9)).toBe(2);
    expect(wordIndexAt(t, 18)).toBe(3);
  });
  it("uses 150 words per minute", () => {
    expect(msPerWord()).toBe(400);
    expect(msPerWord(1.5)).toBeCloseTo(266.67, 1);
  });
});
