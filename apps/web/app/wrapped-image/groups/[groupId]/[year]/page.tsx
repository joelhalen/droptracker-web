import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { env } from "@/lib/env";
import { WrappedStory } from "@/components/wrapped/wrapped-story";
import { captureAllowed } from "@/lib/wrapped-capture";

/**
 * Chrome-less capture page for a clan's Wrapped: the clan twin of
 * app/wrapped-image/[playerId]/[year]. Same gate (`?k=` on the box, or an
 * expiring `?exp=&sig=` signed for subject `g{groupId}`), same capture clock,
 * same `?w=` frame width.
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = Promise<{ groupId: string; year: string }>;
type Search = Promise<{ k?: string; w?: string; slide?: string; exp?: string; sig?: string }>;

export default async function GroupWrappedImagePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { groupId, year } = await params;
  const q = await searchParams;
  const { w, slide } = q;
  const token = env.boardImageToken;
  const gid = Number(groupId);
  const y = Number(year);
  if (!Number.isInteger(gid) || !Number.isInteger(y)) notFound();
  if (!token || !captureAllowed(token, q, `g${gid}`, y, Math.floor(Date.now() / 1000))) notFound();

  const wrapped = await api.groupWrapped(y, gid, { internalToken: token });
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
