/**
 * The "My clips" button in the RuneLite plugin opens /clips/link/{code}. The
 * code works once and for a few minutes. It is traded for a cookie that opens
 * that one game account's clips, on /clips pages only, without signing in.
 */
import { NextResponse, type NextRequest } from "next/server";
import { api, ApiError } from "@/lib/api";
import { CLIP_PRIVATE } from "@/lib/clip-files";
import { CLIPS_COOKIE, env } from "@/lib/env";

export const dynamic = "force-dynamic";

const go = (path: string) =>
  NextResponse.redirect(new URL(path, env.siteUrl), {
    status: 303,
    headers: { ...CLIP_PRIVATE, "Referrer-Policy": "no-referrer" },
  });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  try {
    const { token, max_age } = await api.openClipsLink((await params).code);
    const response = go("/clips");
    response.cookies.set(CLIPS_COOKIE, token, {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: "lax",
      path: "/clips",
      maxAge: max_age,
    });
    return response;
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
    return go("/clips?link=expired");
  }
}
