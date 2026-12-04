"use client";
import { useEffect, useState } from "react";
import { Dialog } from "./Dialog";

export interface PageTarget {
  sourceId: string;
  sourceName: string;
  page: number;
  chunkId: string;
}

interface PageData {
  sourceName: string;
  pageCount: number | null;
  page: number;
  text: string;
  highlight: string | null;
}

/** Find the cited passage in the page text (both whitespace-normalised). */
export function highlightRange(pageText: string, chunkText: string | null): [number, number] | null {
  if (!chunkText) return null;
  const words = chunkText.split(" ").filter(Boolean);
  for (const n of [10, 6, 3]) {
    const probe = words.slice(0, n).join(" ");
    if (!probe) continue;
    const at = pageText.indexOf(probe);
    if (at >= 0) return [at, Math.min(pageText.length, at + chunkText.length)];
  }
  return null;
}

/** Source page with the cited passage highlighted (US-23, DESIGN §5.5 PageViewer). */
export function PageViewer({ target, onClose }: { target: PageTarget | null; onClose: () => void }) {
  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!target) return;
    setData(null);
    setError(false);
    const ctrl = new AbortController();
    fetch(`/api/sources/${target.sourceId}/pages/${target.page}?chunk=${encodeURIComponent(target.chunkId)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<PageData>) : Promise.reject(new Error(String(r.status)))))
      .then(setData)
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === "AbortError")) setError(true);
      });
    return () => ctrl.abort();
  }, [target]);

  const text = data ? data.text.replace(/\s+/g, " ").trim() : "";
  const range = data ? highlightRange(text, data.highlight?.replace(/\s+/g, " ").trim() ?? null) : null;

  return (
    <Dialog open={!!target} onClose={onClose} title={target ? `${target.sourceName} · p. ${target.page}` : ""}>
      {error ? <p role="alert">Couldn&apos;t load this page. Try again.</p> : null}
      {!data && !error ? <p className="text-muted">Loading page…</p> : null}
      {data ? (
        <>
          <p className="mb-4 text-sm text-muted">
            Page {data.page}
            {data.pageCount ? ` of ${data.pageCount}` : ""}. The highlighted passage is what this reel cites.
          </p>
          <p className="leading-relaxed whitespace-pre-wrap">
            {range ? (
              <>
                {text.slice(0, range[0])}
                <mark className="rounded bg-accent/25 px-0.5 text-text">{text.slice(range[0], range[1])}</mark>
                {text.slice(range[1])}
              </>
            ) : (
              text
            )}
          </p>
        </>
      ) : null}
    </Dialog>
  );
}
