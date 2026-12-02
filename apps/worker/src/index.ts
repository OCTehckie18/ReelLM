import { Queue, UnrecoverableError, Worker, type Job } from "bullmq";
import { Redis as IORedis } from "ioredis";
import { parseEnv, QUEUES, workerEnvSchema } from "@reellm/config";
import type { IngestJobPayload } from "@reellm/core";
import { embedText } from "./embed";
import { GENERIC_FAILURE, UserFacingError } from "./errors";
import { hashUser, log, setLogSalt } from "./log";
import { processIngest } from "./processors/ingest";
import { createServiceClient } from "./supabase";

const env = parseEnv(workerEnvSchema);
setLogSalt(env.LOG_SALT);

// BullMQ requires maxRetriesPerRequest: null on worker connections.
const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });
const db = createServiceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const reelQueue = new Queue(QUEUES.reel, { connection });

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

const ingestWorker = new Worker(
  QUEUES.ingest,
  async (job) => {
    const startedAt = Date.now();
    const data = job.data as Partial<IngestJobPayload>;
    const ctx = { jobId: job.id, traceId: data.traceId, user: data.userId ? hashUser(data.userId) : undefined };
    try {
      const result = await processIngest(job.data, {
        db,
        embed: (text) => embedText(text, env.EMBED_MODEL),
        enqueueOutline: async (payload) => {
          await reelQueue.add("outline", payload, {
            jobId: `outline-${payload.sourceId}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 1000 },
            removeOnComplete: 1000,
            removeOnFail: 1000,
          });
        },
      });
      await recordRun(job, "completed", startedAt);
      log.info({ ...ctx, ...result, durationMs: Date.now() - startedAt }, "ingest done");
      return result;
    } catch (err) {
      if (err instanceof UserFacingError) {
        await markFailed(data.sourceId, err.userMessage);
        await recordRun(job, "failed", startedAt, err.code);
        log.info({ ...ctx, code: err.code }, "ingest rejected");
        throw new UnrecoverableError(err.code); // do not retry user errors
      }
      const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (finalAttempt) await markFailed(data.sourceId, GENERIC_FAILURE);
      await recordRun(job, finalAttempt ? "failed" : "retrying", startedAt, "internal");
      log.error({ ...ctx, err: err instanceof Error ? err.message : String(err), finalAttempt }, "ingest error");
      throw err;
    }
  },
  { connection, concurrency: env.INGEST_CONCURRENCY },
);

// Heartbeat for health checks (ARCHITECTURE §13).
const heartbeat = setInterval(() => {
  connection.set("worker:heartbeat", String(Date.now()), "EX", 60).catch(() => {});
}, 15_000);

log.info({ queues: [QUEUES.ingest], concurrency: env.INGEST_CONCURRENCY }, "worker started");

async function shutdown(signal: string): Promise<void> {
  log.info({ signal }, "shutting down");
  clearInterval(heartbeat);
  await ingestWorker.close();
  await reelQueue.close();
  await connection.quit();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
