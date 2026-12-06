import { NextResponse } from "next/server";
import { DeleteAccountBody } from "@reellm/core";
import { ApiError, assertSameOrigin, readJson, requireUser, route } from "@/lib/api";
import { JobTimeoutError, runDeleteAccount } from "@/lib/queue";

export const maxDuration = 60;

/**
 * Delete my account and everything in it (I-09). The worker removes stored files and the auth
 * user; database rows cascade. Then the session cookie is cleared.
 */
export const DELETE = route(async (req: Request) => {
  assertSameOrigin(req);
  const { user, supabase } = await requireUser();
  await readJson(req, DeleteAccountBody);

  try {
    await runDeleteAccount(user.id);
  } catch (err) {
    if (err instanceof JobTimeoutError) throw new ApiError(504, "Deleting is taking longer than usual. Try again in a minute.");
    throw err;
  }
  // The user no longer exists; clear the local session cookies.
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.json({ deleted: true });
});
