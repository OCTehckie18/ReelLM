"use client";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { LIMITS } from "@reellm/config/limits"; // limits only: the env schemas stay out of the browser bundle
import { titleFromFileName } from "@reellm/core";
import { api, checkPdfFile, ClientApiError, uploadPdf } from "@/lib/client-api";
import { Spinner } from "./Skeleton";
import { Button } from "./ui";

/** Create a notebook; optionally pick a PDF first and the name is pre-filled from it (DESIGN §3.1). */
export function NewNotebookForm() {
  const router = useRouter();
  const titleId = useId();
  const fileId = useId();
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onFile(f: File | null) {
    setError(null);
    if (!f) return setFile(null);
    const problem = checkPdfFile(f);
    if (problem) {
      setFile(null);
      return setError(problem);
    }
    setFile(f);
    if (!title.trim()) setTitle(titleFromFileName(f.name));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setBusy("Creating notebook…");
      const { notebook } = await api.createNotebook(title.trim());
      if (file) {
        await uploadPdf(notebook.id, file, (s) =>
          setBusy(s === "hashing" ? "Checking file…" : s === "uploading" ? "Uploading…" : "Starting…"),
        );
      }
      router.push(`/notebooks/${notebook.id}${file ? "?tab=reels" : "?tab=sources"}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ClientApiError ? err.message : "Something went wrong. Please try again.");
      setBusy(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={fileId} className="mb-1 block text-sm font-semibold">
            PDF <span className="font-normal text-muted">(optional, up to 25 MB)</span>
          </label>
          <input
            id={fileId}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => onFile(e.target.files?.[0] ?? null)}
            className="block min-h-11 w-full rounded-xl border border-border bg-surface-2 text-sm file:mr-3 file:min-h-11 file:rounded-l-xl file:border-0 file:bg-border file:px-4 file:font-semibold file:text-text"
          />
        </div>
        <div>
          <label htmlFor={titleId} className="mb-1 block text-sm font-semibold">
            Name your notebook
          </label>
          <input
            id={titleId}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={LIMITS.maxNotebookTitle}
            required
            placeholder="e.g. Quantum Mechanics"
            className="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-4 placeholder:text-muted"
          />
        </div>
      </div>
      <Button type="submit" disabled={!!busy || !title.trim()} aria-busy={!!busy}>
        {busy ? (
          <span className="inline-flex items-center gap-2">
            <Spinner /> {busy}
          </span>
        ) : (
          "Create notebook"
        )}
      </Button>
      <p role="status" aria-live="polite" className="text-sm text-danger sm:col-span-2 empty:hidden">
        {error}
      </p>
    </form>
  );
}
