import {
  ProviderError,
  RateLimitedError,
  type CompletionRequest,
  type CompletionResult,
  type LLMProvider,
  type Stage,
} from "./provider";

export interface GroqOptions {
  apiKey: string;
  models: Record<Stage, string>;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Parse retry-after (seconds or HTTP date) into ms; default 10 s. */
export function retryAfterMs(header: string | null, now = Date.now()): number {
  if (!header) return 10_000;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(1000, Math.ceil(secs * 1000));
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(1000, at - now) : 10_000;
}

/** Groq via its OpenAI-compatible chat completions API. Key stays server-side. */
export class GroqProvider implements LLMProvider {
  readonly name = "groq";
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: GroqOptions) {
    this.baseUrl = opts.baseUrl ?? "https://api.groq.com/openai/v1";
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const model = this.opts.models[req.stage];
    const started = Date.now();
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.opts.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
          temperature: Math.min(req.temperature, 0.4), // PRD §9.2
          max_tokens: req.maxTokens,
          ...(req.json ? { response_format: { type: "json_object" } } : {}),
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new ProviderError(`groq request failed: ${err instanceof Error ? err.name : "error"}`);
    }

    if (res.status === 429) throw new RateLimitedError(retryAfterMs(res.headers.get("retry-after")));
    if (!res.ok) {
      // Do not include the body: it can echo prompt content.
      throw new ProviderError(`groq ${res.status}`, res.status);
    }
    const data = (await res.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content;
    if (typeof text !== "string") throw new ProviderError("groq returned no content");
    return {
      text,
      model: data.model ?? model,
      promptTokens: data.usage?.prompt_tokens ?? 0,
      completionTokens: data.usage?.completion_tokens ?? 0,
      latencyMs: Date.now() - started,
    };
  }
}
