import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClipPlayer } from "@/components/clips/clip-player";
import { LocalTime } from "@/components/local-time";
import { api, ApiError } from "@/lib/api";
import { sharedLink } from "@/lib/clip-viewer";
import { getT } from "@/lib/i18n/server";
import { clipLength, clipTitle, clipUnix } from "@/lib/player-clips";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // The address is the permission: it must not travel on to other sites.
  return { title: t("Recorded clip"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** A clip opened from the link in a Discord post. Anyone with the link may
 *  watch this one clip, without other players' names and chat; nothing here
 *  leads to the rest of the account. */
export default async function SharedClipPage({ params }: { params: Promise<{ clipId: string; key: string }> }) {
  const { clipId, key } = await params;
  if (!sharedLink(clipId, key)) notFound();
  const [t, clip] = await Promise.all([
    getT(),
    api.sharedClip(clipId, key).catch((err) => {
      if (err instanceof ApiError && err.status === 404) notFound();
      throw err;
    }),
  ]);

  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <h1 className="text-osrs-gold text-2xl font-bold break-words">{clipTitle(clip) ?? t("Recorded clip")}</h1>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm tabular-nums">
          <LocalTime unix={clipUnix(clip)} /> · {clipLength(clip.seconds)} ·{" "}
          {t("Other players' names and chat are hidden.")}
        </p>
      </div>
      <ClipPlayer key={clipId} clipId={clipId} src={`/clips/shared/${clipId}/${key}/viewer`} />
    </div>
  );
}
