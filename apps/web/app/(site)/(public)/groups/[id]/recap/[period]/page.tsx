import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { resolveRef } from "@/lib/entity-ref";
import { RecapCard, formatPeriod } from "@/components/recap-card";
import { Card } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

/**
 * A clan's recap for one period — the permanent artifact a Discord post links
 * to. Deliberately never expires: each period keeps its own URL rather than
 * being replaced by the current one, which is the behaviour that made Steam
 * Replay's pinned-to-profile archive stick (and the absence of which is a
 * standing complaint about it deleting old years).
 *
 * Everything shown was frozen into `recap_snapshots` when the card was
 * generated, so this route is a single indexed row read — no aggregation, and
 * no risk of the numbers shifting under a link someone shared months ago.
 */
export const revalidate = 3600;

type Params = Promise<{ id: string; period: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id, period } = await params;
  const t = await getT();
  const ref = await resolveRef("group", id).catch(() => null);
  if (!ref || ref.ambiguous) return { title: t("Recap") };
  const recap = await api.recap("group", ref.id, period);
  if (!recap) return { title: t("Recap") };

  const name = recap.subject?.name ?? t("Clan");
  const title = t("{name} — {period} recap", { name, period: formatPeriod(period, t) });
  return {
    title,
    description: t("What {name} looted in {period}, tracked by DropTracker.", {
      name,
      period: formatPeriod(period, t),
    }),
    openGraph: { title, type: "article" },
  };
}

export default async function GroupRecapPage({ params }: { params: Params }) {
  const { id, period } = await params;
  const ref = await resolveRef("group", id).catch(() => null);
  if (!ref || ref.ambiguous) notFound();

  const [recap, index, design] = await Promise.all([
    api.recap("group", ref.id, period),
    api.recapIndex("group", ref.id),
    // Monthly cards only: a design is per month (or the clan default), and the
    // annual fold keeps its own fixed shape.
    period.length === 7 ? api.recapDesign(ref.id, period) : null,
  ]);
  if (!recap) notFound();

  // Newest first, and the current period dropped from its own switcher.
  const others = (index?.periods ?? []).filter((p) => p.period !== period).slice(0, 12);
  const t = await getT();

  return (
    <div className="mx-auto max-w-[1140px] px-4 py-8">
      {/* No <Card> wrapper: the poster carries its own frame, and nesting it in
          site chrome is what made this read as a web page rather than the image
          a Discord post links to. `fluid` scales the identical composition down
          to the container, so the page and the PNG are the same artifact. */}
      <RecapCard t={t} recap={recap} fluid design={design && design.source !== "builtin" ? design.design : null} />

      {others.length > 0 && (
        <Card className="mt-4">
          <h2 className="text-osrs-parchment/80 mb-3 text-sm font-semibold tracking-wide uppercase">
            {t("Other periods")}
          </h2>
          <div className="flex flex-wrap gap-2">
            {others.map((p) => (
              <Link
                key={p.period}
                href={`/groups/${ref.id}/recap/${p.period}` as Route}
                className="border-osrs-bronze/40 hover:border-osrs-gold text-osrs-parchment-dark hover:text-osrs-gold-bright rounded-lg border px-3 py-1.5 text-sm transition-colors"
              >
                {formatPeriod(p.period, t)}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="text-osrs-parchment-dark/50 mt-4 text-center text-xs">
        <Link href={`/groups/${ref.id}`} className="hover:text-osrs-gold-bright">
          {recap.subject?.name
            ? t("Back to {name}", { name: recap.subject.name })
            : t("Back to the clan")}
        </Link>
      </div>
    </div>
  );
}
