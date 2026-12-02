import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, requireUser, route, uuidOr404 } from "@/lib/api";
import { removeStoredFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** Delete a notebook, its stored files and (by cascade) all derived rows. */
export const DELETE = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const id = uuidOr404((await ctx.params).id);
  const { supabase } = await requireUser();

  const { data: nb, error } = await supabase.from("notebooks").select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!nb) throw new ApiError(404, "Not found.");

  const { data: sources, error: sErr } = await supabase.from("sources").select("storage_path").eq("notebook_id", id);
  if (sErr) throw sErr;
  await removeStoredFiles(supabase, (sources ?? []).map((s) => s.storage_path as string | null));

  const { error: dErr } = await supabase.from("notebooks").delete().eq("id", id);
  if (dErr) throw dErr;
  return new NextResponse(null, { status: 204 });
});
