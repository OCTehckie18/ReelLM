"use client";
import { CHAT_MAX_HISTORY, CHAT_MAX_QUESTION, type ChatCitation, type ChatResult } from "@reellm/core";
import { useEffect, useId, useRef, useState } from "react";
import { Spinner } from "../Skeleton";
import { Icon } from "../feed/icons";
import { PageViewer, type PageTarget } from "../feed/PageViewer";

interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  found?: boolean;
  citations?: ChatCitation[];
}

const SUGGESTIONS = ["Summarise the main ideas", "What are the key definitions?", "Explain the hardest part simply"];

/**
 * Grounded chat (US-40, US-41; DESIGN §5.5 Chat). Answers only from this notebook's sources,
 * each with page citations. The conversation lives in this tab only; nothing is saved.
 */
export function ChatPanel({ notebookId, hasContent, initialQuestion }: { notebookId: string; hasContent: boolean; initialQuestion?: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState(initialQuestion ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<PageTarget | null>(null);
  const nextId = useRef(1);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const hintId = useId();

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy]);

  useEffect(() => {
    if (initialQuestion) input.current?.focus();
  }, [initialQuestion]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setError(null);
    const history = messages.slice(-CHAT_MAX_HISTORY).map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));
    setMessages((m) => [...m, { id: nextId.current++, role: "user", content: q }]);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<ChatResult> & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Couldn't answer that right now. Try again.");
      setMessages((m) => [
        ...m,
        { id: nextId.current++, role: "assistant", content: data.answer ?? "", found: data.found, citations: data.citations ?? [] },
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't answer that right now. Try again.");
      // Put the question back so it isn't lost.
      setMessages((m) => m.slice(0, -1));
      setDraft(q);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  if (!hasContent) {
    return (
      <div className="rounded-[var(--radius-card)] border border-border bg-surface p-8 text-center">
        <h2 className="font-display text-xl font-bold">Nothing to chat about yet</h2>
        <p className="mt-2 text-muted">Chat answers from your sources. Add one and wait until it has been read.</p>
      </div>
    );
  }

  return (
    <section aria-labelledby="chat-title" className="mx-auto flex max-w-3xl flex-col rounded-[var(--radius-card)] border border-border bg-surface">
      <div className="border-b border-border px-5 py-4">
        <h2 id="chat-title" className="font-display text-lg font-bold">
          Ask your sources
        </h2>
        <p className="text-sm text-muted">Answers come only from this notebook and show the page they used.</p>
      </div>

      <div role="log" aria-live="polite" aria-relevant="additions" className="grid min-h-64 gap-4 px-5 py-5">
        {messages.length === 0 ? (
          <div>
            <p className="text-muted">Try one of these, or ask your own question.</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => void ask(s)}
                    className="min-h-11 rounded-full border border-border px-4 text-sm font-semibold hover:bg-surface-2"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="ml-auto max-w-[85%] rounded-2xl bg-surface-2 px-4 py-3">
              <p className="sr-only">You asked:</p>
              <p className="whitespace-pre-wrap">{m.content}</p>
            </div>
          ) : (
            <div key={m.id} className="max-w-[90%]">
              <p className="sr-only">Answer:</p>
              <p className={`whitespace-pre-wrap leading-relaxed ${m.found ? "" : "text-muted"}`}>{m.content}</p>
              {m.citations && m.citations.length > 0 ? (
                <ul aria-label="Sources for this answer" className="mt-2 flex flex-wrap gap-2">
                  {m.citations.map((c) => (
                    <li key={c.chunkId}>
                      <button
                        type="button"
                        onClick={() => setPage({ sourceId: c.sourceId, sourceName: c.sourceName, page: c.page, chunkId: c.chunkId })}
                        className="inline-flex min-h-11 max-w-[18rem] items-center gap-2 rounded-full border border-border px-3 text-sm font-semibold hover:bg-surface-2"
                      >
                        <Icon name="doc" size={16} />
                        <span className="truncate">
                          {c.sourceName} · p. {c.page}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ),
        )}
        {busy ? (
          <p className="inline-flex items-center gap-2 text-muted" role="status">
            <Spinner /> Looking through your sources…
          </p>
        ) : null}
        <div ref={end} />
      </div>

      <form
        className="border-t border-border px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        {error ? (
          <p role="alert" className="mb-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <label htmlFor="chat-input" className="sr-only">
          Your question
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="chat-input"
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void ask(draft);
              }
            }}
            maxLength={CHAT_MAX_QUESTION}
            rows={2}
            aria-describedby={hintId}
            placeholder="Ask about your notes…"
            className="min-h-12 flex-1 resize-y rounded-2xl border border-border bg-bg px-4 py-3 text-text placeholder:text-muted"
          />
          <button
            type="submit"
            disabled={busy || !draft.trim()}
            className="min-h-12 rounded-full bg-accent px-5 font-semibold text-bg disabled:opacity-50"
          >
            Ask
          </button>
        </div>
        <p id={hintId} className="mt-2 text-xs text-muted">
          Enter to send, Shift+Enter for a new line. AI answers can be wrong — check the cited page.
        </p>
      </form>

      <PageViewer target={page} onClose={() => setPage(null)} />
    </section>
  );
}
