import { redirect } from "next/navigation";
import { ButtonLink, Logo } from "@/components/ui";
import { createSupabaseServer } from "@/lib/supabase/server";

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect("/notebooks");

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <ButtonLink href="/sign-in" variant="secondary">
          Sign in
        </ButtonLink>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        {deleted === "1" ? (
          <p role="status" className="mb-8 rounded-2xl border border-success/50 bg-surface px-4 py-3">
            Your account and all its data have been deleted.
          </p>
        ) : null}
        <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-accent">Study reels from your own notes</p>
        <h1 className="max-w-3xl font-display text-[2rem] font-bold leading-[1.1] sm:text-[3.5rem]">
          Turn your PDFs into short reels you can actually finish.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-muted">
          Upload lecture notes. ReelLM splits them into topics and makes 20–45 second reels with captions, voiceover and
          quick quizzes. Every reel shows the page it came from, so you can check the source.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/sign-in?next=/notebooks">Upload a PDF</ButtonLink>
        </div>
        <ul className="mt-16 grid gap-4 sm:grid-cols-3">
          {[
            ["Grounded", "Reels use only what's in your notes and cite the page."],
            ["Active", "Each topic ends with a quiz so you know what stuck."],
            ["Accessible", "Captions on by default. Full keyboard control."],
          ].map(([title, body]) => (
            <li key={title} className="rounded-[var(--radius-card)] border border-border bg-surface p-6">
              <h2 className="font-display text-xl font-bold">{title}</h2>
              <p className="mt-2 text-muted">{body}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
