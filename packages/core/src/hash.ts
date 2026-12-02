import { createHash } from "node:crypto";
import { normalizeWhitespace } from "./text";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Hash of chunk text that ignores whitespace differences (FR-1.5 dedupe). */
export function contentHash(text: string): string {
  return sha256Hex(normalizeWhitespace(text));
}

/** Deterministic chunk ID: sha256(source_id|page|offset), shortened for prompts (ARCHITECTURE §6.3). */
export function chunkId(sourceId: string, pageStart: number, offset: number): string {
  return "c_" + sha256Hex(`${sourceId}|${pageStart}|${offset}`).slice(0, 20);
}
