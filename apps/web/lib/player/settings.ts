"use client";
import { useCallback, useEffect, useState } from "react";

export const CAPTION_SIZES = ["S", "M", "L", "XL"] as const;
export type CaptionSize = (typeof CAPTION_SIZES)[number];
/** Caption px per size; M is the DESIGN §5.2 default, XL the 28 px maximum. */
export const CAPTION_PX: Record<CaptionSize, number> = { S: 16, M: 19, L: 23, XL: 28 };

/** A setting persisted in localStorage (accessibility prefs survive reloads, E-07). */
export function useSetting<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`reellm.${key}`);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      /* ignore */
    }
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        window.localStorage.setItem(`reellm.${key}`, JSON.stringify(v));
      } catch {
        /* ignore */
      }
    },
    [key],
  );
  return [value, set];
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}
