export * from "./provider";
export * from "./groq";
export * from "./mock";
export * from "./ollama";

import { GroqProvider } from "./groq";
import { MockProvider } from "./mock";
import { OllamaProvider } from "./ollama";
import type { LLMProvider, Stage } from "./provider";

export interface LLMConfig {
  provider: "groq" | "ollama" | "mock";
  groqApiKey?: string;
  ollamaBaseUrl?: string;
  models?: Partial<Record<Stage, string>>;
}

/** Build the configured provider. Switching provider is a config change (NFR-8). */
export function createProvider(cfg: LLMConfig): LLMProvider {
  if (cfg.provider === "mock") return new MockProvider();
  if (cfg.provider === "groq" && !cfg.groqApiKey) throw new Error("GROQ_API_KEY is required when LLM_PROVIDER=groq");
  const m = cfg.models ?? {};
  const missing = (["outline", "script", "verify", "chat"] as Stage[]).filter((s) => !m[s]);
  if (missing.length > 0) throw new Error(`Set LLM_MODEL_* for stages: ${missing.join(", ")}`);
  const models = m as Record<Stage, string>;
  if (cfg.provider === "ollama") return new OllamaProvider({ models, baseUrl: cfg.ollamaBaseUrl });
  return new GroqProvider({ apiKey: cfg.groqApiKey!, models });
}
