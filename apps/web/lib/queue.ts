import "server-only";
import { randomUUID } from "node:crypto";
import { Queue, QueueEvents } from "bullmq";
import { Redis } from "ioredis";
import { QUEUES } from "@reellm/config";
import type { ChatJobPayload, ChatResult, IngestJobPayload } from "@reellm/core";
import { serverEnv } from "./env";

/** Queue depth above which new uploads are refused with 429 (ARCHITECTURE §12 backpressure). */
export const INGEST_BACKPRESSURE_DEPTH = Number(process.env.INGEST_BACKPRESSURE_DEPTH ?? 200);

const globalForQueue = globalThis as unknown as { __reellmRedis?: Redis; __reellmIngest?: Queue };

export function redis(): Redis {
  globalForQueue.__reellmRedis ??= new Redis(serverEnv().REDIS_URL, {
    // Commands sent before the connection is ready wait for it (the default). With the offline
    // queue off, the first request after startup, or any request while Redis reconnects, failed
    // at once with "Stream isn't writeable". The timeouts keep a real outage from hanging a request.
    maxRetriesPerRequest: 2,
    connectTimeout: 5_000,
    commandTimeout: 5_000,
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

// ---------------------------------------------------------------------------
// Request/response jobs: the route enqueues and waits for the worker's result (ADR-015).
// ---------------------------------------------------------------------------
const waiters = globalThis as unknown as { __reellmWait?: Map<string, { queue: Queue; events: QueueEvents }> };

function waitable(name: string): { queue: Queue; events: QueueEvents } {
  waiters.__reellmWait ??= new Map();
  let w = waiters.__reellmWait.get(name);
  if (!w) {
    const url = serverEnv().REDIS_URL;
    w = {
      queue: new Queue(name, { connection: new Redis(url, { maxRetriesPerRequest: 2 }) }),
      // QueueEvents blocks on a stream read, so it needs its own connection.
      events: new QueueEvents(name, { connection: new Redis(url, { maxRetriesPerRequest: null }) }),
    };
    waiters.__reellmWait.set(name, w);
  }
  return w;
}

export class JobFailedError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "JobFailedError";
  }
}
export class JobTimeoutError extends Error {}

async function runJob<T>(queueName: string, jobName: string, data: unknown, timeoutMs: number, opts: { jobId?: string } = {}): Promise<T> {
  const { queue, events } = waitable(queueName);
  await events.waitUntilReady();
  const job = await queue.add(jobName, data, {
    jobId: opts.jobId,
    attempts: 1,
    // Results (which may hold an answer) are dropped from Redis shortly after they are read.
    removeOnComplete: { age: 120 },
    removeOnFail: { age: 3600 },
  });
  try {
    return (await job.waitUntilFinished(events, timeoutMs)) as T;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/timed out/i.test(msg)) throw new JobTimeoutError(msg);
    throw new JobFailedError(msg);
  }
}

/** Grounded chat: ~1–5 s on Groq, up to a minute on a small local GPU; the worker embeds, retrieves and calls the LLM. */
export function runChat(payload: Omit<ChatJobPayload, "traceId">, timeoutMs = 90_000): Promise<ChatResult> {
  return runJob<ChatResult>(QUEUES.chat, "chat", { ...payload, traceId: randomUUID() }, timeoutMs);
}

/** Account deletion. jobId per user, so a double click cannot start two deletions. */
export function runDeleteAccount(userId: string, timeoutMs = 30_000): Promise<{ files: number }> {
  return runJob(QUEUES.account, "delete", { userId, traceId: randomUUID() }, timeoutMs, { jobId: `account-${userId}-${Date.now()}` });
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
