/**
 * Site-admin-only replay demo (see lib/replay-lab.ts). The check runs for every
 * file, not just the page. Everyone else gets a plain 404, and nothing here may
 * be cached by Cloudflare or it would reach visitors who skipped the check.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { REPLAY_LAB_DIR, replayLabFile } from "@/lib/replay-lab";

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
  const file = user.is_superadmin ? replayLabFile((await params).file) : null;
  if (!file) return notFound();
  try {
    const body = await readFile(path.join(REPLAY_LAB_DIR, file.name));
    return new Response(new Uint8Array(body), {
      headers: { ...PRIVATE, "Content-Type": file.type, "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    console.error(`[replay-lab] missing file ${file.name}`);
    return notFound();
  }
}
