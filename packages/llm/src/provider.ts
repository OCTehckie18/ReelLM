export type Stage = "outline" | "script" | "verify" | "chat";

export interface CompletionRequest {
  system: string;
  user: string;
  /** Ask for a JSON object response where the provider supports it. */
  json: boolean;
  maxTokens: number;
  temperature: number;
  stage: Stage;
}

export interface CompletionResult {
  text: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}

/** ARCHITECTURE §7: callers depend only on this interface; switching provider is config. */
export interface LLMProvider {
  readonly name: string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

/** Provider said slow down. Not a failure: the job is delayed by `retryAfterMs` (ARCHITECTURE §5.3). */
export class RateLimitedError extends Error {
  constructor(public readonly retryAfterMs: number) {
    super(`rate limited, retry in ${retryAfterMs} ms`);
    this.name = "RateLimitedError";
  }
}

/** Transient provider failure (5xx, timeout, network). Retried by the queue. */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** Output could not be parsed as JSON. */
export class InvalidOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidOutputError";
  }
}

/**
 * Drop object keys whose value is null. Some models (notably local ones) write "quiz": null or
 * "equation": null for fields we define as optional, which strict schemas reject. A null here
 * means "not present", so treating it as absent is safe. Array items are left as they are.
 */
export function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== null)
        .map(([k, v]) => [k, stripNulls(v)]),
    );
  }
  return value;
}

/** Parse a JSON object from model text, tolerating ```json fences and null for optional fields. */
export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return stripNulls(JSON.parse(trimmed));
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return stripNulls(JSON.parse(trimmed.slice(start, end + 1)));
      } catch {
        /* fall through */
      }
    }
    throw new InvalidOutputError("Model output was not valid JSON");
  }
}
