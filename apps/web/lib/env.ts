import "server-only";
import { parseEnv, webEnvSchema, type WebEnv } from "@reellm/config";

let cached: WebEnv | null = null;

/** Server env, validated once. Throws naming each missing variable. */
export function serverEnv(): WebEnv {
  cached ??= parseEnv(webEnvSchema);
  return cached;
}
