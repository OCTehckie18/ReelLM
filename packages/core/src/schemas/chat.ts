import { z } from "zod";

/** Retrieval settings for grounded chat (FR-5.1, FR-5.3). */
export const CHAT_TOP_K = 6;
/**
 * Cosine similarity of the best chunk below which we answer "not in your sources" without
 * calling the LLM. Measured with MiniLM on a real notebook: on-topic questions, even broad
 * ones ("What are the key definitions?"), scored 0.09-0.26, and unrelated ones scored 0.06 or
 * less. So this is only a cheap filter for clearly unrelated questions; the model's
 * NOT_IN_SOURCES answer and the citation check do the real grounding.
 */
export const CHAT_MIN_SIMILARITY = 0.07;
export const CHAT_MAX_QUESTION = 500;
export const CHAT_MAX_HISTORY = 6;
export const NOT_IN_SOURCES = "NOT_IN_SOURCES";
export const NOT_FOUND_MESSAGE = "I couldn't find this in your sources.";

export const ChatTurn = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(1200),
});
export type ChatTurn = z.infer<typeof ChatTurn>;

/** POST /api/notebooks/:id/chat body. History is the visible conversation, kept by the browser. */
export const ChatBody = z.object({
  question: z.string().trim().min(1).max(CHAT_MAX_QUESTION),
  history: z.array(ChatTurn).max(CHAT_MAX_HISTORY).default([]),
});
export type ChatBody = z.infer<typeof ChatBody>;

export const ChatJobPayload = z.object({
  userId: z.string().uuid(),
  notebookId: z.string().uuid(),
  question: z.string().min(1).max(CHAT_MAX_QUESTION),
  history: z.array(ChatTurn).max(CHAT_MAX_HISTORY),
  traceId: z.string().min(8).max(64),
});
export type ChatJobPayload = z.infer<typeof ChatJobPayload>;

/** LLM output contract for the chat stage. */
export const ChatModelOutput = z.object({
  answer: z.string().min(1).max(1500),
  citations: z.array(z.string()).max(CHAT_TOP_K).default([]),
});
export type ChatModelOutput = z.infer<typeof ChatModelOutput>;

export interface ChatCitation {
  chunkId: string;
  sourceId: string;
  sourceName: string;
  page: number;
}

/** What the chat route returns to the browser. */
export interface ChatResult {
  found: boolean;
  answer: string;
  citations: ChatCitation[];
}

export const AccountJobPayload = z.object({
  userId: z.string().uuid(),
  traceId: z.string().min(8).max(64),
});
export type AccountJobPayload = z.infer<typeof AccountJobPayload>;

/** DELETE /api/account body: the user types DELETE to confirm (DESIGN: destructive actions confirm). */
export const DeleteAccountBody = z.object({ confirm: z.literal("DELETE") });
