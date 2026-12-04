"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { Quiz } from "@reellm/core";
import { Icon } from "./icons";

interface Result {
  chosen: number;
  correct: boolean;
  answerIndex: number;
  explanation: string;
}

/**
 * Multiple-choice quiz (US-30, DESIGN §3.3). Radio-group semantics; feedback uses icon + word +
 * colour and is announced in a live region. No time limit. Keys 1–4 choose an answer.
 */
export function QuizCard({
  reelId,
  quiz,
  active,
  initial,
  citationButton,
}: {
  reelId: string;
  quiz: Quiz;
  active: boolean;
  initial: { chosenIndex: number; correct: boolean } | null;
  citationButton: React.ReactNode;
}) {
  const labelId = useId();
  const [result, setResult] = useState<Result | null>(
    initial
      ? { chosen: initial.chosenIndex, correct: initial.correct, answerIndex: initial.correct ? initial.chosenIndex : quiz.answer_index, explanation: quiz.explanation }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstOption = useRef<HTMLButtonElement>(null);

  async function choose(i: number) {
    if (busy || i >= quiz.options.length) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/reels/${reelId}/quiz`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chosen_index: i }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { correct: boolean; answerIndex: number; explanation: string };
      setResult({ chosen: i, ...data });
    } catch {
      setError("Couldn't save your answer. Try again.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (/^[1-4]$/.test(e.key)) {
        e.preventDefault();
        void choose(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="w-full rounded-[var(--radius-card)] bg-black/55 p-5 text-left text-white backdrop-blur">
      <p id={labelId} className="font-display text-[1.35rem] leading-tight font-bold">
        {quiz.question}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="mt-4 grid gap-2">
        {quiz.options.map((opt, i) => {
          const isChosen = result?.chosen === i;
          const isAnswer = result && result.answerIndex === i;
          const state = !result ? "idle" : isAnswer ? "right" : isChosen ? "wrong" : "idle";
          return (
            <button
              key={i}
              ref={i === 0 ? firstOption : undefined}
              type="button"
              role="radio"
              aria-checked={isChosen}
              disabled={busy}
              onClick={() => void choose(i)}
              className={`flex min-h-12 items-center gap-3 rounded-2xl border px-4 py-2 text-left font-semibold transition-colors ${
                state === "right"
                  ? "border-success bg-success/15"
                  : state === "wrong"
                    ? "border-danger bg-danger/15"
                    : "border-white/25 bg-white/5 hover:bg-white/10"
              }`}
            >
              <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm">
                {i + 1}
              </span>
              <span className="flex-1">{opt}</span>
              {state === "right" ? (
                <span className="text-success">
                  <Icon name="check" size={20} />
                  <span className="sr-only">Correct answer</span>
                </span>
              ) : null}
              {state === "wrong" ? (
                <span className="text-danger">
                  <Icon name="cross" size={20} />
                  <span className="sr-only">Your answer</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" role="status" className="mt-4 empty:hidden">
        {result ? (
          <div>
            <p className={`flex items-center gap-2 font-display text-lg font-bold ${result.correct ? "text-success" : "text-danger"}`}>
              <Icon name={result.correct ? "check" : "cross"} size={20} />
              {result.correct ? "Correct" : "Not quite"}
            </p>
            <p className="mt-1">{result.explanation}</p>
            <div className="mt-3">{citationButton}</div>
          </div>
        ) : null}
        {error ? <p className="text-danger">{error}</p> : null}
      </div>
      {result ? (
        <button type="button" onClick={() => setResult(null)} className="mt-3 min-h-11 rounded-full px-4 text-sm font-semibold underline">
          Try again
        </button>
      ) : null}
    </div>
  );
}
