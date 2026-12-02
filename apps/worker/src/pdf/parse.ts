import { Worker } from "node:worker_threads";
import { LIMITS } from "@reellm/config";
import type { PageText } from "@reellm/core/node";

export type ParseFailure = "encrypted" | "invalid" | "too_many_pages" | "timeout" | "out_of_memory";

export type ParseResult =
  | { ok: true; numPages: number; pages: PageText[] }
  | { ok: false; code: ParseFailure; numPages?: number };

export interface ParseOptions {
  maxPages?: number;
  timeoutMs?: number;
  memoryMb?: number;
}

/**
 * Extract per-page text in an isolated worker thread with a memory cap and timeout.
 * A crash, hang or OOM in the parser kills only the thread, never the worker process.
 */
export function parsePdf(data: Uint8Array, opts: ParseOptions = {}): Promise<ParseResult> {
  const maxPages = opts.maxPages ?? LIMITS.maxPdfPages;
  const timeoutMs = opts.timeoutMs ?? LIMITS.parseTimeoutMs;
  const memoryMb = opts.memoryMb ?? LIMITS.parseMemoryMb;

  return new Promise((resolve) => {
    // Copy so the caller's buffer is never transferred/detached.
    const copy = new Uint8Array(data);
    const thread = new Worker(new URL("./parse-thread.mjs", import.meta.url), {
      workerData: { data: copy, maxPages },
      resourceLimits: { maxOldGenerationSizeMb: memoryMb, maxYoungGenerationSizeMb: 64 },
      // The thread must not inherit loaders/flags from the parent (e.g. tsx).
      execArgv: [],
      env: {},
      stdout: true,
      stderr: true,
    });
    let settled = false;
    const finish = (r: ParseResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void thread.terminate();
      resolve(r);
    };
    const timer = setTimeout(() => finish({ ok: false, code: "timeout" }), timeoutMs);
    thread.once("message", (msg: ParseResult) => finish(msg));
    thread.once("error", (err: Error & { code?: string }) =>
      finish({ ok: false, code: err.code === "ERR_WORKER_OUT_OF_MEMORY" ? "out_of_memory" : "invalid" }),
    );
    thread.once("exit", () => finish({ ok: false, code: "invalid" }));
  });
}
