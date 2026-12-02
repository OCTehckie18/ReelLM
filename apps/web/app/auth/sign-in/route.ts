import { NextResponse } from "next/server";
import { assertSameOrigin, route } from "@/lib/api";
import { safeNextPath } from "@/lib/safe-next";
import { createSupabaseServer } from "@/lib/supabase/server";

/**
 * Starts Google sign-in on the server (PKCE verifier stored in an HttpOnly cookie),
 * then redirects the browser to Google via Supabase.
 */
export const POST = route(async (req: Request) => {
  assertSameOrigin(req);
  const form = await req.formData();
  const next = safeNextPath(String(form.get("next") ?? ""));
  const origin = new URL(req.url).origin;
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error || !data.url) {
    return NextResponse.redirect(new URL("/sign-in?error=start", origin), 303);
  }
  return NextResponse.redirect(data.url, 303);
});
