import "server-only";
import { STORAGE_BUCKET } from "@reellm/config";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Storage keys are generated, never user-supplied (SECURITY §7.1). */
export function sourceStoragePath(userId: string, sourceId: string, kind: "pdf" | "text"): string {
  return `users/${userId}/${sourceId}.${kind === "pdf" ? "pdf" : "txt"}`;
}

/** Remove stored files; RLS storage policies limit this to the user's own prefix. */
export async function removeStoredFiles(supabase: SupabaseClient, paths: (string | null)[]): Promise<void> {
  const keys = paths.filter((p): p is string => !!p);
  if (keys.length === 0) return;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(keys);
  if (error) throw error;
}
