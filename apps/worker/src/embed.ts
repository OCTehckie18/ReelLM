import { join } from "node:path";
import { env as hfEnv, pipeline, type FeatureExtractionPipeline } from "@xenova/transformers";
import { meanPool, splitForEmbedding } from "@reellm/core";

export const EMBED_DIM = 384;

// Model files are downloaded once and cached on disk; no API key, no per-call cost.
hfEnv.cacheDir = process.env.MODEL_CACHE_DIR ?? join(process.cwd(), ".cache", "models");
hfEnv.allowLocalModels = false;

let extractor: Promise<FeatureExtractionPipeline> | null = null;

function getExtractor(model: string): Promise<FeatureExtractionPipeline> {
  extractor ??= pipeline("feature-extraction", model, { quantized: true }) as Promise<FeatureExtractionPipeline>;
  return extractor;
}

/**
 * Embed one chunk. MiniLM truncates at 256 word-pieces, so long chunks are embedded in
 * windows and mean-pooled (see packages/core/src/vectors.ts).
 */
export async function embedText(text: string, model: string): Promise<number[]> {
  const windows = splitForEmbedding(text);
  if (windows.length === 0) throw new Error("Cannot embed empty text");
  const fx = await getExtractor(model);
  const out = await fx(windows, { pooling: "mean", normalize: true });
  const data = out.data as Float32Array;
  const dims = out.dims as number[];
  const dim = dims[dims.length - 1]!;
  if (dim !== EMBED_DIM) throw new Error(`Expected ${EMBED_DIM}-d embeddings, got ${dim}`);
  const vectors: Float32Array[] = [];
  for (let i = 0; i < windows.length; i++) vectors.push(data.subarray(i * dim, (i + 1) * dim));
  return meanPool(vectors);
}
