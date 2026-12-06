"use client";
import { LIMITS } from "@reellm/config/limits"; // limits only: the env schemas stay out of the browser bundle
import { supabaseBrowser } from "./supabase/browser";
import type { SourceDto } from "./sources";

export class ClientApiError extends Error {}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers },
    credentials: "same-origin",
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ClientApiError(data.error ?? "Something went wrong. Please try again.");
  return data as T;
}

export const api = {
  createNotebook: (title: string) =>
    call<{ notebook: { id: string; title: string } }>("/api/notebooks", { method: "POST", body: JSON.stringify({ title }) }),
  deleteNotebook: (id: string) => call<void>(`/api/notebooks/${id}`, { method: "DELETE" }),
  listSources: (notebookId: string) => call<{ sources: SourceDto[] }>(`/api/notebooks/${notebookId}/sources`),
  addText: (notebookId: string, name: string, text: string) =>
    call<{ source: SourceDto; duplicate?: boolean }>(`/api/notebooks/${notebookId}/sources`, {
      method: "POST",
      body: JSON.stringify({ kind: "text", name, text }),
    }),
  deleteSource: (id: string) => call<void>(`/api/sources/${id}`, { method: "DELETE" }),
};

async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Client-side checks give fast feedback; the server and worker re-check everything. */
export function checkPdfFile(file: File): string | null {
  const looksPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!looksPdf) return "Choose a PDF file.";
  if (file.size > LIMITS.maxPdfBytes) return "This PDF is over 25 MB. Try splitting it.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

/** Register → upload directly to private storage with a signed token → commit. */
export async function uploadPdf(
  notebookId: string,
  file: File,
  onStage?: (stage: "hashing" | "uploading" | "queuing") => void,
): Promise<{ source: SourceDto; duplicate: boolean }> {
  const problem = checkPdfFile(file);
  if (problem) throw new ClientApiError(problem);
  onStage?.("hashing");
  const sha256 = await sha256Hex(file);
  const reg = await call<{ source: SourceDto; duplicate?: boolean; upload?: { path: string; token: string } }>(
    `/api/notebooks/${notebookId}/sources`,
    { method: "POST", body: JSON.stringify({ kind: "pdf", name: file.name, size: file.size, sha256 }) },
  );
  if (reg.duplicate || !reg.upload) return { source: reg.source, duplicate: true };

  onStage?.("uploading");
  const { error } = await supabaseBrowser()
    .storage.from("sources")
    .uploadToSignedUrl(reg.upload.path, reg.upload.token, file, { contentType: "application/pdf", upsert: true });
  if (error) throw new ClientApiError("Upload failed. Check your connection and try again.");

  onStage?.("queuing");
  await call(`/api/sources/${reg.source.id}/commit`, { method: "POST" });
  return { source: { ...reg.source, status: "queued" }, duplicate: false };
}
