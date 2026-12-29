import type { Metadata, Route } from "next";
import Link from "next/link";
import { CLIP_VIDEO_REASON, ClipsOverview } from "@/components/admin/clips-overview";
import { LocalTime } from "@/components/local-time";
import { EmptyState } from "@/components/ui";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";
import { formatBytes } from "@/lib/format";
import { clipLength, clipTitle } from "@/lib/player-clips";

export const metadata: Metadata = { title: "Player clips · Admin" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ player?: string; page?: string }>;

export default async function AdminClipsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireSuperadmin("/admin/clips");
  const params = await searchParams;
  const player = (params.player ?? "").trim();
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);
  const [overview, list] = await Promise.all([
    api.adminClipsOverview(),
    api.adminClips({ player, page }),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / list.limit));
  const pageHref = (n: number) =>
    `/admin/clips?${new URLSearchParams({ ...(player ? { player } : {}), page: String(n) })}#clips` as Route;

  return (
    <div className="space-y-8">
      <p className="text-osrs-parchment-dark/70 text-sm">
        Clips uploaded by the plugin&apos;s recorder. Players only see their own. Watching one here
        leaves out nearby players&apos; names, and is written to the audit log.
      </p>

      <ClipsOverview data={overview} />

      <section id="clips" className="scroll-mt-20">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-osrs-gold text-lg font-bold">
            All clips{" "}
            <span className="text-osrs-parchment-dark/60 text-sm font-normal tabular-nums">
              {list.total.toLocaleString("en-US")}
            </span>
          </h2>
          <form action="/admin/clips" className="flex items-center gap-2">
            <input
              name="player"
              defaultValue={player}
              placeholder="Player name"
              aria-label="Player name"
              className="border-osrs-bronze/40 bg-osrs-brown-dark/60 w-44 rounded border px-3 py-1.5 text-sm"
            />
            <button
              type="submit"
              className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-sm font-medium"
            >
              Search
            </button>
          </form>
        </div>

        {list.clips.length === 0 ? (
          <EmptyState title={player ? `No clips from players called ${player}…` : "No clips yet"} />
        ) : (
          <ul className="divide-osrs-bronze/20 divide-y">
            {list.clips.map((c) => {
              const title = clipTitle(c) ?? "Recorded clip";
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="text-osrs-parchment truncate font-medium" title={title}>
                      {title}
                    </p>
                    <p className="text-osrs-parchment-dark/70 text-xs tabular-nums">
                      <Link
                        href={`/players/${c.player_id}`}
                        className="text-osrs-gold-bright hover:underline"
                      >
                        {c.player_name ?? `Player ${c.player_id}`}
                      </Link>{" "}
                      · <LocalTime unix={Math.floor(Date.parse(c.created_at) / 1000)} /> ·{" "}
                      {clipLength(c.seconds)} · {formatBytes(c.bytes)}
                      {c.custom && " · made by hand"}
                      {c.state === "failed" && (
                        <span className="text-osrs-red"> · cannot be played</span>
                      )}
                    </p>
                    {c.videos.map((v) => (
                      <p key={v.reason + v.status} className="text-osrs-parchment-dark/60 text-xs">
                        Video ({CLIP_VIDEO_REASON[v.reason]}): {v.status}
                        {v.error && `, ${v.error}`}
                      </p>
                    ))}
                  </div>
                  {/* A plain link: the viewer is a page of its own, outside the app router. */}
                  <a
                    href={`/clips/${c.id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Watch ${title}`}
                    className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-sm font-medium"
                  >
                    Watch
                  </a>
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 && (
          <nav
            aria-label="Pages of clips"
            className="text-osrs-parchment-dark/70 mt-4 flex items-center justify-center gap-4 text-sm"
          >
            {page > 1 && (
              <Link href={pageHref(page - 1)} className="text-osrs-gold-bright hover:underline">
                ← Newer
              </Link>
            )}
            <span className="tabular-nums">
              Page {page} of {pages}
            </span>
            {page < pages && (
              <Link href={pageHref(page + 1)} className="text-osrs-gold-bright hover:underline">
                Older →
              </Link>
            )}
          </nav>
        )}
      </section>
    </div>
  );
}
