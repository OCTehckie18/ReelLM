import { describe, expect, it } from "vitest";
import { EnvError, parseEnv, workerEnvSchema } from "../src/env";

describe("parseEnv (U-12)", () => {
  it("names every missing variable", () => {
    try {
      parseEnv(workerEnvSchema, { REDIS_URL: "redis://localhost:6379" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      const msg = (e as Error).message;
      expect(msg).toContain("SUPABASE_URL");
      expect(msg).toContain("SUPABASE_SERVICE_ROLE_KEY");
      expect(msg).toContain("LOG_SALT");
      expect(msg).not.toContain("REDIS_URL");
    }
  });

  it("applies defaults and coerces numbers", () => {
    const env = parseEnv(workerEnvSchema, {
      SUPABASE_URL: "https://x.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "k",
      REDIS_URL: "redis://localhost:6379",
      LOG_SALT: "s",
      INGEST_CONCURRENCY: "2",
    });
    expect(env.INGEST_CONCURRENCY).toBe(2);
    expect(env.LLM_PROVIDER).toBe("mock");
  });
});
