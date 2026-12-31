import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PLAYER_CLIP_ID } from "@droptracker/api-types";
import { ClipCard } from "@/components/clips/clip-card";
import { ClipPlayer } from "@/components/clips/clip-player";
import { DeleteClipButton } from "@/components/clips/delete-clip-button";
import { LocalTime } from "@/components/local-time";
import { api, ApiError } from "@/lib/api";
import { clipLibrary, signInFor } from "@/lib/clip-viewer";
import { getT } from "@/lib/i18n/server";
import { clipLength, clipsAround, clipTitle, clipUnix } from "@/lib/player-clips";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Your clip"), robots: { index: false } };
}

/** Watching one clip. The viewer is a page of its own (./viewer), in a frame:
 *  it is shared with the replay lab and the machines that make videos. */
export default async function ClipPage({ params }: { params: Promise<{ clipId: string }> }) {
  const { clipId } = await params;
  if (!PLAYER_CLIP_ID.test(clipId)) notFound();
  const [t, library] = await Promise.all([getT(), clipLibrary()]);
  if (!library) signInFor(`/clips/${clipId}`);
  const clip = await api.myClip(clipId).catch((err) => {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  });
  // Site staff may watch a clip that is not theirs; it is then not in the library.
  const mine = library.clips.find((c) => c.id === clipId);
  const { newer, older, more } = clipsAround(library.clips, clipId);
  const names = new Map(library.accounts.map((a) => [a.player_id, a.player_name]));
  const step = "text-osrs-gold-bright hover:underline";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        <Link href="/clips" className={step}>
          {t("← My clips")}
        </Link>
        <nav aria-label={t("Other clips")} className="flex gap-5">
          {newer && (
            <Link href={`/clips/${newer.id}` as Route} className={step}>
              {t("← Newer")}
            </Link>
          )}
          {older && (
            <Link href={`/clips/${older.id}` as Route} className={step}>
              {t("Older →")}
            </Link>
          )}
        </nav>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-osrs-gold text-2xl font-bold break-words">
            {clipTitle(clip) ?? t("Recorded clip")}
          </h1>
          <p className="text-osrs-parchment-dark/70 mt-1 text-sm tabular-nums">
            {names.has(clip.player_id) && <>{names.get(clip.player_id)} · </>}
            <LocalTime unix={clipUnix(clip)} /> · {clipLength(clip.seconds)}
          </p>
        </div>
        {mine?.can_delete && <DeleteClipButton clipId={clipId} />}
      </div>
      <ClipPlayer key={clipId} clipId={clipId} />
      {more.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-osrs-gold text-lg font-semibold">{t("More of your clips")}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {more.map((c) => (
              <ClipCard key={c.id} clip={c} account={names.get(c.player_id)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
