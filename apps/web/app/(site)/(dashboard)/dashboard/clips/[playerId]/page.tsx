import type { Route } from "next";
import { redirect } from "next/navigation";

/** Where one account's clips used to be listed. They are all at /clips now. */
export default async function OldPlayerClipsPage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  const { playerId } = await params;
  redirect((/^\d+$/.test(playerId) ? `/clips?account=${playerId}` : "/clips") as Route);
}
