import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { REPLAY_LAB_DIR, replayLabFile } from "@/lib/replay-lab";

/** Shared by the clip routes. The viewer and its code live on disk, outside this repo. */
export const CLIP_PRIVATE = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export const plain = (text: string, status: number) =>
  new Response(text, { status, headers: CLIP_PRIVATE });

/** One of the viewer's files; no segments means its page. */
export async function viewerFile(segments: string[]) {
  const file = replayLabFile(segments)!;
  try {
    const full = path.join(REPLAY_LAB_DIR, file.name);
    const { size } = await stat(full);
    return new Response(Readable.toWeb(createReadStream(full)) as ReadableStream, {
      headers: {
        ...CLIP_PRIVATE,
        "Content-Type": file.type,
        "Content-Length": String(size),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    console.error(`[clips] missing file ${file.name}`);
    return plain("Not found", 404);
  }
}
