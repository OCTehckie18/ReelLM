import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/ui";
import { safeNextPath } from "@/lib/safe-next";
import { createSupabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  start: "We couldn't start Google sign-in. Please try again.",
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  exchange: "That sign-in link expired. Please try again.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(next);
  const error = params.error ? (ERRORS[params.error] ?? ERRORS.start) : null;

  return (
    <main id="main" className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-border bg-surface p-8 text-center">
        <Logo />
        <h1 className="mt-6 font-display text-[1.625rem] font-bold">Sign in to ReelLM</h1>
        <p className="mt-2 text-muted">Use any Google account. We only store your email.</p>
        {error ? (
          <p role="alert" className="mt-4 rounded-xl border border-border bg-surface-2 p-3 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <form action="/auth/sign-in" method="post" className="mt-8">
          <input type="hidden" name="next" value={next} />
          <button
            type="submit"
            className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-text px-5 font-semibold text-bg hover:brightness-95"
          >
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Continue with Google
          </button>
        </form>
        <p className="mt-6 text-xs text-muted">
          Your notes are sent to our AI provider (Groq) only to make your reels and answers.
        </p>
      </div>
    </main>
  );
}
