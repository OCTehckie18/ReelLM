import "server-only";
import { randomUUID } from "node:crypto";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { QUEUES } from "@reellm/config";
import type { IngestJobPayload } from "@reellm/core";
import { serverEnv } from "./env";

/** Queue depth above which new uploads are refused with 429 (ARCHITECTURE §12 backpressure). */
export const INGEST_BACKPRESSURE_DEPTH = Number(process.env.INGEST_BACKPRESSURE_DEPTH ?? 200);

const globalForQueue = globalThis as unknown as { __reellmRedis?: Redis; __reellmIngest?: Queue };

export function redis(): Redis {
  globalForQueue.__reellmRedis ??= new Redis(serverEnv().REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    lazyConnect: false,
  });
  return globalForQueue.__reellmRedis;
}

function ingestQueue(): Queue {
  globalForQueue.__reellmIngest ??= new Queue(QUEUES.ingest, {
    connection: new Redis(serverEnv().REDIS_URL, { maxRetriesPerRequest: 2 }),
  });
  return globalForQueue.__reellmIngest;
}

export async function ingestQueueDepth(): Promise<number> {
  const q = ingestQueue();
  const counts = await q.getJobCounts("waiting", "delayed", "prioritized");
  return (counts.waiting ?? 0) + (counts.delayed ?? 0) + (counts.prioritized ?? 0);
}

/** Enqueue ingestion. jobId is deterministic, so a double commit cannot create two jobs. */
export async function enqueueIngest(p: Omit<IngestJobPayload, "traceId">): Promise<void> {
  const payload: IngestJobPayload = { ...p, traceId: randomUUID() };
  await ingestQueue().add("ingest", payload, {
    jobId: `ingest-${p.sourceId}`,
    attempts: 5,
    backoff: { type: "exponential", delay: 1000, jitter: 0.5 },
    removeOnComplete: 1000,
    removeOnFail: 1000,
  });
}

/**
 * Fixed-window counter (e.g. uploads per user per day). Returns the count after increment.
 */
export async function bumpCounter(key: string, windowSeconds: number): Promise<number> {
  const r = redis();
  const n = await r.incr(key);
  if (n === 1) await r.expire(key, windowSeconds);
  return n;
}
