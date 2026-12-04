import type { SupabaseClient } from "@supabase/supabase-js";
import type { CompletionRequest, CompletionResult, LLMProvider } from "@reellm/llm";

/** Call the provider and record tokens + latency in llm_usage (FR-6.1). Never logs prompt or output text. */
export async function callLLM(
  llm: LLMProvider,
  db: SupabaseClient,
  req: CompletionRequest,
  meta: { userId: string; jobId: string },
): Promise<CompletionResult> {
  const result = await llm.complete(req);
  const { error } = await db.from("llm_usage").insert({
    user_id: meta.userId,
    job_id: meta.jobId,
    stage: req.stage,
    model: result.model,
    prompt_tokens: result.promptTokens,
    completion_tokens: result.completionTokens,
    latency_ms: result.latencyMs,
  });
  if (error) {
    // Usage logging must not fail the job.
  }
  return result;
}
