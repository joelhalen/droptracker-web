"use server";

import { api, ApiError } from "@/lib/api";
import { WRAPPED_MEDIA_KINDS, type WrappedMedia, type WrappedMediaKind } from "@/lib/wrapped";

/**
 * Wrapped media (disc web_api/routes/wrapped.py). Results, not throws: a
 * thrown Server Action error is redacted in production, and the backend's
 * wording ("That's plenty for today...") is what the person needs to read.
 */
type MediaResult = { ok: true; media: WrappedMedia["media"] } | { ok: false; message: string };

export async function requestWrappedMedia(
  year: number,
  playerId: number,
  kind: WrappedMediaKind,
): Promise<MediaResult> {
  if (!WRAPPED_MEDIA_KINDS.includes(kind)) return { ok: false, message: "Unknown kind" };
  try {
    return { ok: true, media: await api.requestWrappedMedia(year, playerId, kind) };
  } catch (err) {
    if (err instanceof ApiError && err.message) return { ok: false, message: err.message };
    return { ok: false, message: "Something went wrong. Try again in a minute." };
  }
}

export async function refreshWrappedMedia(year: number, playerId: number): Promise<MediaResult> {
  const out = await api.wrappedMedia(year, playerId);
  return out ? { ok: true, media: out.media } : { ok: false, message: "Not available" };
}
