import { NextResponse } from "next/server";
import { LIMITS } from "@reellm/config";
import { CreateNotebookBody } from "@reellm/core";
import { ApiError, assertSameOrigin, readJson, requireUser, route } from "@/lib/api";

export const GET = route(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("notebooks")
    .select("id, title, style, created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return NextResponse.json({ notebooks: data });
});

export const POST = route(async (req: Request) => {
  assertSameOrigin(req);
  const { user, supabase } = await requireUser();
  const body = await readJson(req, CreateNotebookBody);

  const { count, error: countErr } = await supabase.from("notebooks").select("id", { count: "exact", head: true });
  if (countErr) throw countErr;
  if ((count ?? 0) >= LIMITS.notebooksPerUser) {
    throw new ApiError(429, `You can have up to ${LIMITS.notebooksPerUser} notebooks. Delete one to make room.`);
  }

  const { data, error } = await supabase
    .from("notebooks")
    .insert({ user_id: user.id, title: body.title })
    .select("id, title, style, created_at")
    .single();
  if (error) throw error;
  return NextResponse.json({ notebook: data }, { status: 201 });
});
