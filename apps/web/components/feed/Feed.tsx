"use client";
import { pickTrack, type MusicTrack } from "@reellm/core";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FeedPage, FeedReel } from "@/lib/feed";
import { MusicEngine } from "@/lib/player/music";
import { CAPTION_SIZES, useSetting, usePrefersReducedMotion, type CaptionSize } from "@/lib/player/settings";
import { Spinner } from "../Skeleton";
import { Icon } from "./icons";
import { PageViewer, type PageTarget } from "./PageViewer";
import { ReelPlayer } from "./ReelPlayer";
import { Transcript } from "./Transcript";

const REFRESH_MS = 5000;
const MAX_REFRESH_PAGES = 5;

async function fetchPage(notebookId: string, cursor: string | null): Promise<FeedPage> {
  const url = `/api/notebooks/${notebookId}/feed${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as FeedPage;
}

/**
 * Vertical reel feed (DESIGN §4.2, §5.5 Feed). Scroll-snap, one reel per screen, only the active
 * reel ±1 mounted. Keyboard: ↓/j next, ↑/k previous, Space play/pause, m mute, c captions,
 * t transcript, 1–4 quiz answers (handled by the quiz card), ? shortcuts.
 */
export function Feed({ notebookId, generating }: { notebookId: string; generating: boolean }) {
  const [reels, setReels] = useState<FeedReel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [narrationOn, setNarrationOn] = useSetting("narrationOn", true);
  const [musicOn, setMusicOn] = useSetting("musicOn", true);
  const [captionsOn, setCaptionsOn] = useSetting("captionsOn", true);
  const [captionSize, setCaptionSize] = useSetting<CaptionSize>("captionSize", "M");
  const reducedMotion = usePrefersReducedMotion();
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [page, setPage] = useState<PageTarget | null>(null);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);

  const scroller = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<string, HTMLElement>());
  const music = useRef<MusicEngine | null>(null);
  const activeId = useRef<string | null>(null);
  const loadingMore = useRef(false);
  const reelsLen = useRef(0);
  reelsLen.current = reels.length;

  // First page, then refresh while reels are still being written (ADR-009 polling).
  const refresh = useCallback(async () => {
    try {
      let next: FeedReel[] = [];
      let c: string | null = null;
      for (let i = 0; i < MAX_REFRESH_PAGES; i++) {
        const p = await fetchPage(notebookId, c);
        next = next.concat(p.reels);
        c = p.nextCursor;
        if (!c || next.length >= Math.max(reelsLen.current, 1)) break;
      }
      setReels(next);
      setCursor(c);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoaded(true);
    }
  }, [notebookId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(t);
  }, [generating, refresh]);

  // Keep the reel being watched in place when the list changes under it.
  useEffect(() => {
    const id = activeId.current;
    if (!id) return;
    const idx = reels.findIndex((r) => r.id === id);
    if (idx >= 0 && idx !== active) {
      setActive(idx);
      slots.current.get(id)?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [reels]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const p = await fetchPage(notebookId, cursor);
      setReels((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return prev.concat(p.reels.filter((r) => !seen.has(r.id)));
      });
      setCursor(p.nextCursor);
    } catch {
      setError(true);
    } finally {
      loadingMore.current = false;
    }
  }, [cursor, notebookId]);

  // Active reel = the one most in view.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.6) {
            const idx = Number((e.target as HTMLElement).dataset.index);
            setActive(idx);
          }
        }
      },
      { root, threshold: [0.6] },
    );
    slots.current.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [reels]);

  useEffect(() => {
    activeId.current = reels[active]?.id ?? null;
    setPaused(false);
    setTranscriptOpen(false);
    if (active >= reels.length - 3) void loadMore();
  }, [active]);

  // Music: manifest of CC0 tracks shipped in /public/music (DESIGN §7).
  useEffect(() => {
    fetch("/music/manifest.json")
      .then((r) => (r.ok ? (r.json() as Promise<MusicTrack[]>) : []))
      .then((t) => setTracks(Array.isArray(t) ? t : []))
      .catch(() => setTracks([]));
    return () => music.current?.destroy();
  }, []);

  const current = reels[active];
  useEffect(() => {
    const m = music.current;
    if (!m?.enabled) return;
    m.setMuted(!musicOn);
    if (!current || paused) return m.pause();
    m.play(pickTrack(tracks, current.script.mood, current.id));
  }, [current, paused, musicOn, tracks, audioReady]);

  const enableAudio = async () => {
    music.current ??= new MusicEngine();
    try {
      await music.current.enable();
    } catch {
      /* music stays off; narration still works */
    }
    // Speaking an empty utterance inside the gesture unlocks speech on iOS Safari.
    if ("speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
    setAudioReady(true);
    setNarrationOn(true);
  };

  const go = useCallback(
    (delta: number) => {
      const idx = Math.max(0, Math.min(reels.length - 1, active + delta));
      const id = reels[idx]?.id;
      if (id) slots.current.get(id)?.scrollIntoView({ block: "start", behavior: reducedMotion ? "instant" : "smooth" });
    },
    [active, reels, reducedMotion],
  );

  const cycleCaptionSize = useCallback(() => {
    const i = CAPTION_SIZES.indexOf(captionSize);
    setCaptionSize(CAPTION_SIZES[(i + 1) % CAPTION_SIZES.length]!);
  }, [captionSize, setCaptionSize]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const k = e.key;
      if (k === "ArrowDown" || k === "j" || k === "PageDown") go(1);
      else if (k === "ArrowUp" || k === "k" || k === "PageUp") go(-1);
      else if (k === " ") {
        if (t && (t.tagName === "BUTTON" || t.tagName === "A")) return;
        setPaused((p) => !p);
      } else if (k === "m") setNarrationOn(!narrationOn);
      else if (k === "c") setCaptionsOn(!captionsOn);
      else if (k === "t") setTranscriptOpen(true);
      else if (k === "?") setHelpOpen((h) => !h);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, narrationOn, captionsOn, setNarrationOn, setCaptionsOn]);

  if (!loaded) {
    return (
      <div
        role="status"
        aria-busy="true"
        className="mx-auto flex h-[min(85dvh,860px)] max-w-[420px] flex-col items-center justify-center gap-4 rounded-[var(--radius-card)] bg-surface motion-safe:animate-pulse"
      >
        <Spinner size={28} />
        <p className="text-muted">Loading your reels…</p>
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="mx-auto max-w-[420px] rounded-[var(--radius-card)] border border-border bg-surface p-8 text-center" role="status">
        <h2 className="font-display text-xl font-bold">{generating ? "Writing your first reels…" : "No reels to show"}</h2>
        <p className="mt-2 text-muted">
          {generating
            ? "They appear here as soon as each one passes its checks."
            : error
              ? "Couldn't load reels. Try again in a moment."
              : "Reels that couldn't be checked against your notes are hidden."}
        </p>
      </div>
    );
  }

  const settings = {
    soundOn: audioReady && narrationOn,
    musicOn,
    captionsOn,
    captionSize,
    reducedMotion,
  };

  return (
    <section aria-label="Reels" className="mx-auto w-full max-w-[420px]">
      <p aria-live="polite" className="sr-only">
        {current ? `Reel ${active + 1} of ${reels.length}: ${current.script.title}` : ""}
      </p>
      <div className="relative">
        <div
          ref={scroller}
          className="h-[min(85dvh,860px)] snap-y snap-mandatory overflow-y-scroll overscroll-contain rounded-[var(--radius-card)] bg-black [scrollbar-width:none]"
        >
          {reels.map((r, i) => (
            <div
              key={r.id}
              data-index={i}
              ref={(el) => {
                if (el) slots.current.set(r.id, el);
                else slots.current.delete(r.id);
              }}
              className="h-full snap-start snap-always"
            >
              {Math.abs(i - active) <= 1 ? (
                <ReelPlayer
                  reel={r}
                  notebookId={notebookId}
                  active={i === active}
                  paused={paused || !!page || transcriptOpen}
                  settings={settings}
                  onTogglePause={() => setPaused((p) => !p)}
                  onToggleSound={() => (audioReady ? setNarrationOn(!narrationOn) : void enableAudio())}
                  onToggleMusic={() => (audioReady ? setMusicOn(!musicOn) : void enableAudio())}
                  onToggleCaptions={() => setCaptionsOn(!captionsOn)}
                  onCycleCaptionSize={cycleCaptionSize}
                  onOpenTranscript={() => setTranscriptOpen(true)}
                  onOpenPage={setPage}
                  onSpeaking={(s) => music.current?.duck(s)}
                />
              ) : (
                <div className="h-full w-full" style={{ background: r.media[0]?.gradient }} aria-hidden="true" />
              )}
            </div>
          ))}
        </div>

        {!audioReady ? (
          <button
            type="button"
            onClick={() => void enableAudio()}
            className="absolute top-12 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-white px-5 font-semibold text-black shadow-lg"
          >
            <Icon name="sound" size={18} /> Tap for sound
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={active === 0}
          className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 font-semibold disabled:opacity-40"
        >
          <Icon name="up" size={18} /> Previous
        </button>
        <p className="text-sm text-muted">
          {active + 1} / {reels.length}
          {cursor ? "+" : ""}
        </p>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={active >= reels.length - 1}
          className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-4 font-semibold disabled:opacity-40"
        >
          Next <Icon name="down" size={18} />
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-muted">
        <button type="button" className="underline" onClick={() => setHelpOpen((h) => !h)} aria-expanded={helpOpen}>
          Keyboard shortcuts
        </button>
      </p>
      {helpOpen ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-2xl border border-border bg-surface p-4 text-sm">
          <dt className="font-mono">↓ / j</dt>
          <dd>Next reel</dd>
          <dt className="font-mono">↑ / k</dt>
          <dd>Previous reel</dd>
          <dt className="font-mono">Space</dt>
          <dd>Play / pause</dd>
          <dt className="font-mono">m</dt>
          <dd>Narration on / off</dd>
          <dt className="font-mono">c</dt>
          <dd>Captions on / off</dd>
          <dt className="font-mono">t</dt>
          <dd>Transcript</dd>
          <dt className="font-mono">1–4</dt>
          <dd>Answer a quiz</dd>
        </dl>
      ) : null}

      {current ? <Transcript reel={current.script} open={transcriptOpen} onClose={() => setTranscriptOpen(false)} /> : null}
      <PageViewer target={page} onClose={() => setPage(null)} />
    </section>
  );
}
