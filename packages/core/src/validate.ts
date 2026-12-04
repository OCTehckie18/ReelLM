import katex from "katex";
import { contentFilter } from "./content-filter";
import type { Reel } from "./schemas/reel";

export const WORDS_PER_MINUTE = 150;
export const MIN_REEL_SECONDS = 20;
export const MAX_REEL_SECONDS = 45;

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Spoken text of a reel, in playback order. */
export function spokenParts(reel: Reel): string[] {
  const parts = [reel.hook, ...reel.scenes.map((s) => s.narration), reel.takeaway];
  if (reel.quiz) parts.push(reel.quiz.question, reel.quiz.explanation);
  return parts;
}

/** Estimated narration length at 150 words/min (U-05). */
export function estimateDurationSeconds(reel: Reel): number {
  const words = spokenParts(reel).reduce((n, t) => n + wordCount(t), 0);
  return (words / WORDS_PER_MINUTE) * 60;
}

export function katexParses(source: string): boolean {
  try {
    katex.renderToString(source, { throwOnError: true, trust: false, strict: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** Every citation ID in a reel, scenes and quiz. */
export function reelCitations(reel: Reel): string[] {
  return [...reel.scenes.flatMap((s) => s.citations), ...(reel.quiz?.citations ?? [])];
}

export interface ValidationIssue {
  code: "citation" | "quiz" | "duration" | "equation" | "content" | "scene_ids";
  message: string;
}

/**
 * Deterministic post-validation (ARCHITECTURE §6.1). Runs after the Zod schema passes.
 * `allowedChunkIds` is exactly the set of chunk IDs sent in the prompt (FR-2.4).
 */
export function validateReel(reel: Reel, allowedChunkIds: Iterable<string>, expectedKind?: Reel["kind"]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const allowed = new Set(allowedChunkIds);

  const bad = reelCitations(reel).filter((id) => !allowed.has(id));
  if (bad.length > 0) {
    issues.push({ code: "citation", message: `Cited IDs that were not provided: ${[...new Set(bad)].join(", ")}` });
  }

  if (expectedKind && reel.kind !== expectedKind) {
    issues.push({ code: "quiz", message: `kind must be "${expectedKind}"` });
  }
  if (reel.kind === "quiz" && !reel.quiz) issues.push({ code: "quiz", message: "A quiz reel needs a quiz object." });
  if (reel.kind !== "quiz" && reel.quiz) issues.push({ code: "quiz", message: "Only quiz reels may include a quiz." });
  if (reel.quiz && reel.quiz.answer_index >= reel.quiz.options.length) {
    issues.push({ code: "quiz", message: "answer_index is outside the options." });
  }
  if (reel.quiz && new Set(reel.quiz.options.map((o) => o.trim().toLowerCase())).size !== reel.quiz.options.length) {
    issues.push({ code: "quiz", message: "Quiz options must be different." });
  }

  const ids = reel.scenes.map((s) => s.id);
  if (new Set(ids).size !== ids.length) issues.push({ code: "scene_ids", message: "Scene IDs must be unique." });

  const seconds = estimateDurationSeconds(reel);
  if (seconds < MIN_REEL_SECONDS || seconds > MAX_REEL_SECONDS) {
    issues.push({
      code: "duration",
      message: `Spoken length is about ${Math.round(seconds)} s; it must be ${MIN_REEL_SECONDS}–${MAX_REEL_SECONDS} s (${Math.ceil((MIN_REEL_SECONDS * WORDS_PER_MINUTE) / 60)}–${Math.floor((MAX_REEL_SECONDS * WORDS_PER_MINUTE) / 60)} words in total).`,
    });
  }

  for (const s of reel.scenes) {
    if (s.equation && !katexParses(s.equation)) {
      issues.push({ code: "equation", message: `Scene ${s.id} equation is not valid KaTeX.` });
    }
  }

  const texts = [reel.title, reel.hook, reel.takeaway, ...reel.scenes.flatMap((s) => [s.on_screen, s.narration])];
  if (reel.quiz) texts.push(reel.quiz.question, reel.quiz.explanation, ...reel.quiz.options);
  const hit = contentFilter(texts);
  if (hit) issues.push({ code: "content", message: `Blocked content (${hit.category}).` });

  return issues;
}

const STOPWORDS = new Set(
  "about above after again against because before being below between could does doing during each every from further have having here into itself just more most other ought ourselves over same should some such than that their theirs them themselves then there these they this those through under until very what when where which while whom with would your yours yourself think thing things like means called really another first second third".split(
    " ",
  ),
);

/** Content words (≥ 5 letters, not stopwords), lower-cased. */
export function keyTerms(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z][a-z-]{4,}/g) ?? [];
  return [...new Set(words.filter((w) => !STOPWORDS.has(w)))];
}

/**
 * Deterministic overlap check (ARCHITECTURE §6.2): at least one key term of each scene's
 * narration appears in the text of the chunks it cites. Returns scene IDs that fail.
 */
export function overlapFailures(reel: Reel, chunkText: Map<string, string>): string[] {
  const failures: string[] = [];
  for (const s of reel.scenes) {
    const cited = s.citations.map((id) => chunkText.get(id) ?? "").join(" ").toLowerCase();
    const terms = keyTerms(`${s.on_screen} ${s.narration}`);
    if (terms.length > 0 && !terms.some((t) => cited.includes(t))) failures.push(s.id);
  }
  return failures;
}
