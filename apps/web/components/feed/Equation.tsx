"use client";
import "katex/dist/katex.min.css";
import { useEffect, useRef, useState } from "react";

/**
 * KaTeX equation card (US-25). Rendered into a ref, never via dangerouslySetInnerHTML;
 * trust:false blocks \href/\includegraphics etc. (SECURITY §6.2). MathML output is
 * included for screen readers (DESIGN §8.1).
 */
export function Equation({ source }: { source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void import("katex").then(({ default: katex }) => {
      if (!live || !ref.current) return;
      try {
        katex.render(source, ref.current, {
          displayMode: true,
          throwOnError: true,
          trust: false,
          strict: "warn",
          output: "htmlAndMathml",
        });
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });
    return () => {
      live = false;
    };
  }, [source]);

  return (
    <div className="mx-auto mt-6 max-w-full overflow-x-auto rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-[1.1rem] text-white">
      {failed ? <code className="font-mono text-base">{source}</code> : <div ref={ref} />}
    </div>
  );
}
