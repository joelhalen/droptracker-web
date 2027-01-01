import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CLIP_SHARE_KEY, PLAYER_CLIP_ID, type ClipLibrary } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { hasSessionCookie } from "@/lib/api/_client";
import { CLIPS_COOKIE } from "@/lib/env";

/** Signed in, or here through a link from the plugin. Only whether there is
 *  something to show the Web API: that decides what it opens. */
export async function mayAskForClips(): Promise<boolean> {
  return (await hasSessionCookie()) || (await cookies()).has(CLIPS_COOKIE);
}

/** The visitor's clips, or null if they are neither signed in nor linked. */
export async function clipLibrary(): Promise<ClipLibrary | null> {
  if (!(await mayAskForClips())) return null;
  return api.myClipLibrary().catch((err) => {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  });
}

/** Whether an address has the shape of a link from a Discord post. The Web API decides if it works. */
export const sharedLink = (clipId: string, key: string) =>
  PLAYER_CLIP_ID.test(clipId) && CLIP_SHARE_KEY.test(key);

export function signInFor(path: string): never {
  redirect(`/api/auth/login?redirect=${encodeURIComponent(path)}`);
}
