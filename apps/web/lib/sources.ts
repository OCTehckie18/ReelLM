import type { SourceKind, SourceStatus } from "@reellm/core";

/** Columns returned to the browser. Never storage_path or sha256. */
export const SOURCE_COLUMNS = "id, notebook_id, kind, name, status, error, page_count, size_bytes, created_at, updated_at";

export interface SourceDto {
  id: string;
  notebook_id: string;
  kind: SourceKind;
  name: string;
  status: SourceStatus;
  error: string | null;
  page_count: number | null;
  size_bytes: number | null;
  created_at: string;
  updated_at: string;
}

export const TERMINAL_STATUSES: SourceStatus[] = ["ready", "failed"];

/** Plain-language stage labels (DESIGN §3.1 step 4). */
export const STATUS_LABEL: Record<SourceStatus, string> = {
  uploading: "Uploading",
  queued: "Queued",
  reading: "Reading",
  planning: "Finding topics",
  generating: "Writing reels",
  ready: "Ready",
  failed: "Failed",
};
