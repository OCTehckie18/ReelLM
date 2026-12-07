import { AppHeader } from "./AppHeader";

/** Grey placeholder block. Pulses unless the user prefers reduced motion. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-xl bg-surface-2 motion-safe:animate-pulse ${className}`} />;
}

/** Small spinning ring for buttons and inline waits. Decorative; pair it with text. */
export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      className="motion-safe:animate-spin"
    >
      <circle cx="12" cy="12" r="9" opacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}

/**
 * Route-level loading UI (Next `loading.tsx`): the real header, then a skeleton of the page.
 * `aria-busy` + a visually hidden label tell screen readers something is loading.
 */
export function PageLoading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <AppHeader />
      <main id="main" aria-busy="true" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <p role="status" className="sr-only">
          {label}
        </p>
        {children}
      </main>
    </>
  );
}
