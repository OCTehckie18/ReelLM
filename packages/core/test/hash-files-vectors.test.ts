import { describe, expect, it } from "vitest";
import { contentHash, sha256Hex } from "../src/hash";
import { isPdfBytes, isPlainTextBytes, sanitizeFileName, titleFromFileName } from "../src/files";
import { l2Normalize, meanPool, splitForEmbedding, toPgVector } from "../src/vectors";
import { CreateSourceBody } from "../src/schemas/api";

const enc = new TextEncoder();

describe("hashing (U-02)", () => {
  it("same bytes give the same hash", () => {
    expect(sha256Hex(enc.encode("abc"))).toBe(sha256Hex("abc"));
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("chunk hash ignores whitespace differences", () => {
    expect(contentHash("a  b\n\tc ")).toBe(contentHash("a b c"));
    expect(contentHash("a b c")).not.toBe(contentHash("a b d"));
  });
});

describe("file checks (FR-1.1, S-10)", () => {
  it("detects PDFs by magic bytes, not name", () => {
    expect(isPdfBytes(enc.encode("%PDF-1.7\n..."))).toBe(true);
    expect(isPdfBytes(enc.encode("MZ\x90\x00 not a pdf"))).toBe(false);
    expect(isPdfBytes(new Uint8Array())).toBe(false);
  });
  it("accepts UTF-8 text and rejects binary", () => {
    expect(isPlainTextBytes(enc.encode("Wave function Ψ and नमस्ते"))).toBe(true);
    expect(isPlainTextBytes(new Uint8Array([0x48, 0x00, 0x49]))).toBe(false);
    expect(isPlainTextBytes(new Uint8Array([0xff, 0xfe, 0xfd]))).toBe(false);
  });
  it("sanitises path traversal and control characters", () => {
    expect(sanitizeFileName("../../x.pdf")).toBe("x.pdf");
    expect(sanitizeFileName("C:\\Users\\a\\notes.pdf")).toBe("notes.pdf");
    expect(sanitizeFileName("bad\u0000na\u202eme.pdf")).toBe("badname.pdf");
    expect(sanitizeFileName("...")).toBe("Untitled");
  });
  it("caps long names at 120 characters and keeps the extension", () => {
    const out = sanitizeFileName("a".repeat(300) + ".pdf");
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith(".pdf")).toBe(true);
  });
  it("suggests a notebook title from a file name", () => {
    expect(titleFromFileName("qm_notes-ch2.pdf")).toBe("qm notes ch2");
    expect(titleFromFileName("___.pdf")).toBe("My notebook");
  });
});

describe("embedding helpers", () => {
  it("splits long text into windows and folds a tiny tail", () => {
    const text = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    const parts = splitForEmbedding(text, 180);
    expect(parts).toHaveLength(2); // 180 + 220 (40-word tail folded in)
    expect(parts.join(" ")).toBe(text);
    expect(splitForEmbedding("   ")).toEqual([]);
  });
  it("mean-pools to a unit vector", () => {
    const v = meanPool([
      [1, 0],
      [0, 1],
    ]);
    expect(v[0]).toBeCloseTo(Math.SQRT1_2);
    expect(Math.hypot(...v)).toBeCloseTo(1);
    expect(() => meanPool([])).toThrow();
    expect(() => meanPool([[1], [1, 2]])).toThrow();
    expect(l2Normalize([0, 0])).toEqual([0, 0]);
  });
  it("formats pgvector literals", () => {
    expect(toPgVector([0.5, -1, Number.NaN])).toBe("[0.5,-1,0]");
  });
});

describe("API schemas", () => {
  it("validates PDF and text source bodies", () => {
    expect(
      CreateSourceBody.safeParse({ kind: "pdf", name: "a.pdf", size: 10, sha256: "a".repeat(64) }).success,
    ).toBe(true);
    expect(
      CreateSourceBody.safeParse({ kind: "pdf", name: "a.pdf", size: 26 * 1024 * 1024, sha256: "a".repeat(64) })
        .success,
    ).toBe(false);
    expect(CreateSourceBody.safeParse({ kind: "text", name: "n", text: "x".repeat(50_001) }).success).toBe(false);
    expect(CreateSourceBody.safeParse({ kind: "text", name: "n", text: "hello", extra: 1 }).success).toBe(false);
  });
});
