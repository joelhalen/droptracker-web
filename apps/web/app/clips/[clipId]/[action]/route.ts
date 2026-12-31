/**
 * Everything behind the clip page /clips/{id} (app/(site)/clips/[clipId]):
 *
 *   /clips/{id}/viewer   the 3D viewer, shown in a frame on that page
 *                        (scripts/replay-lab/page/index.html)
 *   /clips/{id}/poster   the preview picture
 *   /clips/{id}/open     POST: prepare the clip; repeated until it is ready
 *   /clips/{id}/bundle   the playable clip, from the Web API
 *   /clips/{id}/video    whether there is an MP4; POST: have our server make one
 *   /clips/{id}/mp4      the MP4 itself
 *
 * The viewer's own code is at /clips/app/{file}. The Web API checks the owner
 * on every clip request; nothing about a clip is decided here.
 */
import { NextResponse, type NextRequest } from "next/server";
import { PLAYER_CLIP_ID } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { CLIP_PRIVATE, plain, viewerFile } from "@/lib/clip-files";
import { mayAskForClips } from "@/lib/clip-viewer";
import { credentials } from "@/lib/api/_client";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

const FILES: Record<string, { path: string; type: string; cache?: string }> = {
  bundle: { path: "bundle", type: "application/gzip" },
  mp4: { path: "video/file", type: "video/mp4" },
  // Never changes, and the clips page shows dozens. Only in the owner's browser.
  poster: { path: "poster", type: "image/jpeg", cache: "private, max-age=86400" },
};
type Context = { params: Promise<{ clipId: string; action: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const { clipId, action } = await params;
  if (!PLAYER_CLIP_ID.test(clipId)) return plain("Not found", 404);
  if (action === "viewer") return (await mayAskForClips()) ? viewerFile([]) : plain("Sign in", 401);
  if (action === "video") return answer(() => api.getMyClipVideo(clipId));
  const wanted = Object.hasOwn(FILES, action) ? FILES[action] : undefined;
  if (!wanted) return plain("Not found", 404);

  let upstream: Response;
  try {
    upstream = await fetch(`${env.webApiInternalUrl}/api/v1/me/clips/${clipId}/${wanted.path}`, {
      headers: { ...(await credentials()) },
      cache: "no-store",
      signal: req.signal,
    });
  } catch {
    return plain("Unavailable", 502);
  }
  if (!upstream.ok || !upstream.body) return plain("Not available", upstream.status);
  const headers = new Headers({
    ...CLIP_PRIVATE,
    ...(wanted.cache ? { "Cache-Control": wanted.cache } : {}),
    "Content-Type": wanted.type,
    "X-Content-Type-Options": "nosniff",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}

export async function POST(_req: NextRequest, { params }: Context) {
  const { clipId, action } = await params;
  if (!PLAYER_CLIP_ID.test(clipId)) return plain("Not found", 404);
  if (action === "open") return answer(() => api.openMyClip(clipId));
  if (action === "video") return answer(() => api.makeMyClipVideo(clipId));
  return plain("Not found", 404);
}

async function answer(ask: () => Promise<object>) {
  try {
    return NextResponse.json(await ask(), { headers: CLIP_PRIVATE });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return NextResponse.json({ error: err.message }, { status: err.status, headers: CLIP_PRIVATE });
  }
}
