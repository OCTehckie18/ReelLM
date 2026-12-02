/** Only allow same-site relative redirect targets ("/notebooks"), never "//evil.com" or absolute URLs. */
export function safeNextPath(next: string | null | undefined, fallback = "/notebooks"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
