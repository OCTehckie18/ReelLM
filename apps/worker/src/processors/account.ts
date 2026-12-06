import type { SupabaseClient } from "@supabase/supabase-js";
import { STORAGE_BUCKET } from "@reellm/config";
import { AccountJobPayload } from "@reellm/core";

export interface AccountDeps {
  db: SupabaseClient;
  /** sha256(userId + LOG_SALT): the audit trail never stores raw IDs or emails (SECURITY §11). */
  actorHash: (userId: string) => string;
}

const PAGE = 100;

/**
 * Delete an account (I-09): every stored file under the user's prefix, then the auth user.
 * All rows reference auth.users with ON DELETE CASCADE, so deleting the user removes notebooks,
 * sources, chunks, reels, attempts and usage rows in one step. Safe to retry.
 */
export async function processDeleteAccount(raw: unknown, deps: AccountDeps): Promise<{ files: number }> {
  const { userId } = AccountJobPayload.parse(raw);
  const prefix = `users/${userId}`;
  const bucket = deps.db.storage.from(STORAGE_BUCKET);

  let files = 0;
  // Always list from offset 0: each pass removes what it listed.
  for (let pass = 0; pass < 1000; pass++) {
    const { data, error } = await bucket.list(prefix, { limit: PAGE, offset: 0 });
    if (error) throw new Error(`storage list: ${error.message}`);
    const names = (data ?? []).map((f) => f.name).filter(Boolean);
    if (names.length === 0) break;
    const { error: rmErr } = await bucket.remove(names.map((n) => `${prefix}/${n}`));
    if (rmErr) throw new Error(`storage remove: ${rmErr.message}`);
    files += names.length;
    if (names.length < PAGE) break;
  }

  const { error: auditErr } = await deps.db
    .from("audit_log")
    .insert({ actor_hash: deps.actorHash(userId), action: "account.delete", target_id: null });
  if (auditErr) throw new Error(`audit: ${auditErr.message}`);

  const { error: delErr } = await deps.db.auth.admin.deleteUser(userId);
  // Already gone (a retry after success) is fine.
  if (delErr && !/not.?found/i.test(delErr.message)) throw new Error(`delete user: ${delErr.message}`);

  return { files };
}
