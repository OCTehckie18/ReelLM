import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { NotebookWorkspace } from "@/components/NotebookWorkspace";
import { SOURCE_COLUMNS, type SourceDto } from "@/lib/sources";
import { createSupabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Notebook" };

const TABS = ["reels", "chat", "sources"] as const;
type Tab = (typeof TABS)[number];

export default async function NotebookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; ask?: string }>;
}) {
  const { id } = await params;
  const { tab: rawTab, ask: rawAsk } = await searchParams;
  const ask = typeof rawAsk === "string" ? rawAsk.slice(0, 200) : undefined;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/sign-in?next=/notebooks/${id}`);

  const { data: notebook } = await supabase.from("notebooks").select("id, title").eq("id", id).maybeSingle();
  if (!notebook) notFound();

  const { data: sources } = await supabase
    .from("sources")
    .select(SOURCE_COLUMNS)
    .eq("notebook_id", id)
    .order("created_at", { ascending: true });

  const tab: Tab = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : (sources?.length ?? 0) > 0 ? "reels" : "sources";

  return (
    <>
      <AppHeader email={auth.user.email} />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-muted">
          <Link href="/notebooks" className="rounded-md hover:text-text">
            Notebooks
          </Link>{" "}
          / <span aria-current="page">{notebook.title}</span>
        </nav>
        <h1 className="mt-2 font-display text-[2rem] font-bold sm:text-[2.5rem]">{notebook.title}</h1>
        <NotebookWorkspace notebookId={notebook.id} initialSources={(sources ?? []) as SourceDto[]} tab={tab} ask={ask} />
      </main>
    </>
  );
}
