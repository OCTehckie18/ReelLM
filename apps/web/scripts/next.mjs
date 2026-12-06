// Runs the Next.js CLI with the repo-root .env.local loaded, so web, worker and migrations share
// one env file in local dev. Next caches its own env load from apps/web (so loadEnvConfig in
// next.config is a no-op), and Node rejects --env-file in the NODE_OPTIONS Next passes to its
// child processes. Loading here puts the values in process.env, which children inherit.
// Variables already set (Docker, CI, hosting) win over the file.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../../../.env.local", import.meta.url));
if (existsSync(envFile)) {
  for (const [key, value] of Object.entries(parseEnv(readFileSync(envFile, "utf8")))) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

await import("next/dist/bin/next");
