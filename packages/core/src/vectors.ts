/**
 * MiniLM truncates input at 256 word-pieces, but chunks are 500–800 tokens.
 * We embed a chunk in windows of ≤ maxWords words and mean-pool the normalised
 * vectors, so the whole chunk contributes to its embedding.
 */
export function splitForEmbedding(text: string, maxWords = 180): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const windows: string[] = [];
  for (let i = 0; i < words.length; i += maxWords) {
    windows.push(words.slice(i, i + maxWords).join(" "));
  }
  // Fold a tiny trailing window into the previous one so it doesn't dominate the mean.
  if (windows.length > 1) {
    const last = windows[windows.length - 1]!;
    if (last.split(" ").length < maxWords / 4) {
      windows.pop();
      windows[windows.length - 1] += " " + last;
    }
  }
  return windows;
}

export function l2Normalize(v: ArrayLike<number>): number[] {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i]! * v[i]!;
  const norm = Math.sqrt(sum);
  const out = new Array<number>(v.length);
  for (let i = 0; i < v.length; i++) out[i] = norm === 0 ? 0 : v[i]! / norm;
  return out;
}

/** Mean of vectors, then L2-normalised (cosine-ready). */
export function meanPool(vectors: ArrayLike<number>[]): number[] {
  if (vectors.length === 0) throw new Error("meanPool needs at least one vector");
  const dim = vectors[0]!.length;
  const acc = new Array<number>(dim).fill(0);
  for (const v of vectors) {
    if (v.length !== dim) throw new Error(`Vector size mismatch: ${v.length} vs ${dim}`);
    for (let i = 0; i < dim; i++) acc[i]! += v[i]!;
  }
  return l2Normalize(acc.map((x) => x / vectors.length));
}

/** pgvector literal: "[0.1,0.2,...]". */
export function toPgVector(v: ArrayLike<number>): string {
  return "[" + Array.from(v, (x) => (Number.isFinite(x) ? Number(x.toFixed(7)) : 0)).join(",") + "]";
}
