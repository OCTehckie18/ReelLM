import { z } from "zod";

/** Thrown when required configuration is missing; message lists every bad variable by name. */
export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join("\n  - ")}`);
    this.name = "EnvError";
  }
}

const nonEmpty = z.string().trim().min(1);
const url = z.string().trim().url();

const supabasePublic = {
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: nonEmpty,
};

/** Variables the browser may see. Only the Supabase URL and anon key (safe with RLS). */
export const publicEnvSchema = z.object(supabasePublic);

/** Variables the Next.js server needs. No service-role key here (SECURITY §5.2). */
export const webEnvSchema = z.object({
  ...supabasePublic,
  REDIS_URL: url,
  APP_ORIGIN: url.optional(),
  ADMIN_EMAILS: z.string().default(""),
  LLM_PROVIDER: z.enum(["groq", "ollama", "mock"]).default("mock"),
  GROQ_API_KEY: z.string().optional(),
  LLM_MODEL_CHAT: z.string().optional(),
});

/** Variables the worker needs. Service-role key lives only here. */
export const workerEnvSchema = z.object({
  SUPABASE_URL: url,
  SUPABASE_SERVICE_ROLE_KEY: nonEmpty,
  REDIS_URL: url,
  LOG_SALT: nonEmpty,
  EMBED_MODEL: z.string().default("Xenova/all-MiniLM-L6-v2"),
  INGEST_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(1),
  REEL_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(4),
  LLM_PROVIDER: z.enum(["groq", "ollama", "mock"]).default("mock"),
  GROQ_API_KEY: z.string().optional(),
  /** Local LLM server for LLM_PROVIDER=ollama. */
  OLLAMA_BASE_URL: z.string().trim().url().optional(),
  LLM_MODEL_SCRIPT: z.string().optional(),
  LLM_MODEL_VERIFY: z.string().optional(),
  LLM_MODEL_CHAT: z.string().optional(),
  /** Requests/minute from the Groq console; the reel queue is limited to RPM / 3 jobs (≈3 calls per job). */
  GROQ_RPM: z.coerce.number().int().min(1).default(30),
  PIXABAY_API_KEY: z.string().optional(),
});

/** Variables the migration script needs. */
export const dbEnvSchema = z.object({
  DATABASE_URL: url,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type WebEnv = z.infer<typeof webEnvSchema>;
export type WorkerEnv = z.infer<typeof workerEnvSchema>;
export type DbEnv = z.infer<typeof dbEnvSchema>;

/**
 * Parse env with a schema. Throws EnvError naming each missing/invalid variable,
 * so processes refuse to start with incomplete config (ARCHITECTURE §14).
 */
export function parseEnv<S extends z.ZodTypeAny>(
  schema: S,
  source: Record<string, string | undefined> = process.env,
): z.infer<S> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((i) => {
      const name = i.path.join(".") || "(root)";
      return `${name}: ${i.message}`;
    });
    throw new EnvError(issues);
  }
  return result.data;
}
