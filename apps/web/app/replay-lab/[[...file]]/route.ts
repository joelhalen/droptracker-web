/**
 * Replay test page for Bug Testers and site admins (see lib/replay-lab.ts).
 * The check runs for every file, not just the page, except under render/,
 * which is for the render workers and asks for their key. A tester gets only the
 * clips from their own accounts. Everyone else gets a plain 404, and nothing
 * here may be cached by Cloudflare or it would reach visitors who skipped the
 * check.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import type { Me } from "@droptracker/api-types";
import { ApiError } from "@/lib/api";
import { apiGet } from "@/lib/api/_client";
import { getUser } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  MAX_CLIP_BYTES,
  MAX_VIDEO_BYTES,
  REPLAY_LAB_DIR,
  replayLabClipId,
  replayLabClips,
  replayLabFile,
  replayLabKeyOk,
  replayLabMayOpen,
  replayLabRenderFile,
  replayLabRenderKeyOk,
  replayLabRenderNext,
  replayLabRenderStore,
  replayLabStore,
  type ReplayLabViewer,
} from "@/lib/replay-lab";

export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const notFound = () => new Response("Not found", { status: 404, headers: PRIVATE });

const redirectTo = (to: string) =>
  NextResponse.redirect(new URL(to, env.siteUrl), { status: 302, headers: PRIVATE });

/**
 * The page asks for its clip list every few seconds, and each file is checked
 * too, so a tester's answer is kept for a minute. Only a clear yes or no from
 * the Web API is kept. Taking the badge away takes effect within that minute.
 */
const TESTER_TTL_MS = 60_000;
const testers = new Map<number, { yes: boolean; until: number }>();

/** The test build download has the same rule: an active Bug Tester badge, or a developer. */
async function isTester(userId: number): Promise<boolean> {
  const now = Date.now();
  const kept = testers.get(userId);
  if (kept && kept.until > now) return kept.yes;
  let yes: boolean;
  try {
    await apiGet("/tester-builds", { authed: true });
    yes = true;
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 403)) return false;
    yes = false;
  }
  if (testers.size > 5000) testers.clear();
  testers.set(userId, { yes, until: now + TESTER_TTL_MS });
  return yes;
}

async function viewerFor(user: Me): Promise<ReplayLabViewer | null> {
  if (user.is_superadmin) return { all: true };
  if (!(await isTester(user.user_id))) return null;
  return { all: false, names: user.players.map((p) => p.name) };
}

async function send(file: { name: string; type: string }) {
  try {
    const full = path.join(REPLAY_LAB_DIR, file.name);
    const { size } = await stat(full);
    return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, {
      headers: {
        ...PRIVATE,
        "Content-Type": file.type,
        "Content-Length": String(size),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    // A clip's video may simply not be made yet.
    if (!file.name.endsWith(".mp4")) console.error(`[replay-lab] missing file ${file.name}`);
    return notFound();
  }
}

/**
 * For the render workers, which have a key instead of a login:
 *   GET  render/next   the next clip to make a video of (204 when there is none)
 *   GET  render/{id}   that clip
 *   POST render/{id}   its video
 */
async function renderGet(req: Request, segments: string[]) {
  if (segments.length !== 2 || !(await replayLabRenderKeyOk(req.headers.get("authorization")))) return notFound();
  if (segments[1] === "next") {
    const job = await replayLabRenderNext();
    return job ? NextResponse.json(job, { headers: PRIVATE }) : new Response(null, { status: 204, headers: PRIVATE });
  }
  const file = replayLabRenderFile(segments[1]!);
  return file ? send(file) : notFound();
}

export async function GET(req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  const segments = (await params).file;
  if (segments?.[0] === "render") return renderGet(req, segments);
  const user = await getUser();
  if (!user) return redirectTo("/api/auth/login?redirect=%2Freplay-lab");
  const viewer = await viewerFor(user);
  // The bug testing page explains who this is for and how to join.
  if (!viewer) return segments?.length ? notFound() : redirectTo("/bug-testing");
  if (segments?.join("/") === "clips")
    return NextResponse.json(await replayLabClips(REPLAY_LAB_DIR, viewer), { headers: PRIVATE });
  const clipId = replayLabClipId(segments);
  const file = clipId && !(await replayLabMayOpen(viewer, clipId)) ? null : replayLabFile(segments);
  return file ? send(file) : notFound();
}

/** A clip from the test build of the plugin. Authorised by the build's key, not a login. */
export async function POST(req: Request, { params }: { params: Promise<{ file?: string[] }> }) {
  const segments = (await params).file;
  if (segments?.length === 2 && segments[0] === "render") {
    if (!(await replayLabRenderKeyOk(req.headers.get("authorization")))) return notFound();
    if (!(Number(req.headers.get("content-length")) <= MAX_VIDEO_BYTES))
      return new Response("Too large", { status: 413, headers: PRIVATE });
    const kept = await replayLabRenderStore(segments[1]!, new Uint8Array(await req.arrayBuffer()));
    return kept === true
      ? new Response(null, { status: 204, headers: PRIVATE })
      : new Response("Not accepted", { status: kept, headers: PRIVATE });
  }
  if (segments?.length || !(await replayLabKeyOk(req.headers.get("authorization")))) return notFound();
  if (!(Number(req.headers.get("content-length")) <= MAX_CLIP_BYTES))
    return new Response("Too large", { status: 413, headers: PRIVATE });
  const stored = await replayLabStore(new Uint8Array(await req.arrayBuffer()));
  return typeof stored === "string"
    ? NextResponse.json({ id: stored }, { status: 201, headers: PRIVATE })
    : new Response("Not accepted", { status: stored, headers: PRIVATE });
}
