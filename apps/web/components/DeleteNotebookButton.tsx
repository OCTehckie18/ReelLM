"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client-api";
import { Button } from "./ui";

export function DeleteNotebookButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function onClick() {
    if (!window.confirm(`Delete "${title}" and all its sources and reels? This can't be undone.`)) return;
    setBusy(true);
    try {
      await api.deleteNotebook(id);
      router.refresh();
    } catch {
      setBusy(false);
      window.alert("Couldn't delete the notebook. Please try again.");
    }
  }
  return (
    <Button variant="danger" onClick={onClick} disabled={busy} aria-label={`Delete notebook ${title}`}>
      {busy ? "Deleting…" : "Delete"}
    </Button>
  );
}
