import type { Route } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatGp } from "@/lib/format";
import { getT } from "@/lib/i18n/server";

/** The Wrapped year a page should point at, or null outside the season.
 *  December shows the year that is ending; January and February still show it. */
export function wrappedSeasonYear(now = new Date()): number | null {
  const month = now.getUTCMonth(); // 0 = January
  if (month === 11) return now.getUTCFullYear();
  if (month <= 1) return now.getUTCFullYear() - 1;
  return null;
}

/** "Their 2026 Wrapped" link on a player profile or a clan page. Renders
 *  nothing when there is no stored story, outside the season, or before the
 *  year is public. Sits outside the page-layout system so every profile gets
 *  it, whatever its design. */
export async function WrappedProfileBanner({ kind, id }: { kind: "players" | "groups"; id: number }) {
  const year = wrappedSeasonYear();
  if (year == null) return null;
  const teaser = await api.wrappedTeaser(year, kind, id);
  if (!teaser) return null;
  const t = await getT();

  const href = (kind === "players" ? `/wrapped/${year}/${id}` : `/wrapped/${year}/groups/${id}`) as Route;
  const name = teaser.name ?? "";
  // "Realists' 2026 Wrapped", not "Realists's".
  const title = /s$/i.test(name)
    ? t("{name}' {year} Wrapped", { name, year })
    : t("{name}'s {year} Wrapped", { name, year });
  const line = teaser.total_loot
    ? kind === "players"
      ? t("{gp} GP looted this year on The DropTracker.", { gp: formatGp(teaser.total_loot) })
      : t("{gp} GP looted together this year on The DropTracker.", { gp: formatGp(teaser.total_loot) })
    : null;

  return (
    <section className="border-osrs-gold/40 bg-osrs-gold/5 mb-4 flex items-center gap-4 rounded border p-3 sm:p-4">
      {teaser.gif_url ? (
        // A short animated teaser rendered for the story; no layout shift, fixed box.
        <img
          src={teaser.gif_url}
          alt=""
          width={54}
          height={96}
          loading="lazy"
          className="hidden h-24 w-[54px] shrink-0 rounded object-cover sm:block"
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <h2 className="text-osrs-gold truncate text-base font-semibold sm:text-lg">{title}</h2>
        {line ? <p className="text-osrs-parchment-dark/80 text-sm">{line}</p> : null}
        {teaser.persona ? (
          <p className="text-osrs-parchment-dark/70 text-sm">{t("This year: {persona}", { persona: teaser.persona })}</p>
        ) : null}
      </div>
      <Link
        href={href}
        className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold-bright shrink-0 rounded px-3 py-2 text-sm font-semibold"
      >
        {t("View Wrapped")}
      </Link>
    </section>
  );
}
