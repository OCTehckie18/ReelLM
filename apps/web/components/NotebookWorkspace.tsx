"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client-api";
import { TERMINAL_STATUSES, type SourceDto } from "@/lib/sources";
import { ChatPanel } from "./chat/ChatPanel";
import { Feed } from "./feed/Feed";
import { ProgressCard } from "./ProgressCard";
import { SourcesPanel } from "./SourcesPanel";

type Tab = "reels" | "chat" | "sources";

const POLL_MS = 2000; // ADR-009: polling instead of SSE for the deadline build

export function NotebookWorkspace({
  notebookId,
  initialSources,
  tab: initialTab,
  ask,
}: {
  notebookId: string;
  initialSources: SourceDto[];
  tab: Tab;
  /** Question prefilled from a reel's "Ask" button (US-42). */
  ask?: string;
}) {
  // Tabs switch on the client so there is no server round trip (and no frozen page) per click;
  // the URL is kept in sync so reloads and shared links still open the right tab.
  const [tab, setTab] = useState<Tab>(initialTab);
  const [sources, setSources] = useState(initialSources);
  const [pollError, setPollError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { sources: next } = await api.listSources(notebookId);
      setSources(next);
      setPollError(false);
    } catch {
      setPollError(true);
    }
  }, [notebookId]);

  const inFlight = sources.some((s) => !TERMINAL_STATUSES.includes(s.status));
  // Reels exist once a source reaches generating; the rest still show their progress.
  const hasReels = sources.some((s) => s.status === "generating" || s.status === "ready");
  const pending = sources.filter((s) => s.status !== "ready");

  useEffect(() => {
    if (!inFlight) return;
    timer.current = setTimeout(() => void refresh(), POLL_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [inFlight, sources, refresh]);

  const tabs: { id: Tab; label: string }[] = [
    { id: "reels", label: "Reels" },
    { id: "chat", label: "Chat" },
    { id: "sources", label: `Sources (${sources.length})` },
  ];

  return (
    <div className="mt-6">
      <nav aria-label="Notebook sections" className="flex gap-1 border-b border-border">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`?tab=${t.id}`}
            replace
            scroll={false}
            onClick={(e) => {
              // Let new-tab / modified clicks behave normally.
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setTab(t.id);
              window.history.replaceState(null, "", `?tab=${t.id}`);
            }}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 font-semibold ${
              tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {pollError ? (
        <p role="status" className="mt-4 text-sm text-muted">
          Can&apos;t reach the server right now. Retrying…
        </p>
      ) : null}

      <div className="mt-6">
        {tab === "reels" ? (
          sources.length === 0 ? (
            <EmptyState notebookId={notebookId} />
          ) : (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
              {hasReels ? (
                <Feed notebookId={notebookId} generating={sources.some((s) => s.status === "generating" || s.status === "planning")} />
              ) : null}
              {pending.length > 0 ? (
                <div className={`grid gap-4 ${hasReels ? "" : "lg:col-span-2 lg:grid-cols-2"}`}>
                  {pending.map((s) => (
                    <ProgressCard key={s.id} source={s} />
                  ))}
                </div>
              ) : null}
            </div>
          )
        ) : null}
        {tab === "chat" ? (
          <ChatPanel
            notebookId={notebookId}
            hasContent={sources.some((s) => s.status === "planning" || s.status === "generating" || s.status === "ready")}
            initialQuestion={ask}
          />
        ) : null}
        {tab === "sources" ? (
          <SourcesPanel notebookId={notebookId} sources={sources} onChange={refresh} />
        ) : null}
      </div>
    </div>
  );
}

function EmptyState({ notebookId }: { notebookId: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface p-8 text-center">
      <h2 className="font-display text-xl font-bold">No reels yet</h2>
      <p className="mt-2 text-muted">Add a PDF or paste your notes to get started.</p>
      <Link
        href={`/notebooks/${notebookId}?tab=sources`}
        className="mt-6 inline-flex min-h-11 items-center rounded-full bg-accent px-5 font-semibold text-bg"
      >
        Add a source
      </Link>
    </div>
  );
}
