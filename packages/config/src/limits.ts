/** Usage guardrails from PRD §9.3 and SECURITY §7. Single source of truth. */
export const LIMITS = {
  notebooksPerUser: 10,
  sourcesPerNotebook: 20,
  uploadsPerDay: 10,
  chatMessagesPerHour: 60,
  maxPdfBytes: 25 * 1024 * 1024,
  maxPdfPages: 200,
  maxTextChars: 50_000,
  maxNotebookTitle: 80,
  maxSourceName: 120,
  maxReelsPerSource: 60,
  /** Seconds a PDF parse may run before it is killed (SECURITY §7.2). */
  parseTimeoutMs: 60_000,
  /** Memory cap for the parser thread, in MB (SECURITY §7.2). */
  parseMemoryMb: 512,
  /** Minimum extracted characters for a PDF to count as text-bearing. */
  minExtractedChars: 200,
} as const;

export const QUEUES = {
  ingest: "ingest",
  reel: "reel",
  /** Grounded chat: the worker embeds the question, retrieves and answers; the web route waits. */
  chat: "chat",
  /** Account deletion: needs the service-role key, which only the worker has. */
  account: "account",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export const STORAGE_BUCKET = "sources";
