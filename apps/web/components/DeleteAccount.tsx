"use client";
import { useId, useState } from "react";

/** Type DELETE to confirm, then delete everything (I-09). */
export function DeleteAccount() {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hint = useId();
  const ready = confirm === "DELETE";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Couldn't delete your account. Try again.");
      }
      window.location.assign("/?deleted=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete your account. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-3">
      <label htmlFor="confirm-delete" className="font-semibold">
        Type DELETE to confirm
      </label>
      <input
        id="confirm-delete"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={hint}
        className="min-h-12 max-w-xs rounded-2xl border border-border bg-bg px-4 font-mono"
      />
      <p id={hint} className="text-sm text-muted">
        Capital letters. You&apos;ll be signed out when it&apos;s done.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!ready || busy}
        className="min-h-12 max-w-xs rounded-full bg-danger px-5 font-semibold text-bg disabled:opacity-50"
      >
        {busy ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}
