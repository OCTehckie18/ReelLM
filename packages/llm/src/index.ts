export * from "./provider";
export * from "./groq";
export * from "./mock";

import { GroqProvider } from "./groq";
import { MockProvider } from "./mock";
import type { LLMProvider, Stage } from "./provider";

export interface LLMConfig {
  provider: "groq" | "mock";
  groqApiKey?: string;
  models?: Partial<Record<Stage, string>>;
}

/** Build the configured provider. Switching provider is a config change (NFR-8). */
export function createProvider(cfg: LLMConfig): LLMProvider {
  if (cfg.provider === "mock") return new MockProvider();
  if (!cfg.groqApiKey) throw new Error("GROQ_API_KEY is required when LLM_PROVIDER=groq");
  const m = cfg.models ?? {};
  const missing = (["outline", "script", "verify", "chat"] as Stage[]).filter((s) => !m[s]);
  if (missing.length > 0) throw new Error(`Set LLM_MODEL_* for stages: ${missing.join(", ")}`);
  return new GroqProvider({ apiKey: cfg.groqApiKey, models: m as Record<Stage, string> });
}
