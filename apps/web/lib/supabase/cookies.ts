/**
 * Auth cookies are HttpOnly (SECURITY §5.1): sign-in, refresh and sign-out all happen on
 * the server, so browser JavaScript never needs to read the session.
 */
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};
