import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { GroupWrappedStoryPage } from "./story-page";

/**
 * One clan's Wrapped story. Gated exactly like a player's: before launch the
 * API answers only staff (and the render token), everyone else gets a 404.
 * Never cached here, since before launch the answer depends on who is asking.
 */
export const dynamic = "force-dynamic";

type Params = Promise<{ year: string; groupId: string }>;

export default async function WrappedGroupPage({ params }: { params: Params }) {
  const { year, groupId } = await params;
  const y = Number(year);
  const gid = Number(groupId);
  if (!Number.isInteger(y) || !Number.isInteger(gid)) notFound();
  const wrapped = await api.groupWrapped(y, gid);
  if (!wrapped) notFound();
  return <GroupWrappedStoryPage wrapped={wrapped} />;
}
