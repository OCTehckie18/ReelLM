"use client";
import { useId, useRef, useState } from "react";
import { LIMITS } from "@reellm/config/limits"; // limits only: the env schemas stay out of the browser bundle
import { api, ClientApiError, uploadPdf } from "@/lib/client-api";
import { STATUS_LABEL, type SourceDto } from "@/lib/sources";
import { Button } from "./ui";

export function SourcesPanel({
  notebookId,
  sources,
  onChange,
}: {
  notebookId: string;
  sources: SourceDto[];
  onChange: () => Promise<void>;
}) {
  const fileId = useId();
  const notesId = useId();
  const notesNameId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [notesName, setNotesName] = useState("");

  const full = sources.length >= LIMITS.sourcesPerNotebook;

  async function onUpload(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    try {
      const { duplicate } = await uploadPdf(notebookId, file, (s) =>
        setBusy(s === "hashing" ? "Checking file…" : s === "uploading" ? `Uploading ${file.name}…` : "Starting…"),
      );
      setMessage({ kind: "info", text: duplicate ? `${file.name} is already in this notebook.` : `${file.name} added.` });
      await onChange();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof ClientApiError ? err.message : "Upload failed. Please try again." });
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function onAddNotes(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setBusy("Adding notes…");
    try {
      const name = notesName.trim() || `Notes ${new Date().toLocaleDateString("en-GB")}`;
      const { duplicate } = await api.addText(notebookId, name, notes);
      setMessage({ kind: "info", text: duplicate ? "These notes are already in this notebook." : "Notes added." });
      setNotes("");
      setNotesName("");
      await onChange();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof ClientApiError ? err.message : "Couldn't add notes. Please try again." });
    } finally {
      setBusy(null);
    }
  }

  async function onDelete(s: SourceDto) {
    if (!window.confirm(`Remove "${s.name}"? Reels made from it will be removed too.`)) return;
    try {
      await api.deleteSource(s.id);
      setMessage({ kind: "info", text: `${s.name} removed.` });
      await onChange();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof ClientApiError ? err.message : "Couldn't remove it. Please try again." });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <section aria-labelledby="add-source" className="grid content-start gap-6">
        <h2 id="add-source" className="sr-only">
          Add a source
        </h2>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
          <h3 className="font-display text-lg font-bold">Upload a PDF</h3>
          <p className="mt-1 text-sm text-muted">
            Text PDFs up to 25 MB and {LIMITS.maxPdfPages} pages. Scanned PDFs aren&apos;t supported yet.
          </p>
          <label htmlFor={fileId} className="sr-only">
            Choose a PDF
          </label>
          <input
            ref={fileInput}
            id={fileId}
            type="file"
            accept="application/pdf,.pdf"
            disabled={!!busy || full}
            onChange={(e) => void onUpload(e.target.files?.[0])}
            className="mt-4 block min-h-11 w-full rounded-xl border border-border bg-surface-2 text-sm file:mr-3 file:min-h-11 file:rounded-l-xl file:border-0 file:bg-accent file:px-4 file:font-semibold file:text-bg disabled:opacity-60"
          />
        </div>

        <form onSubmit={onAddNotes} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
          <h3 className="font-display text-lg font-bold">Paste notes</h3>
          <label htmlFor={notesNameId} className="mt-4 mb-1 block text-sm font-semibold">
            Name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id={notesNameId}
            value={notesName}
            onChange={(e) => setNotesName(e.target.value)}
            maxLength={LIMITS.maxSourceName}
            className="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-4"
          />
          <label htmlFor={notesId} className="mt-4 mb-1 block text-sm font-semibold">
            Notes
          </label>
          <textarea
            id={notesId}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={LIMITS.maxTextChars}
            rows={8}
            className="w-full rounded-xl border border-border bg-surface-2 p-4"
            aria-describedby={`${notesId}-count`}
          />
          <div className="mt-3 flex items-center justify-between gap-4">
            <span id={`${notesId}-count`} className="text-sm text-muted">
              {notes.length.toLocaleString("en")} / {LIMITS.maxTextChars.toLocaleString("en")} characters
            </span>
            <Button type="submit" disabled={!!busy || full || notes.trim().length === 0}>
              Add notes
            </Button>
          </div>
        </form>

        <p
          role={message?.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={`text-sm empty:hidden ${message?.kind === "error" ? "text-danger" : "text-muted"}`}
        >
          {busy ?? message?.text ?? ""}
        </p>
        {full ? (
          <p className="text-sm text-muted">This notebook has the maximum of {LIMITS.sourcesPerNotebook} sources.</p>
        ) : null}
      </section>

      <section aria-labelledby="source-list">
        <h2 id="source-list" className="font-display text-lg font-bold">
          Sources
        </h2>
        {sources.length === 0 ? (
          <p className="mt-2 text-muted">Nothing here yet.</p>
        ) : (
          <ul className="mt-3 grid gap-3">
            {sources.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
                <div className="min-w-0">
                  <p className="truncate font-semibold" title={s.name}>
                    {s.name}
                  </p>
                  <p className="text-sm text-muted">
                    {s.kind === "pdf" ? "PDF" : "Notes"}
                    {s.page_count ? ` · ${s.page_count} ${s.page_count === 1 ? "page" : "pages"}` : ""} ·{" "}
                    <span className={s.status === "failed" ? "text-danger" : s.status === "ready" ? "text-success" : ""}>
                      {STATUS_LABEL[s.status]}
                    </span>
                  </p>
                  {s.status === "failed" && s.error ? <p className="mt-1 text-sm">{s.error}</p> : null}
                </div>
                <Button variant="ghost" onClick={() => void onDelete(s)} aria-label={`Remove ${s.name}`}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
