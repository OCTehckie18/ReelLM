import { chunkId, contentHash } from "./hash";
import { normalizeWhitespace } from "./text";

export interface PageText {
  /** 1-based page number. */
  page: number;
  text: string;
}

export interface Chunk {
  id: string;
  pageStart: number;
  pageEnd: number;
  /** Index of the chunk's first word in the whole source (deterministic). */
  offset: number;
  text: string;
  contentHash: string;
  tokenEstimate: number;
}

export interface ChunkOptions {
  minTokens: number;
  maxTokens: number;
  overlapTokens: number;
}

/** FR-1.3: ~500–800 tokens per chunk, ~80-token overlap. */
export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  minTokens: 500,
  maxTokens: 800,
  overlapTokens: 80,
};

interface Word {
  text: string;
  page: number;
  tokens: number;
  endsSentence: boolean;
}

const SENTENCE_END = /[.!?:;]["')\]]*$/;

function wordTokens(word: string): number {
  // ≈ 4 chars per token, counting the joining space. Kept fractional so sums
  // match estimateTokens() on the joined text instead of drifting upward.
  return (word.length + 1) / 4;
}

function toWords(pages: PageText[]): Word[] {
  const words: Word[] = [];
  const sorted = [...pages].sort((a, b) => a.page - b.page);
  for (const { page, text } of sorted) {
    const clean = normalizeWhitespace(text);
    if (!clean) continue; // empty page skipped
    for (const w of clean.split(" ")) {
      words.push({ text: w, page, tokens: wordTokens(w), endsSentence: SENTENCE_END.test(w) });
    }
  }
  return words;
}

/**
 * Split page texts into overlapping, page-aware chunks.
 * - Windows end on a sentence boundary between min and max tokens when possible.
 * - Each chunk records the first and last page it spans.
 * - IDs are deterministic for (sourceId, pageStart, offset), so re-running ingestion upserts the same rows.
 */
export function chunkPages(
  sourceId: string,
  pages: PageText[],
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): Chunk[] {
  const { minTokens, maxTokens, overlapTokens } = options;
  if (!(minTokens > 0 && maxTokens >= minTokens && overlapTokens >= 0 && overlapTokens < minTokens)) {
    throw new Error("Invalid chunk options");
  }
  const words = toWords(pages);
  const chunks: Chunk[] = [];
  let start = 0;

  while (start < words.length) {
    let tokens = 0;
    let end = start; // exclusive
    let lastSentenceEnd = -1;
    while (end < words.length && tokens + words[end]!.tokens <= maxTokens) {
      tokens += words[end]!.tokens;
      if (tokens >= minTokens && words[end]!.endsSentence) lastSentenceEnd = end + 1;
      end++;
    }
    if (end === start) end = start + 1; // a single word longer than maxTokens still makes progress
    const reachedDocEnd = end >= words.length;
    if (!reachedDocEnd && lastSentenceEnd > start) end = lastSentenceEnd;

    const slice = words.slice(start, end);
    const text = slice.map((w) => w.text).join(" ");
    const pageStart = slice[0]!.page;
    chunks.push({
      id: chunkId(sourceId, pageStart, start),
      pageStart,
      pageEnd: slice[slice.length - 1]!.page,
      offset: start,
      text,
      contentHash: contentHash(text),
      tokenEstimate: Math.round(slice.reduce((n, w) => n + w.tokens, 0)),
    });

    if (end >= words.length) break;

    // Step back ~overlapTokens for the next window, but always move forward.
    let back = end;
    let overlap = 0;
    while (back > start + 1 && overlap < overlapTokens) {
      back--;
      overlap += words[back]!.tokens;
    }
    start = Math.max(back, start + 1);
  }

  return chunks;
}
