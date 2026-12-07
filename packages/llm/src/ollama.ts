import {
  ProviderError,
  type CompletionRequest,
  type CompletionResult,
  type LLMProvider,
  type Stage,
} from "./provider";

export interface OllamaOptions {
  models: Record<Stage, string>;
  /** Default http://127.0.0.1:11434. From a Docker container use http://host.docker.internal:11434. */
  baseUrl?: string;
  /** Local models are slow on small GPUs, so the default is generous. */
  timeoutMs?: number;
  /**
   * Context window to request. Ollama's own default is small and silently truncates the prompt,
   * which would cut off the source chunks, so we ask for room for 4 chunks + schema + answer.
   */
  numCtx?: number;
  fetchImpl?: typeof fetch;
}

/** Reasoning models may leave their thinking in the text; drop it before JSON parsing. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

/**
 * Local LLM via Ollama's native /api/chat. Free, private and offline; quality and speed depend on
 * your model and GPU. Nothing is sent to a third party, and there is no rate limit.
 */
export class OllamaProvider implements LLMProvider {
  readonly name = "ollama";
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly numCtx: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: OllamaOptions) {
    this.baseUrl = (opts.baseUrl ?? "http://127.0.0.1:11434").replace(/\/+$/, "");
    this.timeoutMs = opts.timeoutMs ?? 180_000;
    this.numCtx = opts.numCtx ?? 8192;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const model = this.opts.models[req.stage];
    const started = Date.now();
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          // Skip the "thinking" phase on reasoning models: it is slow and we only need the JSON.
          think: false,
          // Keep the model in memory between requests: loading it took over a minute on a 6 GB GPU.
          keep_alive: "30m",
          ...(req.json ? { format: "json" } : {}),
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.user },
          ],
          options: {
            temperature: Math.min(req.temperature, 0.4), // PRD §9.2
            num_ctx: this.numCtx,
            num_predict: req.maxTokens,
          },
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "error";
      throw new ProviderError(
        name === "TimeoutError"
          ? "ollama timed out (model too slow for this prompt)"
          : "ollama is not reachable (is it running? is the model pulled?)",
      );
    }

    // Do not include the body: it can echo prompt content.
    if (res.status === 404) throw new ProviderError(`ollama model not found: run "ollama pull ${model}"`, 404);
    if (!res.ok) throw new ProviderError(`ollama ${res.status}`, res.status);

    const data = (await res.json()) as {
      model?: string;
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const content = data.message?.content;
    if (typeof content !== "string") throw new ProviderError("ollama returned no content");
    return {
      text: stripThinking(content),
      model: data.model ?? model,
      promptTokens: data.prompt_eval_count ?? 0,
      completionTokens: data.eval_count ?? 0,
      latencyMs: Date.now() - started,
    };
  }
}
