/**
 * Site-admin-only replay demo (see lib/replay-lab.ts). The check runs for every
 * file, not just the page. Everyone else gets a plain 404, and nothing here may
 * be cached by Cloudflare or it would reach visitors who skipped the check.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  MAX_CLIP_BYTES,
  REPLAY_LAB_DIR,
  replayLabClips,
  replayLabFile,
  replayLabKeyOk,
  replayLabStore,
} from "@/lib/replay-lab";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

export async function GET(_req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  const user = await getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/api/auth/login?redirect=%2Freplay-lab", env.siteUrl), {
      status: 302,
      headers: PRIVATE,
    });
  }
  const segments = (await params).file;
  if (user.is_superadmin && segments?.join("/") === "clips")
    return NextResponse.json(await replayLabClips(), { headers: PRIVATE });
  const file = user.is_superadmin ? replayLabFile(segments) : null;
  if (!file) return notFound();
  try {
    const full = path.join(REPLAY_LAB_DIR, file.name);
    const { size } = await stat(full);
    return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, {
      headers: {
        ...PRIVATE,
        "Content-Type": file.type,
        "Content-Length": String(size),
        "X-Content-Type-Options": "nosniff",
        ...(file.type === "application/zip"
          ? { "Content-Disposition": 'attachment; filename="droptracker-replay-test.zip"' }
          : {}),
      },
    });
  } catch {
    console.error(`[replay-lab] missing file ${file.name}`);
    return notFound();
  }
}

/** A clip from the test build of the plugin. Authorised by the build's key, not a login. */
export async function POST(req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  if ((await params).file?.length || !(await replayLabKeyOk(req.headers.get("authorization")))) return notFound();
  if (!(Number(req.headers.get("content-length")) <= MAX_CLIP_BYTES))
    return new Response("Too large", { status: 413, headers: PRIVATE });
  const stored = await replayLabStore(new Uint8Array(await req.arrayBuffer()));
  return typeof stored === "string"
    ? NextResponse.json({ id: stored }, { status: 201, headers: PRIVATE })
    : new Response("Not accepted", { status: stored, headers: PRIVATE });
}
