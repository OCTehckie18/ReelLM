import { createHash } from "node:crypto";
import pino from "pino";

/**
 * Structured logs (ARCHITECTURE §13). Never log source text, prompts, completions,
 * emails or tokens — only IDs, sizes, durations and codes (SECURITY §11).
 */
export const log = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { svc: "worker" },
  redact: { paths: ["text", "*.text", "email", "*.email", "token", "*.token"], remove: true },
});

let salt = "";
export function setLogSalt(s: string): void {
  salt = s;
}

/** sha256(user_id + LOG_SALT), shortened. */
export function hashUser(userId: string): string {
  return createHash("sha256").update(userId + salt).digest("hex").slice(0, 16);
}
