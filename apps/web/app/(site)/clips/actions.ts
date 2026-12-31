"use server";

import { revalidatePath } from "next/cache";
import { PLAYER_CLIP_ID } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";

/** Server Action: delete one of the caller's own clips for good. */
export async function deleteClip(clipId: string) {
  if (!PLAYER_CLIP_ID.test(clipId)) throw new Error("Not a clip.");
  try {
    await api.deleteMyClip(clipId);
  } catch (err) {
    // Already gone (another tab, or made room for a newer one).
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  revalidatePath("/clips");
  revalidatePath("/dashboard");
}
