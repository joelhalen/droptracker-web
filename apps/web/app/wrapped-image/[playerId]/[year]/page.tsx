import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { env } from "@/lib/env";
import { WrappedStory } from "@/components/wrapped/wrapped-story";
import { captureAllowed } from "@/lib/wrapped-capture";

/**
 * Chrome-less capture page for Wrapped media: the still cards, the GIF and
 * the video (disc services/wrapped_media.py, tools/wrapped-renderer).
 *
 * Mounts the SAME story component the website plays, in capture mode: nothing
 * moves until the renderer calls `window.__wrappedSeek(slide, ms)`, then it
 * screenshots the frame. Gated by `?k=` (BOARD_IMAGE_TOKEN) for renderers on
 * this box, or by `?exp=&sig=` for the video renderer on another machine: an
 * expiring HMAC of this one story, minted by the API when it hands out a
 * render job, so the token itself never leaves the box. Either way the API is
 * called with the token server-side, so previews render before Wrapped is
 * public.
 *
 * `?w=` sets the frame width in CSS px (default 540: a 540x960 frame). Every
 * size inside the story is relative to the width, so a 1080 capture is the
 * same picture at twice the resolution.
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ playerId: string; year: string }>;
type Search = Promise<{ k?: string; w?: string; slide?: string; exp?: string; sig?: string }>;

export default async function WrappedImagePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { playerId, year } = await params;
  const q = await searchParams;
  const { w, slide } = q;
  const token = env.boardImageToken;
  const pid = Number(playerId);
  const y = Number(year);
  if (!Number.isInteger(pid) || !Number.isInteger(y)) notFound();
  if (!token || !captureAllowed(token, q, pid, y, Math.floor(Date.now() / 1000))) notFound();

  const wrapped = await api.wrapped(y, pid, { internalToken: token });
  if (!wrapped) notFound();

  const requested = Number(w);
  const width = Number.isFinite(requested) && requested >= 270 && requested <= 2160 ? requested : 540;
  const start = Number(slide);

  return (
    <>
      <style>{`body{min-height:0!important;margin:0;background:#000}`}</style>
      <WrappedStory
        wrapped={wrapped}
        mode="capture"
        width={width}
        initialSlide={Number.isInteger(start) && start >= 0 ? start : 0}
      />
    </>
  );
}
