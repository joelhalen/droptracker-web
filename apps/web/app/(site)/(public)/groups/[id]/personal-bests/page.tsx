import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { resolveRef, resolveIdOrRedirect } from "@/lib/entity-ref";
import { PbBoards } from "@/components/pb-boards";
import { PbBossPicker } from "@/components/pb-boss-picker";
import { EmptyState } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

export const revalidate = 120;

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ boss?: string }>;

function parseId(raw: string | undefined): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const t = await getT();
  const ref = await resolveRef("group", (await params).id).catch(() => null);
  if (!ref || ref.ambiguous) return { title: t("Personal Bests") };
  const index = await api.pbBosses(ref.id);
  const name = index.group_name;
  return {
    title: name ? t("{name} — Personal Bests", { name }) : t("Personal Bests"),
    description: name
      ? t("The fastest kill times held by members of {name}, ranked per boss and team size.", { name })
      : undefined,
  };
}

export default async function GroupPersonalBestsPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const segment = (await params).id;
  const groupId = await resolveIdOrRedirect("group", "groups", segment);

  const index = await api.pbBosses(groupId);
  if (!index.group_name && index.bosses.length === 0) notFound();

  // Selected boss: honor ?boss= when it has ranked times for this group,
  // otherwise fall back to the group's most-contested board.
  const requested = parseId((await searchParams).boss);
  const selected =
    requested !== null && index.bosses.some((b) => b.npc_id === requested)
      ? requested
      : index.bosses[0]?.npc_id;

  const board = selected !== undefined ? await api.pbBoard(selected, groupId) : null;
  // Keep the caller's URL form (slug or id) in this page's own nav links.
  const base = `/groups/${segment}`;
  const basePath = `${base}/personal-bests`;
  const t = await getT();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link
            href={base as Route}
            className="text-osrs-parchment-dark/60 text-sm hover:text-osrs-gold-bright"
          >
            ← {index.group_name ?? t("Group")}
          </Link>
          <h1 className="text-osrs-gold mt-1 text-2xl font-bold">{t("Personal bests")}</h1>
          <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
            {t("Kill-time leaderboards among this clan's members, with each time's global standing.")}
          </p>
        </div>
        <Link
          href={(selected !== undefined ? `/npcs/${selected}` : "/personal-bests") as Route}
          className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-1.5 text-sm font-medium"
        >
          {t("Global boards →")}
        </Link>
      </div>

      {index.bosses.length === 0 || !board ? (
        <EmptyState
          title={t("No personal bests yet")}
          hint={t("Kill times appear here once members submit them with the RuneLite plugin.")}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <PbBossPicker bosses={index.bosses} selected={board.npc_id} basePath={basePath} />
            <img
              src={board.icon_url}
              alt=""
              className="size-9 shrink-0 rounded object-contain"
              loading="lazy"
            />
            <span className="text-osrs-parchment-dark/60 text-sm">
              {t.plural(board.player_count, "{n} member ranked", "{n} members ranked", {
                n: board.player_count.toLocaleString(),
              })}
            </span>
          </div>
          <PbBoards board={board} />
        </>
      )}
    </div>
  );
}
