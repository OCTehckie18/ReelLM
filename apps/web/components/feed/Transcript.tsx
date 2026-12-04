"use client";
import type { Reel } from "@reellm/core";
import { Dialog } from "./Dialog";

/** Full transcript per reel (DESIGN §8.1): hook, scenes, equations as written, takeaway, quiz. */
export function Transcript({ reel, open, onClose }: { reel: Reel; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Transcript: ${reel.title}`}>
      <ol className="grid gap-4">
        <li>
          <p className="text-sm font-semibold text-muted">Hook</p>
          <p>{reel.hook}</p>
        </li>
        {reel.scenes.map((s, i) => (
          <li key={s.id}>
            <p className="text-sm font-semibold text-muted">Scene {i + 1}</p>
            <p className="font-semibold">{s.on_screen}</p>
            <p>{s.narration}</p>
            {s.equation ? (
              <p className="mt-1 text-sm">
                Equation: <code className="font-mono">{s.equation}</code>
              </p>
            ) : null}
          </li>
        ))}
        {reel.quiz ? (
          <li>
            <p className="text-sm font-semibold text-muted">Quiz</p>
            <p>{reel.quiz.question}</p>
            <ul className="mt-1 list-disc pl-5">
              {reel.quiz.options.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </li>
        ) : (
          <li>
            <p className="text-sm font-semibold text-muted">Takeaway</p>
            <p>{reel.takeaway}</p>
          </li>
        )}
      </ol>
    </Dialog>
  );
}
