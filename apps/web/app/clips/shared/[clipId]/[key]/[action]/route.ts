/**
 * A clip opened from the link in a Discord post (/clips/shared/{id}/{key}, the
 * page in app/(site)/clips/shared). No sign-in: the key is the permission, and
 * the Web API checks it on every request. It opens the version without other
 * players' names and chat, and nothing else of the account.
 *
 *   .../viewer   the 3D viewer, shown in a frame on that page
 *   .../open     POST: prepare the clip; repeated until it is ready
 *   .../bundle   the playable clip
 *
 * The viewer's own code is at .../app/{file}.
 */
import { NextResponse, type NextRequest } from "next/server";
import { api, ApiError } from "@/lib/api";
import { CLIP_PRIVATE, plain, viewerFile } from "@/lib/clip-files";
import { sharedLink } from "@/lib/clip-viewer";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ clipId: string; key: string; action: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  const { clipId, key, action } = await params;
  if (!sharedLink(clipId, key)) return plain("Not found", 404);
  if (action === "viewer") return (await api.sharedClip(clipId, key).catch(() => null)) ? viewerFile([]) : plain("Not found", 404);
  if (action !== "bundle") return plain("Not found", 404);

  let upstream: Response;
  try {
    upstream = await fetch(`${env.webApiInternalUrl}/api/v1/clips/shared/${clipId}/${key}/bundle`, {
      cache: "no-store",
      signal: req.signal,
    });
  } catch {
    return plain("Unavailable", 502);
  }
  if (!upstream.ok || !upstream.body) return plain("Not available", upstream.status);
  const headers = new Headers({
    ...CLIP_PRIVATE,
    "Content-Type": "application/gzip",
    "X-Content-Type-Options": "nosniff",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}

export async function POST(_req: NextRequest, { params }: Context) {
  const { clipId, key, action } = await params;
  if (action !== "open" || !sharedLink(clipId, key)) return plain("Not found", 404);
  try {
    return NextResponse.json(await api.openSharedClip(clipId, key), { headers: CLIP_PRIVATE });
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    return NextResponse.json({ error: err.message }, { status: err.status, headers: CLIP_PRIVATE });
  }
}
