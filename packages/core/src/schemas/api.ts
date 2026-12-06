import { z } from "zod";
import { LIMITS } from "@reellm/config/limits";

export const SOURCE_STATUSES = [
  "uploading",
  "queued",
  "reading",
  "planning",
  "generating",
  "ready",
  "failed",
] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

export const SOURCE_KINDS = ["pdf", "text", "link"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const NotebookTitle = z
  .string()
  .trim()
  .min(1, "Give your notebook a name.")
  .max(LIMITS.maxNotebookTitle, `Keep the name under ${LIMITS.maxNotebookTitle} characters.`);

export const CreateNotebookBody = z.object({ title: NotebookTitle }).strict();
export type CreateNotebookBody = z.infer<typeof CreateNotebookBody>;

const Sha256Hex = z.string().regex(/^[a-f0-9]{64}$/, "Invalid file hash.");

export const CreatePdfSourceBody = z
  .object({
    kind: z.literal("pdf"),
    name: z.string().trim().min(1).max(255),
    size: z
      .number()
      .int()
      .positive()
      .max(LIMITS.maxPdfBytes, "This PDF is over 25 MB. Try splitting it."),
    sha256: Sha256Hex,
  })
  .strict();

export const CreateTextSourceBody = z
  .object({
    kind: z.literal("text"),
    name: z.string().trim().min(1).max(255),
    text: z
      .string()
      .trim()
      .min(1, "Paste some notes first.")
      .max(LIMITS.maxTextChars, `Notes can be up to ${LIMITS.maxTextChars.toLocaleString("en")} characters.`),
  })
  .strict();

export const CreateSourceBody = z.discriminatedUnion("kind", [
  CreatePdfSourceBody,
  CreateTextSourceBody,
]);
export type CreateSourceBody = z.infer<typeof CreateSourceBody>;

/** Job payload contract (ARCHITECTURE §5.3). Jobs carry IDs only, never secrets or content. */
export const IngestJobPayload = z
  .object({
    userId: z.string().uuid(),
    notebookId: z.string().uuid(),
    sourceId: z.string().uuid(),
    traceId: z.string().min(8).max(64),
  })
  .strict();
export type IngestJobPayload = z.infer<typeof IngestJobPayload>;

export const OutlineJobPayload = IngestJobPayload;
export type OutlineJobPayload = IngestJobPayload;

export const UuidParam = z.string().uuid();
