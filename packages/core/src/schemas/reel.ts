import { z } from "zod";

/** Reel Script schema — LLM output contract (ARCHITECTURE §6.1). */
export const Scene = z.object({
  id: z.string().min(1).max(8),
  on_screen: z.string().min(1).max(90),
  narration: z.string().min(1).max(280),
  equation: z.string().max(200).optional(),
  emphasis: z.array(z.string().max(40)).max(3),
  media_query: z.string().min(1).max(40),
  citations: z.array(z.string()).min(1),
});
export type Scene = z.infer<typeof Scene>;

export const Quiz = z.object({
  question: z.string().min(1).max(140),
  options: z.array(z.string().min(1).max(80)).min(3).max(4),
  answer_index: z.number().int().min(0).max(3),
  explanation: z.string().min(1).max(240),
  citations: z.array(z.string()).min(1),
});
export type Quiz = z.infer<typeof Quiz>;

export const REEL_KINDS = ["concept", "quiz", "recap"] as const;
export type ReelKind = (typeof REEL_KINDS)[number];
export const MOODS = ["calm", "focus", "upbeat"] as const;
export type Mood = (typeof MOODS)[number];
export const TONES = ["dark", "light"] as const;
export type Tone = (typeof TONES)[number];

export const Reel = z.object({
  kind: z.enum(REEL_KINDS),
  title: z.string().min(1).max(60),
  hook: z.string().min(1).max(90),
  scenes: z.array(Scene).min(2).max(6),
  takeaway: z.string().min(1).max(120),
  quiz: Quiz.optional(),
  mood: z.enum(MOODS),
  tone: z.enum(TONES),
});
export type Reel = z.infer<typeof Reel>;

/** Outline stage output: topics grouping chunk IDs (FR-2.1). */
export const Outline = z.object({
  topics: z
    .array(
      z.object({
        title: z.string().min(1).max(80),
        chunk_ids: z.array(z.string()).min(1),
      }),
    )
    .min(1)
    .max(15),
});
export type Outline = z.infer<typeof Outline>;

/** Verification stage output (ARCHITECTURE §6.2). */
export const Verification = z.object({
  results: z.array(
    z.object({
      scene_id: z.string(),
      supported: z.boolean(),
      reason: z.string().max(300).optional().default(""),
    }),
  ),
});
export type Verification = z.infer<typeof Verification>;

/** Resolved background media for one scene, stored in reels.media. */
export const SceneMedia = z.object({
  scene_id: z.string(),
  provider: z.enum(["pixabay", "unsplash", "gradient"]),
  kind: z.enum(["video", "photo", "gradient"]),
  url: z.string().optional(),
  poster: z.string().optional(),
  media_id: z.string().optional(),
  /** CSS gradient for the fallback (and as a placeholder while video loads). */
  gradient: z.string(),
  credit: z.object({ text: z.string(), href: z.string().optional() }).optional(),
});
export type SceneMedia = z.infer<typeof SceneMedia>;

/** Reel job payload: one reel of one topic. */
export const ReelJobPayload = z
  .object({
    userId: z.string().uuid(),
    notebookId: z.string().uuid(),
    sourceId: z.string().uuid(),
    topicId: z.string().uuid(),
    position: z.number().int().min(0).max(5),
    kind: z.enum(REEL_KINDS),
    total: z.number().int().min(1).max(6),
    chunkIds: z.array(z.string()).min(1).max(8),
    traceId: z.string().min(8).max(64),
  })
  .strict();
export type ReelJobPayload = z.infer<typeof ReelJobPayload>;
