import { NextResponse } from "next/server";
import { safeNextPath } from "@/lib/safe-next";
import { createSupabaseServer } from "@/lib/supabase/server";

/** OAuth return: exchange the one-time code for a session (HttpOnly cookies). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));
  if (!code) return NextResponse.redirect(new URL("/sign-in?error=cancelled", url.origin));

  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/sign-in?error=exchange", url.origin));
  return NextResponse.redirect(new URL(next, url.origin));
}
