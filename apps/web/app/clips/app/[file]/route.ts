/** The clip viewer's own code: /clips/app/{file}. It holds no one's data, but
 *  only for people who can have clips, so not for everyone. */
import type { NextRequest } from "next/server";
import { plain, viewerFile } from "@/lib/clip-files";
import { mayAskForClips } from "@/lib/clip-viewer";

export const dynamic = "force-dynamic";

const APP = ["viewer", "runtime", "mp4", "wasm"];

export async function GET(_req: NextRequest, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!APP.includes(file)) return plain("Not found", 404);
  return (await mayAskForClips()) ? viewerFile([file]) : plain("Sign in", 401);
}
