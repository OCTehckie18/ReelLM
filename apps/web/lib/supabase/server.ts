import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { serverEnv } from "../env";
import { AUTH_COOKIE_OPTIONS } from "./cookies";

/**
 * User-scoped Supabase client for Server Components and Route Handlers.
 * Uses the anon key + the user's session, so row-level security applies (SECURITY §5.2).
 */
export async function createSupabaseServer() {
  // Read cookies first: it marks the route dynamic, so nothing that needs env is prerendered at build.
  const cookieStore = await cookies();
  const env = serverEnv();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS });
          }
        } catch {
          // Called from a Server Component: proxy.ts refreshes the session instead.
        }
      },
    },
  });
}
