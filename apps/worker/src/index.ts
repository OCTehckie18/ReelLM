import { Queue, UnrecoverableError, Worker, type Job } from "bullmq";
import { Redis as IORedis } from "ioredis";
import { parseEnv, QUEUES, workerEnvSchema } from "@reellm/config";
import type { IngestJobPayload, ReelJobPayload } from "@reellm/core";
import { createProvider, RateLimitedError } from "@reellm/llm";
import { embedText } from "./embed";
import { GENERIC_FAILURE, UserFacingError } from "./errors";
import { hashUser, log, setLogSalt } from "./log";
import { processIngest } from "./processors/ingest";
import { processOutline } from "./processors/outline";
import { finalizeSource, processReel, sortKey } from "./processors/reel";
import { createServiceClient } from "./supabase";

const env = parseEnv(workerEnvSchema);
setLogSalt(env.LOG_SALT);

// BullMQ requires maxRetriesPerRequest: null on worker connections.
const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
const db = createServiceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const reelQueue = new Queue(QUEUES.reel, { connection });
const llm = createProvider({
  provider: env.LLM_PROVIDER,
  groqApiKey: env.GROQ_API_KEY,
  models: {
    outline: env.LLM_MODEL_SCRIPT,
    script: env.LLM_MODEL_SCRIPT,
    verify: env.LLM_MODEL_VERIFY,
    chat: env.LLM_MODEL_CHAT,
  },
});

const RETRY = { attempts: 5, backoff: { type: "exponential" as const, delay: 1000, jitter: 0.5 } };

async function recordRun(job: Job, status: string, startedAt: number, errorCode?: string): Promise<void> {
  const { error } = await db.from("job_runs").insert({
    job_id: job.id ?? "unknown",
    queue: job.queueName,
    stage: job.name,
    source_id: (job.data as Partial<IngestJobPayload>).sourceId ?? null,
    status,
    attempt: job.attemptsMade + 1,
    duration_ms: Date.now() - startedAt,
    error_code: errorCode ?? null,
  });
  if (error) log.warn({ err: error.message }, "job_runs insert failed");
}

async function markFailed(sourceId: string | undefined, message: string): Promise<void> {
  if (!sourceId) return;
  await db.from("sources").update({ status: "failed", error: message }).eq("id", sourceId);
}

function ctxOf(job: Job) {
  const data = job.data as Partial<IngestJobPayload>;
  return { jobId: job.id, stage: job.name, traceId: data.traceId, user: data.userId ? hashUser(data.userId) : undefined };
}

// ---------------------------------------------------------------------------
// ingest queue
// ---------------------------------------------------------------------------
const ingestWorker = new Worker(
  QUEUES.ingest,
  async (job) => {
    const startedAt = Date.now();
    const data = job.data as Partial<IngestJobPayload>;
    try {
      const result = await processIngest(job.data, {
        db,
        embed: (text) => embedText(text, env.EMBED_MODEL),
        enqueueOutline: async (payload) => {
          await reelQueue.add("outline", payload, {
            jobId: `outline-${payload.sourceId}`,
            priority: 1,
            ...RETRY,
            removeOnComplete: 1000,
            removeOnFail: 1000,
          });
        },
      });
      await recordRun(job, "completed", startedAt);
      log.info({ ...ctxOf(job), ...result, durationMs: Date.now() - startedAt }, "ingest done");
      return result;
    } catch (err) {
      if (err instanceof UserFacingError) {
        await markFailed(data.sourceId, err.userMessage);
        await recordRun(job, "failed", startedAt, err.code);
        log.info({ ...ctxOf(job), code: err.code }, "ingest rejected");
        throw new UnrecoverableError(err.code); // do not retry user errors
      }
      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) await markFailed(data.sourceId, GENERIC_FAILURE);
      await recordRun(job, finalAttempt ? "failed" : "retrying", startedAt, "internal");
      log.error({ ...ctxOf(job), err: err instanceof Error ? err.message : String(err), finalAttempt }, "ingest error");
      throw err;
    }
  },
  { connection, concurrency: env.INGEST_CONCURRENCY },
);

