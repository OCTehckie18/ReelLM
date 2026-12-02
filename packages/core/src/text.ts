/** Collapse runs of whitespace and trim. Used for hashing and chunking. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Rough token estimate (≈ 4 characters per token for English).
 * Used for chunk windows and prompt budgets; exact counts come from the provider.
 */
export function estimateTokens(text: string): number {
  if (text.length === 0) return 0;
  return Math.ceil(text.length / 4);
}
