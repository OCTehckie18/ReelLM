import "server-only";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { z } from "zod";
import { serverEnv } from "./env";
import { createSupabaseServer } from "./supabase/server";

export const MAX_JSON_BYTES = 1024 * 1024; // SECURITY §7.3

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly userMessage: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(userMessage);
  }
}

export function jsonError(status: number, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/** Wrap a route handler: maps ApiError to JSON, hides internal errors. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (err) {
      if (err instanceof ApiError) return jsonError(err.status, err.userMessage, err.extra);
      console.error(JSON.stringify({ level: "error", msg: "api error", err: err instanceof Error ? err.message : "unknown" }));
      return jsonError(500, "Something went wrong. Please try again.");
    }
  };
}

/**
 * CSRF guard for state-changing routes (SECURITY §5.3): JSON only, same Origin.
 */
export function assertSameOrigin(req: Request): void {
  const origin = req.headers.get("origin");
  const allowed = new Set([new URL(req.url).origin]);
  const configured = serverEnv().APP_ORIGIN;
  if (configured) allowed.add(new URL(configured).origin);
  if (!origin || !allowed.has(origin)) throw new ApiError(403, "Request blocked.");
}

/** Read and validate a JSON body with a size cap. */
export async function readJson<S extends z.ZodTypeAny>(req: Request, schema: S): Promise<z.infer<S>> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) throw new ApiError(415, "Send JSON.");
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_JSON_BYTES) throw new ApiError(413, "Request is too large.");
  const raw = await req.text();
  if (raw.length > MAX_JSON_BYTES) throw new ApiError(413, "Request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new ApiError(400, "Invalid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  }
  return parsed.data;
}

/** Authenticated user + user-scoped client, or 401 (S-05). */
export async function requireUser(): Promise<{ user: User; supabase: Awaited<ReturnType<typeof createSupabaseServer>> }> {
  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new ApiError(401, "Please sign in.");
  return { user: data.user, supabase };
}

/** Validate a UUID path param; unknown IDs are 404, never 400, so IDs can't be probed (S-04). */
export function uuidOr404(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new ApiError(404, "Not found.");
  }
  return id.toLowerCase();
}
