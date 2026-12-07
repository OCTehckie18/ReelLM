import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GoogleSignInForm } from "@/components/GoogleSignInForm";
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
        <GoogleSignInForm next={next} />
        <p className="mt-6 text-xs text-muted">
          Your notes are sent to our AI provider (Groq) only to make your reels and answers.
        </p>
      </div>
    </main>
  );
}
