/** The viewer's code for a clip opened from a Discord post's link. Like
 *  /clips/app/{file} it is not for everyone: only with a link that works. */
import type { NextRequest } from "next/server";
import { api } from "@/lib/api";
import { plain, viewerFile } from "@/lib/clip-files";
import { sharedLink } from "@/lib/clip-viewer";

export const dynamic = "force-dynamic";

const APP = ["viewer", "runtime", "mp4", "wasm"];
type Context = { params: Promise<{ clipId: string; key: string; file: string }> };

export async function GET(_req: NextRequest, { params }: Context) {
  const { clipId, key, file } = await params;
  if (!APP.includes(file) || !sharedLink(clipId, key)) return plain("Not found", 404);
  return (await api.sharedClip(clipId, key).catch(() => null)) ? viewerFile([file]) : plain("Not found", 404);
}
