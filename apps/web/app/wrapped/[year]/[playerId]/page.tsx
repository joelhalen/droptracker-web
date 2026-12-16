import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { WrappedStoryPage } from "./story-page";

/**
 * One player's Wrapped story. Before launch the API answers only staff (and
 * the render token), so everyone else gets the same 404 a player without a
 * story gets. Never cached here: before launch the answer depends on who is
 * asking.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ year: string; playerId: string }>;

export default async function WrappedPlayerPage({ params }: { params: Params }) {
  const { year, playerId } = await params;
  const y = Number(year);
  const pid = Number(playerId);
  if (!Number.isInteger(y) || !Number.isInteger(pid)) notFound();
  const wrapped = await api.wrapped(y, pid);
  if (!wrapped) notFound();
  const media = await api.wrappedMedia(y, pid);
  return <WrappedStoryPage wrapped={wrapped} media={media} />;
}
