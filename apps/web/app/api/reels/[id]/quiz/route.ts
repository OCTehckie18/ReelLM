import { NextResponse } from "next/server";
import { z } from "zod";
import { Reel } from "@reellm/core";
import { ApiError, assertSameOrigin, readJson, requireUser, route, uuidOr404 } from "@/lib/api";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ chosen_index: z.number().int().min(0).max(3) }).strict();

/** Grade and record a quiz answer (US-30). Grading happens on the server from the stored script. */
export const POST = route(async (req: Request, ctx: Ctx) => {
  assertSameOrigin(req);
  const reelId = uuidOr404((await ctx.params).id);
  const { user, supabase } = await requireUser();
  const { chosen_index } = await readJson(req, Body);

  const { data: row, error } = await supabase.from("reels").select("id, script, status").eq("id", reelId).maybeSingle();
  if (error) throw error;
  if (!row || row.status !== "ready") throw new ApiError(404, "Not found.");
  const script = Reel.safeParse(row.script);
  if (!script.success || !script.data.quiz) throw new ApiError(400, "This reel has no quiz.");
  const quiz = script.data.quiz;
  if (chosen_index >= quiz.options.length) throw new ApiError(400, "Choose one of the options.");

  const correct = chosen_index === quiz.answer_index;
  const { error: insErr } = await supabase
    .from("quiz_attempts")
    .insert({ user_id: user.id, reel_id: reelId, chosen_index, correct });
  if (insErr) throw insErr;

  return NextResponse.json({ correct, answerIndex: quiz.answer_index, explanation: quiz.explanation });
});
