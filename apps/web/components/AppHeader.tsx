import Link from "next/link";
import { Logo } from "./ui";

export function AppHeader({ email }: { email?: string | null }) {
  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/notebooks" aria-label="ReelLM — your notebooks" className="rounded-md">
          <Logo />
        </Link>
        <div className="flex items-center gap-3">
          {email ? <span className="hidden text-sm text-muted sm:inline">{email}</span> : null}
          <Link href="/settings" className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text">
            Settings
          </Link>
          <form action="/auth/sign-out" method="post">
            <button type="submit" className="min-h-11 rounded-full px-4 text-sm font-semibold text-muted hover:bg-surface-2 hover:text-text">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
