import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CHAT_MIN_SIMILARITY,
  CHAT_TOP_K,
  ChatJobPayload,
  ChatModelOutput,
  chatPrompt,
  contentFilter,
  NOT_FOUND_MESSAGE,
  NOT_IN_SOURCES,
  type ChatCitation,
  type ChatResult,
} from "@reellm/core";
import { parseJsonObject, type LLMProvider } from "@reellm/llm";
import { callLLM } from "../llm-call";

export interface ChatDeps {
  db: SupabaseClient;
  llm: LLMProvider;
  embed: (text: string) => Promise<number[]>;
  jobId: string;
}

interface MatchRow {
  id: string;
  source_id: string;
  page_start: number;
  page_end: number;
  text: string;
  similarity: number;
}

const notFound = (): ChatResult => ({ found: false, answer: NOT_FOUND_MESSAGE, citations: [] });

/**
 * Grounded answer (FR-5.1–5.3): embed the question, take the top-6 chunks of this notebook,
 * answer only from them. Says "not in your sources" when retrieval is weak, the model says so,
 * or the model cites nothing it was given. The question and answer are never logged.
 */
export async function processChat(raw: unknown, deps: ChatDeps): Promise<ChatResult> {
  const p = ChatJobPayload.parse(raw);
  const embedding = await deps.embed(p.question);

  const { data, error } = await deps.db.rpc("match_chunks", {
    p_user: p.userId,
    p_notebook: p.notebookId,
    p_embedding: JSON.stringify(embedding),
    p_k: CHAT_TOP_K,
  });
  if (error) throw new Error(`match_chunks: ${error.message}`);
  const matches = ((data ?? []) as MatchRow[]).filter((m) => typeof m.similarity === "number");
  if (matches.length === 0 || matches[0]!.similarity < CHAT_MIN_SIMILARITY) return notFound();

  const prompt = chatPrompt({
    question: p.question,
    history: p.history,
    chunks: matches.map((m) => ({ id: m.id, pageStart: m.page_start, pageEnd: m.page_end, text: m.text })),
  });
  const res = await callLLM(
    deps.llm,
    deps.db,
    { ...prompt, json: true, maxTokens: 500, temperature: 0.2, stage: "chat" },
    { userId: p.userId, jobId: deps.jobId },
  );

  let out: ChatModelOutput;
  try {
    out = ChatModelOutput.parse(parseJsonObject(res.text));
  } catch {
    // A plain-text NOT_IN_SOURCES (or anything unparseable) is treated as "not found", never shown raw.
    return notFound();
  }
  if (out.answer.trim().toUpperCase().startsWith(NOT_IN_SOURCES)) return notFound();

  // Only citations we actually retrieved count; an answer with none is not grounded (FR-5.2).
  const byId = new Map(matches.map((m) => [m.id, m]));
  const cited = [...new Set(out.citations)].filter((id) => byId.has(id));
  if (cited.length === 0) return notFound();
  if (contentFilter([out.answer])) return notFound();

  const sourceIds = [...new Set(cited.map((id) => byId.get(id)!.source_id))];
  const { data: sources, error: sErr } = await deps.db.from("sources").select("id, name").in("id", sourceIds);
  if (sErr) throw new Error(`sources: ${sErr.message}`);
  const names = new Map(((sources ?? []) as { id: string; name: string }[]).map((s) => [s.id, s.name]));

  const citations: ChatCitation[] = cited
    .map((id) => {
      const m = byId.get(id)!;
      const sourceName = names.get(m.source_id);
      return sourceName ? { chunkId: id, sourceId: m.source_id, sourceName, page: m.page_start } : null;
    })
    .filter((c): c is ChatCitation => c !== null);
  if (citations.length === 0) return notFound();

  return { found: true, answer: out.answer.trim(), citations };
}
