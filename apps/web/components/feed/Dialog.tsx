"use client";
import { useEffect, useRef } from "react";
import { Icon } from "./icons";

/** Native <dialog> modal: focus trap, Esc to close and focus return come from the browser. */
export function Dialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="dialog-title"
      className="m-auto w-[min(640px,calc(100vw-2rem))] rounded-[var(--radius-card)] border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex max-h-[80dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
          <h2 id="dialog-title" className="font-display text-lg font-bold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface-2"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </dialog>
  );
}
