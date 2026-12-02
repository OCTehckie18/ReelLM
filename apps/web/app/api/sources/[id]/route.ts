import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, requireUser, route, uuidOr404 } from "@/lib/api";
import { removeStoredFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

import { SOURCE_COLUMNS as COLUMNS } from "@/lib/sources";

/** Source status for polling (ADR-009: polling instead of SSE for the deadline build). */
export const GET = route(async (_req: Request, ctx: Ctx) => {
  const id = uuidOr404((await ctx.params).id);
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("sources").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, "Not found.");
  return NextResponse.json({ source: data });
});

/** Remove a source: stored file, then the row (chunks, topics, reels, events cascade). US-15. */
export const DELETE = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const id = uuidOr404((await ctx.params).id);
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("sources").select("id, storage_path").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(404, "Not found.");
  await removeStoredFiles(supabase, [data.storage_path as string | null]);
  const { error: dErr } = await supabase.from("sources").delete().eq("id", id);
  if (dErr) throw dErr;
  return new NextResponse(null, { status: 204 });
});
