"use client";
import { useEffect, useRef, useState } from "react";
import { minSegmentMs, msPerWord, splitWords, wordIndexAt, type Segment } from "./segments";

function englishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang.startsWith("en") && v.default) ?? voices.find((v) => v.lang.startsWith("en"));
}

/**
 * Drives one segment of narration and the per-word caption highlight (FR-4.1).
 * - Sound on: Web Speech API; boundary events move the highlight, with a time-based fallback
 *   when a browser/voice sends none.
 * - Sound off: the same timeline from a 150 wpm estimate, so captions still advance on mute.
 * Calls onDone when the segment has been spoken (and shown for its minimum time).
 */
export function useNarration(opts: {
  segment: Segment | null;
  running: boolean;
  soundOn: boolean;
  rate?: number;
  onDone: () => void;
  onSpeaking?: (speaking: boolean) => void;
}): number {
  const { segment, running, soundOn, rate = 1 } = opts;
  const [wordIndex, setWordIndex] = useState(0);
  const onDone = useRef(opts.onDone);
  const onSpeaking = useRef(opts.onSpeaking);
  onDone.current = opts.onDone;
  onSpeaking.current = opts.onSpeaking;

  useEffect(() => {
    setWordIndex(0);
    if (!segment || !running) return;

    const words = splitWords(segment.text);
    const perWord = msPerWord(rate);
    const startedAt = Date.now();
    let cancelled = false;
    let gotBoundary = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      onSpeaking.current?.(false);
      const wait = Math.max(0, minSegmentMs(segment.kind) - (Date.now() - startedAt));
      timers.push(setTimeout(() => onDone.current(), wait + 350));
    };

    const canSpeak = soundOn && typeof window !== "undefined" && "speechSynthesis" in window;

    // Time-based highlight; also the whole timeline when there is no voice.
    let tick = 0;
    const estimate = setInterval(() => {
      if (gotBoundary) return;
      tick++;
      setWordIndex(Math.min(tick, words.length - 1));
      if (!canSpeak && tick >= words.length) {
        clearInterval(estimate);
        finish();
      }
    }, perWord);

    if (canSpeak) {
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(segment.text);
      u.lang = "en";
      u.rate = rate;
      const voice = englishVoice();
      if (voice) u.voice = voice;
      u.onstart = () => !cancelled && onSpeaking.current?.(true);
      u.onboundary = (e) => {
        if (cancelled || e.name !== "word") return;
        gotBoundary = true;
        setWordIndex(Math.min(wordIndexAt(segment.text, e.charIndex), words.length - 1));
      };
      u.onend = () => finish();
      u.onerror = () => finish();
      synth.speak(u);
      // Safety net: some engines never fire onend.
      timers.push(setTimeout(finish, words.length * perWord * 1.8 + 4000));
    }

    return () => {
      cancelled = true;
      clearInterval(estimate);
      timers.forEach(clearTimeout);
      onSpeaking.current?.(false);
      if (canSpeak) window.speechSynthesis.cancel();
    };
  }, [segment, running, soundOn, rate]);

  return wordIndex;
}
