import { NextResponse } from "next/server";
import { ApiError, requireUser, route, uuidOr404 } from "@/lib/api";

type Ctx = { params: Promise<{ id: string; n: string }> };

/** Page text for the citation viewer, plus the cited chunk's text to highlight (US-23). */
export const GET = route(async (req: Request, ctx: Ctx) => {
  const params = await ctx.params;
  const sourceId = uuidOr404(params.id);
  const page = Number(params.n);
  if (!Number.isInteger(page) || page < 1 || page > 10_000) throw new ApiError(404, "Not found.");
  const chunkId = new URL(req.url).searchParams.get("chunk");
  if (chunkId && !/^c_[a-f0-9]{20}$/.test(chunkId)) throw new ApiError(404, "Not found.");

  const { supabase } = await requireUser();
  const [src, pg, chunk] = await Promise.all([
    supabase.from("sources").select("id, name, page_count").eq("id", sourceId).maybeSingle(),
    supabase.from("source_pages").select("page, text").eq("source_id", sourceId).eq("page", page).maybeSingle(),
    chunkId
      ? supabase.from("chunks").select("text").eq("id", chunkId).eq("source_id", sourceId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (src.error || pg.error) throw src.error ?? pg.error;
  if (!src.data || !pg.data) throw new ApiError(404, "Not found.");

  return NextResponse.json({
    sourceName: src.data.name,
    pageCount: src.data.page_count,
    page,
    text: pg.data.text,
    highlight: (chunk.data?.text as string | undefined) ?? null,
  });
});
