import { NextResponse } from "next/server";
import { LIMITS } from "@reellm/config";
import { ChatBody } from "@reellm/core";
import { ApiError, assertSameOrigin, readJson, requireUser, route, uuidOr404 } from "@/lib/api";
import { bumpCounter, JobFailedError, JobTimeoutError, runChat } from "@/lib/queue";

type Ctx = { params: Promise<{ id: string }> };

// The worker usually answers in a few seconds; allow for a queued model call.
export const maxDuration = 60;

/**
 * Grounded chat (US-40, US-41). The answer comes only from this notebook's chunks, with
 * citations; otherwise "I couldn't find this in your sources." Nothing is stored server-side.
 */
export const POST = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const notebookId = uuidOr404((await ctx.params).id);
  const { user, supabase } = await requireUser();
  const body = await readJson(req, ChatBody);

  // RLS: returns nothing for someone else's notebook (S-04).
  const { data: nb, error } = await supabase.from("notebooks").select("id").eq("id", notebookId).maybeSingle();
  if (error) throw error;
  if (!nb) throw new ApiError(404, "Not found.");

  const hour = new Date().toISOString().slice(0, 13);
  const used = await bumpCounter(`quota:chat:${user.id}:${hour}`, 3600);
  if (used > LIMITS.chatMessagesPerHour) {
    throw new ApiError(429, `You can ask up to ${LIMITS.chatMessagesPerHour} questions an hour. Try again later.`);
  }

  try {
    const result = await runChat({ userId: user.id, notebookId, question: body.question, history: body.history });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof JobFailedError && err.reason.startsWith("busy:")) {
      const seconds = Math.max(5, Math.ceil(Number(err.reason.slice(5)) / 1000) || 20);
      throw new ApiError(503, `Busy right now — try again in ${seconds} seconds.`, { retryAfterSeconds: seconds });
    }
    if (err instanceof JobTimeoutError) throw new ApiError(504, "That took too long. Try again in a moment.");
    if (err instanceof JobFailedError) throw new ApiError(502, "Couldn't answer that right now. Try again.");
    throw err;
  }
});