// ---------------------------------------------------------------------------
// reel queue: "outline" and "reel" jobs, behind one global LLM limiter (ADR-010)
// ---------------------------------------------------------------------------
const reelWorker: Worker = new Worker(
  QUEUES.reel,
  async (job) => {
    const startedAt = Date.now();
    const deps = { db, llm, jobId: job.id ?? "unknown" };
    try {
      let result: unknown;
      if (job.name === "outline") {
        result = await processOutline(job.data, {
          ...deps,
          enqueueReel: async (payload: ReelJobPayload, priority: number) => {
            await reelQueue.add("reel", payload, {
              jobId: `reel-${payload.topicId}-${payload.position}`,
              priority,
              ...RETRY,
              removeOnComplete: 5000,
              removeOnFail: 5000,
            });
          },
        });
      } else if (job.name === "reel") {
        result = await processReel(job.data, { ...deps, media: { pixabayKey: env.PIXABAY_API_KEY } });
      } else {
        throw new UnrecoverableError(`unknown job ${job.name}`);
      }
      await recordRun(job, "completed", startedAt);
      log.info({ ...ctxOf(job), result, durationMs: Date.now() - startedAt }, `${job.name} done`);
      return result;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        // 429: pause the queue for retry-after; not counted as a failed attempt (ARCHITECTURE §5.3).
        await reelWorker.rateLimit(err.retryAfterMs);
        await recordRun(job, "rate_limited", startedAt, "429");
        throw Worker.RateLimitError();
      }
      const finalAttempt = err instanceof UserFacingError || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      await recordRun(job, finalAttempt ? "failed" : "retrying", startedAt, err instanceof UserFacingError ? err.code : "internal");
      log.error({ ...ctxOf(job), err: err instanceof Error ? err.message : String(err), finalAttempt }, `${job.name} error`);
      if (finalAttempt) await onFinalFailure(job, err);
      if (err instanceof UserFacingError) throw new UnrecoverableError(err.code);
      throw err;
    }
  },
  {
    connection,
    concurrency: env.REEL_CONCURRENCY,
    // Each reel job makes ~2–4 LLM calls; keep jobs/min under the provider's requests/min.
    limiter: { max: Math.max(1, Math.floor(env.GROQ_RPM / 3)), duration: 60_000 },
  },
);

/** A reel that can never be generated is stored as 'flagged' so the source can still finish. */
async function onFinalFailure(job: Job, err: unknown): Promise<void> {
  if (job.name === "outline") {
    const data = job.data as Partial<IngestJobPayload>;
    await markFailed(data.sourceId, err instanceof UserFacingError ? err.userMessage : "We couldn't plan reels for this source. Try again later.");
    return;
  }
  const p = job.data as ReelJobPayload;
  const { data: source } = await db.from("sources").select("created_at").eq("id", p.sourceId).maybeSingle();
  const { data: topic } = await db.from("topics").select("position").eq("id", p.topicId).maybeSingle();
  if (!source || !topic) return;
  await db.from("reels").upsert(
    {
      topic_id: p.topicId,
      user_id: p.userId,
      notebook_id: p.notebookId,
      source_id: p.sourceId,
      position: p.position,
      kind: p.kind,
      sort_key: sortKey(source.created_at as string, topic.position as number, p.position),
      script: {},
      media: null,
      status: "flagged",
      prompt_version: "n/a",
      model: llm.name,
    },
    { onConflict: "topic_id,position" },
  );
  await finalizeSource(db, p.sourceId);
}

// Heartbeat for health checks (ARCHITECTURE §13).
const heartbeat = setInterval(() => {
  connection.set("worker:heartbeat", String(Date.now()), "EX", 60).catch(() => {});
}, 15_000);

log.info(
  { queues: [QUEUES.ingest, QUEUES.reel], llm: llm.name, reelConcurrency: env.REEL_CONCURRENCY },
  "worker started",
);

async function shutdown(signal: string): Promise<void> {
  log.info({ signal }, "shutting down");
  clearInterval(heartbeat);
  await Promise.all([ingestWorker.close(), reelWorker.close()]);
  await reelQueue.close();
  await connection.quit();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
