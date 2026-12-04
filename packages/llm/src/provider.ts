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

/** Parse a JSON object from model text, tolerating ```json fences. */
export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
    throw new InvalidOutputError("Model output was not valid JSON");
  }
}
