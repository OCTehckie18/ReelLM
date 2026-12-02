import type { SourceStatus } from "@reellm/core";
import type { SourceDto } from "@/lib/sources";

const STAGES: { label: string; statuses: SourceStatus[] }[] = [
  { label: "Reading", statuses: ["uploading", "queued", "reading"] },
  { label: "Finding topics", statuses: ["planning"] },
  { label: "Writing first reels", statuses: ["generating"] },
];

const ORDER: SourceStatus[] = ["uploading", "queued", "reading", "planning", "generating", "ready"];

type StageState = "done" | "current" | "todo" | "failed";

function stageState(index: number, status: SourceStatus, failedAt: number): StageState {
  if (status === "failed") return index < failedAt ? "done" : index === failedAt ? "failed" : "todo";
  if (status === "ready") return "done";
  const current = STAGES.findIndex((s) => s.statuses.includes(status));
  return index < current ? "done" : index === current ? "current" : "todo";
}

const ICON: Record<StageState, { path: string; label: string; className: string }> = {
  done: { path: "M5 12l5 5L20 7", label: "Done", className: "text-success" },
  current: { path: "M12 6v6l4 2", label: "In progress", className: "text-accent" },
  todo: { path: "M12 12h.01", label: "Not started", className: "text-muted" },
  failed: { path: "M6 6l12 12M18 6L6 18", label: "Failed", className: "text-danger" },
};

/** Stage list with icon + text for each state (DESIGN §5.5 ProgressCard; colour never the only signal). */
export function ProgressCard({ source }: { source: SourceDto }) {
  // We don't persist which stage failed; ingestion failures happen while reading.
  const failedAt = 0;
  return (
    <article aria-labelledby={`src-${source.id}`} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
      <h2 id={`src-${source.id}`} className="truncate font-display text-lg font-bold" title={source.name}>
        {source.name}
      </h2>
      <ol className="mt-4 grid gap-2" aria-live="polite">
        {STAGES.map((stage, i) => {
          const state = stageState(i, source.status, failedAt);
          const icon = ICON[state];
          return (
            <li key={stage.label} className="flex items-center gap-3">
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                className={`${icon.className} ${state === "current" ? "motion-safe:animate-pulse" : ""}`}
              >
                <circle cx="12" cy="12" r="10" opacity={state === "todo" ? 0.5 : 1} />
                <path d={icon.path} />
              </svg>
              <span className={state === "todo" ? "text-muted" : ""}>
                {stage.label}
                <span className="sr-only"> — {icon.label}</span>
              </span>
            </li>
          );
        })}
      </ol>
      {source.status === "failed" && source.error ? (
        <p role="alert" className="mt-4 rounded-xl bg-surface-2 p-3 text-sm">
          {source.error}
        </p>
      ) : null}
      {ORDER.indexOf(source.status) >= ORDER.indexOf("planning") && source.status !== "ready" ? (
        <p className="mt-4 text-sm text-muted">
          {source.page_count ? `${source.page_count} pages read. ` : ""}Your reels will appear here as soon as the first ones are ready.
        </p>
      ) : null}
    </article>
  );
}
