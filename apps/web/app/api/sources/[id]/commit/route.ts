import { NextResponse } from "next/server";
import { ApiError, assertSameOrigin, requireUser, route, uuidOr404 } from "@/lib/api";
import { enqueueIngest } from "@/lib/queue";

type Ctx = { params: Promise<{ id: string }> };

/** Confirm a direct upload finished and queue ingestion. Safe to call twice. */
export const POST = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const id = uuidOr404((await ctx.params).id);
  const { user, supabase } = await requireUser();

  const { data: source, error } = await supabase
    .from("sources")
    .select("id, notebook_id, status")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!source) throw new ApiError(404, "Not found.");
  if (source.status !== "uploading") return NextResponse.json({ source: { id, status: source.status } });

  const { error: uErr } = await supabase.from("sources").update({ status: "queued", error: null }).eq("id", id);
  if (uErr) throw uErr;
  await enqueueIngest({ userId: user.id, notebookId: source.notebook_id as string, sourceId: id });
  return NextResponse.json({ source: { id, status: "queued" } });
});
