"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FeedReel } from "@/lib/feed";
import { segmentsFor, splitWords } from "@/lib/player/segments";
import { useNarration } from "@/lib/player/useNarration";
import { CAPTION_PX, type CaptionSize } from "@/lib/player/settings";
import { Equation } from "./Equation";
import { Icon, type IconName } from "./icons";
import type { PageTarget } from "./PageViewer";
import { QuizCard } from "./QuizCard";

const CAPTION_WINDOW = 7;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** On-screen text with up to 3 emphasis words in the accent colour (DESIGN §4.2). */
function Emphasised({ text, words }: { text: string; words: string[] }) {
  const clean = words.map((w) => w.trim()).filter(Boolean);
  if (clean.length === 0) return <>{text}</>;
  const re = new RegExp(`(${clean.map(escapeRegExp).join("|")})`, "gi");
  const lower = clean.map((w) => w.toLowerCase());
  return (
    <>
      {text.split(re).map((part, i) =>
        lower.includes(part.toLowerCase()) ? (
          <span key={i} className="text-accent">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function RailButton({
  label,
  icon,
  pressed,
  onClick,
}: {
  label: string;
  icon: IconName;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur hover:bg-black/65"
    >
      <Icon name={icon} />
    </button>
  );
}

export interface PlayerSettings {
  soundOn: boolean;
  musicOn: boolean;
  captionsOn: boolean;
  captionSize: CaptionSize;
  reducedMotion: boolean;
}

/**
 * One reel (DESIGN §4.2, §5.5 ReelPlayer). Plays hook → scenes → takeaway with narration and a
 * word-highlighted caption; quiz reels then wait on the quiz. Only mounted for active ±1.
 */
export function ReelPlayer({
  reel,
  notebookId,
  active,
  paused,
  settings,
  onTogglePause,
  onToggleSound,
  onToggleMusic,
  onToggleCaptions,
  onCycleCaptionSize,
  onOpenTranscript,
  onOpenPage,
  onSpeaking,
}: {
  reel: FeedReel;
  notebookId: string;
  active: boolean;
  paused: boolean;
  settings: PlayerSettings;
  onTogglePause: () => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onToggleCaptions: () => void;
  onCycleCaptionSize: () => void;
  onOpenTranscript: () => void;
  onOpenPage: (t: PageTarget) => void;
  onSpeaking: (speaking: boolean) => void;
}) {
  const script = reel.script;
  const segments = useMemo(() => segmentsFor(script), [script]);
  const [segIndex, setSegIndex] = useState(0);
  const [ended, setEnded] = useState(false);

  // Leaving a reel resets it; coming back starts from the hook.
  useEffect(() => {
    if (!active) {
      setSegIndex(0);
      setEnded(false);
    }
  }, [active]);

  const segment = ended ? null : (segments[segIndex] ?? null);
  const onDone = useCallback(() => {
    setSegIndex((i) => {
      if (i + 1 >= segments.length) {
        setEnded(true);
        return i;
      }
      return i + 1;
    });
  }, [segments.length]);

  const wordIndex = useNarration({
    segment,
    running: active && !paused && !ended,
    soundOn: settings.soundOn,
    onDone,
    onSpeaking: active ? onSpeaking : undefined,
  });

  const sceneIndex = segment?.sceneIndex ?? script.scenes.length - 1;
  const scene = script.scenes[sceneIndex]!;
  const media = reel.media.find((m) => m.scene_id === scene.id);
  const showQuiz = script.kind === "quiz" && !!script.quiz && ended;

  const citeIds = showQuiz && script.quiz ? script.quiz.citations : scene.citations;
  const citeId = citeIds.find((id) => reel.citations[id]);
  const cite = citeId ? reel.citations[citeId] : undefined;
  const openCitation = () => {
    if (cite && citeId) onOpenPage({ sourceId: cite.sourceId, sourceName: cite.sourceName, page: cite.page, chunkId: citeId });
  };
  const sourceChip = cite ? (
    <button
      type="button"
      onClick={openCitation}
      className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-black/55 px-4 text-sm font-semibold text-white backdrop-blur hover:bg-black/75"
    >
      <Icon name="doc" size={18} />
      <span className="truncate">
        {cite.sourceName} · p. {cite.page}
      </span>
    </button>
  ) : null;

  const words = segment ? splitWords(segment.text) : [];
  const windowStart = Math.floor(wordIndex / CAPTION_WINDOW) * CAPTION_WINDOW;
  const captionWords = words.slice(windowStart, windowStart + CAPTION_WINDOW);
  const playVideo = active && !settings.reducedMotion && media?.kind === "video" && !!media.url;

  return (
    <article
      aria-roledescription="reel"
      aria-label={`${script.title}. ${reel.topicTitle}, reel ${reel.position + 1} of ${reel.total}`}
      className="relative h-full w-full overflow-hidden bg-black text-white"
      style={{ background: media?.gradient }}
    >
      {/* Background: muted looping stock video, or the gradient fallback. Purely decorative. */}
      {playVideo ? (
        <video
          key={media.url}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
          src={media.url}
          poster={media.poster}
          muted
          loop
          autoPlay
          playsInline
          preload="metadata"
        />
      ) : media?.poster ? (
        <img aria-hidden="true" alt="" src={media.poster} className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
      <div aria-hidden="true" className="absolute inset-0" style={{ background: "var(--reel-scrim)" }} />

      <div className="relative flex h-full flex-col px-4 pt-3 pb-4">
        {/* Progress per segment */}
        <div className="flex gap-1" aria-hidden="true">
          {segments.map((_, i) => (
            <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
              <div
                className="h-full bg-white"
                style={{
                  width:
                    ended || i < segIndex
                      ? "100%"
                      : i === segIndex && words.length
                        ? `${Math.round(((wordIndex + 1) / words.length) * 100)}%`
                        : "0%",
                }}
              />
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm font-semibold text-white/85">
          <span className="truncate">{reel.topicTitle}</span> · {reel.position + 1}/{reel.total}
          {reel.skippedInSeries > 0 ? (
            <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-xs">
              {reel.skippedInSeries} reel{reel.skippedInSeries > 1 ? "s" : ""} skipped
            </span>
          ) : null}
        </p>

        {/* Main stage */}
        <div className="flex flex-1 flex-col items-center justify-center pr-14 text-center">
          {showQuiz && script.quiz ? (
            <QuizCard reelId={reel.id} quiz={script.quiz} active={active} initial={reel.attempt} citationButton={sourceChip} />
          ) : segment?.kind === "hook" || !segment ? (
            <h3 className="font-display text-[2rem] leading-tight font-bold text-balance">{script.title}</h3>
          ) : segment.kind === "takeaway" ? (
            <div className="rounded-[var(--radius-card)] border border-accent/60 bg-black/45 px-5 py-4">
              <p className="text-sm font-semibold tracking-wide text-accent uppercase">Takeaway</p>
              <p className="mt-2 font-display text-[1.5rem] leading-snug font-bold text-balance">{script.takeaway}</p>
            </div>
          ) : (
            <>
              <p className="font-display text-[1.75rem] leading-tight font-bold text-balance">
                <Emphasised text={scene.on_screen} words={scene.emphasis} />
              </p>
              {scene.equation ? <Equation source={scene.equation} /> : null}
            </>
          )}
          {ended && !showQuiz ? (
            <button
              type="button"
              onClick={() => {
                setSegIndex(0);
                setEnded(false);
              }}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 font-semibold text-black"
            >
              <Icon name="replay" size={18} /> Replay
            </button>
          ) : null}
        </div>

        {/* Live caption, one window of words at a time with the spoken word highlighted. */}
        {settings.captionsOn && segment && !showQuiz ? (
          <p
            className="mx-auto mb-3 max-w-[22rem] pr-14 text-center leading-snug font-semibold"
            style={{ fontSize: CAPTION_PX[settings.captionSize] }}
          >
            {captionWords.map((w, i) => (
              <span
                key={windowStart + i}
                className={windowStart + i === wordIndex ? "rounded-md bg-accent px-1 text-black" : "px-0.5"}
              >
                {w}{" "}
              </span>
            ))}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pr-14">
          {showQuiz ? null : sourceChip}
        </div>
        <p className="mt-2 pr-14 text-xs text-white/75">AI-generated from your notes — check the source.</p>
        {media?.credit ? (
          <p className="mt-1 pr-14 text-[11px] text-white/60">
            {media.credit.href ? (
              <a href={media.credit.href} target="_blank" rel="noopener noreferrer" className="underline">
                {media.credit.text}
              </a>
            ) : (
              media.credit.text
            )}
          </p>
        ) : null}
      </div>

      {/* Right rail */}
      <div className="absolute right-3 bottom-24 flex flex-col gap-3">
        <RailButton label={paused ? "Play" : "Pause"} icon={paused ? "play" : "pause"} onClick={onTogglePause} />
        <RailButton label={settings.soundOn ? "Mute narration" : "Turn narration on"} icon={settings.soundOn ? "sound" : "soundOff"} pressed={settings.soundOn} onClick={onToggleSound} />
        <RailButton label={settings.musicOn ? "Mute music" : "Turn music on"} icon={settings.musicOn ? "music" : "musicOff"} pressed={settings.musicOn} onClick={onToggleMusic} />
        <RailButton label={settings.captionsOn ? "Hide captions" : "Show captions"} icon="captions" pressed={settings.captionsOn} onClick={onToggleCaptions} />
        <button
          type="button"
          onClick={onCycleCaptionSize}
          aria-label={`Caption size ${settings.captionSize}. Change size`}
          title="Caption size"
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/45 font-display font-bold text-white backdrop-blur hover:bg-black/65"
        >
          Aa
        </button>
        <RailButton label="Transcript" icon="transcript" onClick={onOpenTranscript} />
        <Link
          href={`/notebooks/${notebookId}?tab=chat&ask=${encodeURIComponent(`Explain more about "${script.title}"`)}`}
          aria-label="Ask about this reel"
          title="Ask"
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur hover:bg-black/65"
        >
          <Icon name="ask" />
        </Link>
      </div>
    </article>
  );
}
