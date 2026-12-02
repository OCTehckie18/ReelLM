import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_OPTIONS } from "./lib/supabase/cookies";

const PROTECTED = ["/notebooks", "/settings"];

function buildCsp(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  // SECURITY §9. Media hosts are added on Day 2 when the player lands.
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https://cdn.pixabay.com https://images.unsplash.com data: blob:",
    "media-src 'self' https://cdn.pixabay.com blob:",
    `connect-src 'self' ${supabase}`.trim(),
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com " + supabase,
    "frame-ancestors 'none'",
    isDev ? "" : "upgrade-insecure-requests",
  ]
    .filter(Boolean)
    .join("; ");
}

/**
 * Runs before every page request:
 *  1. Per-request CSP nonce (SECURITY §9).
 *  2. Supabase session refresh into HttpOnly cookies.
 *  3. Optimistic redirect to /sign-in for signed-out users on app pages.
 *     (Real authorisation is RLS + requireUser() in each route.)
 */
export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);

  const next = () => {
    const headers = new Headers(request.headers);
    headers.set("x-nonce", nonce);
    headers.set("Content-Security-Policy", csp);
    return NextResponse.next({ request: { headers } });
  };

  let response = next();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
          response = next();
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, { ...options, ...AUTH_COOKIE_OPTIONS });
          }
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    const path = request.nextUrl.pathname;
    if (!data.user && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
      const signIn = request.nextUrl.clone();
      signIn.pathname = "/sign-in";
      signIn.search = `?next=${encodeURIComponent(path)}`;
      const redirect = NextResponse.redirect(signIn);
      for (const c of response.cookies.getAll()) redirect.cookies.set(c);
      return redirect;
    }
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  // Pages only: skip API routes (they check auth themselves), static files and images.
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|music/|.*\\.(?:png|jpg|svg|webp|mp3|woff2)$).*)"],
};
