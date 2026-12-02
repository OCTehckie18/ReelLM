import { describe, expect, it } from "vitest";
import { chunkPages, DEFAULT_CHUNK_OPTIONS, type PageText } from "../src/chunker";
import { estimateTokens } from "../src/text";

const SOURCE = "00000000-0000-4000-8000-000000000001";

function sentence(i: number): string {
  return `Sentence number ${i} explains how quantum states evolve over time in a closed system.`;
}

function makePages(pageCount: number, sentencesPerPage: number): PageText[] {
  let n = 0;
  return Array.from({ length: pageCount }, (_, p) => ({
    page: p + 1,
    text: Array.from({ length: sentencesPerPage }, () => sentence(n++)).join(" "),
  }));
}

describe("chunkPages (U-01)", () => {
  it("keeps every chunk inside the token window except the final tail", () => {
    const chunks = chunkPages(SOURCE, makePages(10, 30));
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks.slice(0, -1)) {
      expect(c.tokenEstimate).toBeGreaterThanOrEqual(DEFAULT_CHUNK_OPTIONS.minTokens);
      expect(c.tokenEstimate).toBeLessThanOrEqual(DEFAULT_CHUNK_OPTIONS.maxTokens);
    }
    expect(chunks.at(-1)!.tokenEstimate).toBeLessThanOrEqual(DEFAULT_CHUNK_OPTIONS.maxTokens);
  });

  it("token estimate matches the plain text estimate closely", () => {
    for (const c of chunkPages(SOURCE, makePages(4, 30))) {
      expect(Math.abs(c.tokenEstimate - estimateTokens(c.text))).toBeLessThanOrEqual(
        Math.ceil(c.text.split(" ").length / 2),
      );
    }
  });

  it("ends non-final chunks on a sentence boundary when possible", () => {
    const chunks = chunkPages(SOURCE, makePages(6, 30));
    for (const c of chunks.slice(0, -1)) expect(c.text).toMatch(/\.$/);
  });

  it("overlaps consecutive chunks by roughly 80 tokens", () => {
    const chunks = chunkPages(SOURCE, makePages(6, 30));
    for (let i = 1; i < chunks.length; i++) {
      const prev = chunks[i - 1]!;
      const cur = chunks[i]!;
      const prevWords = prev.text.split(" ").length;
      const overlapWords = prev.offset + prevWords - cur.offset;
      expect(overlapWords).toBeGreaterThan(0);
      const overlapText = prev.text.split(" ").slice(-overlapWords).join(" ");
      expect(cur.text.startsWith(overlapText)).toBe(true);
      const t = estimateTokens(overlapText);
      expect(t).toBeGreaterThanOrEqual(DEFAULT_CHUNK_OPTIONS.overlapTokens - 10);
      expect(t).toBeLessThanOrEqual(DEFAULT_CHUNK_OPTIONS.overlapTokens + 30);
    }
  });

  it("records page_start and page_end when a chunk crosses pages", () => {
    const chunks = chunkPages(SOURCE, makePages(8, 12));
    expect(chunks.some((c) => c.pageEnd > c.pageStart)).toBe(true);
    for (const c of chunks) expect(c.pageEnd).toBeGreaterThanOrEqual(c.pageStart);
    expect(chunks[0]!.pageStart).toBe(1);
    expect(chunks.at(-1)!.pageEnd).toBe(8);
  });

  it("is deterministic: same input gives the same IDs and hashes", () => {
    const a = chunkPages(SOURCE, makePages(5, 20));
    const b = chunkPages(SOURCE, makePages(5, 20));
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
    expect(new Set(a.map((c) => c.id)).size).toBe(a.length);
    expect(a[0]!.id).toMatch(/^c_[a-f0-9]{20}$/);
  });

  it("gives different IDs for different sources", () => {
    const a = chunkPages(SOURCE, makePages(2, 10));
    const b = chunkPages("00000000-0000-4000-8000-000000000002", makePages(2, 10));
    expect(a[0]!.id).not.toBe(b[0]!.id);
    expect(a[0]!.contentHash).toBe(b[0]!.contentHash);
  });

  it("skips empty pages and keeps real page numbers", () => {
    const chunks = chunkPages(SOURCE, [
      { page: 1, text: "   " },
      { page: 2, text: "Only page two has text." },
      { page: 3, text: "" },
    ]);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toMatchObject({ pageStart: 2, pageEnd: 2, text: "Only page two has text." });
  });

  it("returns nothing for an empty document", () => {
    expect(chunkPages(SOURCE, [])).toEqual([]);
    expect(chunkPages(SOURCE, [{ page: 1, text: "\n\t " }])).toEqual([]);
  });

  it("makes progress on text with no sentence breaks", () => {
    const text = Array.from({ length: 3000 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkPages(SOURCE, [{ page: 1, text }]);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.tokenEstimate).toBeLessThanOrEqual(DEFAULT_CHUNK_OPTIONS.maxTokens);
  });

  it("rejects invalid options", () => {
    expect(() => chunkPages(SOURCE, [], { minTokens: 100, maxTokens: 50, overlapTokens: 10 })).toThrow();
    expect(() => chunkPages(SOURCE, [], { minTokens: 100, maxTokens: 200, overlapTokens: 100 })).toThrow();
  });
});
