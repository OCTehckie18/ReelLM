import { NextResponse } from "next/server";
import { assertSameOrigin, route } from "@/lib/api";
import { createSupabaseServer } from "@/lib/supabase/server";

export const POST = route(async (req: Request) => {
  assertSameOrigin(req);
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/", req.url), 303);
});
