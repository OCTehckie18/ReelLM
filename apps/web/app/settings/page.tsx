import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { DeleteAccount } from "@/components/DeleteAccount";
import { createSupabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const supabase = await createSupabaseServer();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/sign-in?next=/settings");

  return (
    <>
      <AppHeader email={auth.user.email} />
      <main id="main" className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-[2rem] font-bold sm:text-[2.5rem]">Settings</h1>

        <section aria-labelledby="account" className="mt-8 rounded-[var(--radius-card)] border border-border bg-surface p-6">
          <h2 id="account" className="font-display text-xl font-bold">
            Account
          </h2>
          <p className="mt-2 text-muted">
            Signed in with Google as <span className="text-text">{auth.user.email}</span>. We store only your email and
            account ID.
          </p>
        </section>

        <section aria-labelledby="danger" className="mt-6 rounded-[var(--radius-card)] border border-danger/50 bg-surface p-6">
          <h2 id="danger" className="font-display text-xl font-bold">
            Delete account
          </h2>
          <p className="mt-2 text-muted">
            This permanently deletes your account, every notebook, uploaded file, reel, quiz answer and usage record. It
            can&apos;t be undone.
          </p>
          <DeleteAccount />
        </section>
      </main>
    </>
  );
}
