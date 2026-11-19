/**
 * BFF: lightweight session probe for client components (the auth-aware nav).
 * Keeps the public layout static while the nav island hydrates auth state.
 * Also where the visitor's homepage (old or new) is decided: see below.
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { api } from "@/lib/api";
import { HOME_COOKIE, HOME_COOKIE_MAX_AGE, homeCookieUpdate } from "@/lib/home-preview";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await api.me();
  const res = NextResponse.json(me, {
    headers: { "cache-control": "private, no-store" },
  });

  // Which homepage `/` serves this visitor (lib/home-preview.ts). This probe is
  // the one place every page already asks who is looking, so it keeps the
  // answer current: set when they join the early audience, cleared when they
  // leave it or sign out. Not httpOnly: the homepage's own switch reads it.
  const update = homeCookieUpdate(me, (await cookies()).get(HOME_COOKIE)?.value);
  if (update === null) {
    res.cookies.delete(HOME_COOKIE);
  } else if (update !== undefined) {
    res.cookies.set(HOME_COOKIE, update, {
      path: "/",
      maxAge: HOME_COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return res;
}
