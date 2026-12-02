import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { DeleteNotebookButton } from "@/components/DeleteNotebookButton";
import { NewNotebookForm } from "@/components/NewNotebookForm";
import { createSupabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notebooks" };

export default async function NotebooksPage() {
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/sign-in?next=/notebooks");

  const { data: notebooks } = await supabase
    .from("notebooks")
    .select("id, title, created_at, sources(count)")
    .order("created_at", { ascending: false });

  return (
    <>
      <AppHeader email={auth.user.email} />
      <main id="main" className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-[2rem] font-bold sm:text-[2.5rem]">Your notebooks</h1>
        <p className="mt-2 text-muted">One notebook per subject. Add PDFs or notes, then watch the reels.</p>

        <section aria-labelledby="new-notebook" className="mt-8 rounded-[var(--radius-card)] border border-border bg-surface p-6">
          <h2 id="new-notebook" className="font-display text-xl font-bold">
            {notebooks && notebooks.length > 0 ? "New notebook" : "Make your first notebook"}
          </h2>
          <NewNotebookForm />
        </section>

        {notebooks && notebooks.length > 0 ? (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {notebooks.map((nb) => {
              const count = (nb.sources as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
              return (
                <li key={nb.id} className="flex flex-col justify-between gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-6">
                  <div>
                    <h2 className="font-display text-xl font-bold">
                      <Link href={`/notebooks/${nb.id}`} className="rounded-md hover:text-accent">
                        {nb.title}
                      </Link>
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {count} {count === 1 ? "source" : "sources"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/notebooks/${nb.id}`}
                      className="inline-flex min-h-11 items-center rounded-full bg-surface-2 px-5 text-sm font-semibold hover:bg-border"
                    >
                      Open<span className="sr-only"> {nb.title}</span>
                    </Link>
                    <DeleteNotebookButton id={nb.id} title={nb.title} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </main>
    </>
  );
}
