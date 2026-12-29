import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlayerClipList } from "@/components/player-clip-list";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Clips"), robots: { index: false } };
}

/** One linked account's recorder clips. Only its owner can load them. */
export default async function PlayerClipsPage({
  params,
}: {
  params: Promise<{ playerId: string }>;
}) {
  const { playerId } = await params;
  if (!/^\d+$/.test(playerId)) notFound();
  await requireUser(`/dashboard/clips/${playerId}`);
  const t = await getT();
  const data = await api.myPlayerClips(Number(playerId)).catch((err) => {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  });

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard" className="text-osrs-gold-bright text-sm hover:underline">
          {t("← My accounts")}
        </Link>
        <h1 className="text-osrs-gold mt-2 text-2xl font-bold">
          {t("{player}'s clips", { player: data.player_name })}
        </h1>
        <p className="text-osrs-parchment-dark/70 mt-1 max-w-2xl text-sm">
          {t(
            "Clips you recorded with the DropTracker plugin. Only you can see them, and other players' names are left out.",
          )}
        </p>
      </div>
      <PlayerClipList initial={data} />
    </div>
  );
}
