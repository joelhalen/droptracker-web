"use client";

/**
 * An NPC's page body: loot totals, its wiki drop table with the latest
 * receiver per item, top players, recent drops and the personal-best boards.
 *
 * Shared by the site's `/npcs/[npcId]` and the Discord Activity's NPC view.
 * Every link in it is an EntityLink/ExternalLink, so it needs no props to
 * behave inside the Activity; the site passes its "← All bosses" link through
 * `nav`.
 */
import type { NpcDetail, NpcDropTable, PbBossBoard } from "@droptracker/api-types";
import { RecentDropsList, TopPlayersList } from "@/components/entity-activity";
import { ExternalLink } from "@/components/entity-link";
import { NpcDropTableCard } from "@/components/npc-drop-table";
import { PbBoards } from "@/components/pb-boards";
import { Card, StatTile } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/players";

export function NpcProfile({
  npc,
  dropTable,
  pbBoard,
  nav,
}: {
  npc: NpcDetail;
  dropTable: NpcDropTable | null;
  pbBoard: PbBossBoard | null;
  nav?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="space-y-6">
      <header>
        {nav}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <img
            src={npc.icon_url}
            alt=""
            className="size-14 shrink-0 rounded object-contain"
            loading="lazy"
          />
          <div className="min-w-0 flex-1">
            <h1 className="text-osrs-gold truncate text-2xl font-bold">{npc.name}</h1>
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t("Loot, drop table & personal bests")} ·{" "}
              <ExternalLink href={npc.wiki_url} className="text-osrs-gold-bright hover:underline">
                OSRS Wiki ↗
              </ExternalLink>
            </p>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={t("Total looted")} value={npc.lifetime.loot.value_formatted} hint={t("all time")} />
        <StatTile
          label={t("Tracked drops")}
          value={npc.lifetime.drop_count.toLocaleString()}
          hint={t("all time")}
        />
        <StatTile
          label={t("Players looting")}
          value={npc.lifetime.unique_players.toLocaleString()}
          hint={t("all time")}
        />
        <StatTile
          label={t("This month")}
          value={npc.month.loot.value_formatted}
          hint={t("{drops} drops · {players} players", {
            drops: npc.month.drop_count.toLocaleString(),
            players: npc.month.unique_players.toLocaleString(),
          })}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          {dropTable && <NpcDropTableCard table={dropTable} />}
        </div>
        <div className="min-w-0 space-y-6">
          <Card>
            <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Top players")}</h2>
            <TopPlayersList rows={npc.top_players} />
          </Card>
          <Card>
            <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Recent drops")}</h2>
            <RecentDropsList
              rows={npc.recent_drops.map((d) => ({
                drop_id: d.drop_id,
                player_id: d.player_id,
                player_name: d.player_name,
                value: d.value,
                quantity: d.quantity,
                ts: d.ts,
                context_id: d.item_id,
                context_name: d.item_name,
                context_href: "items" as const,
                icon_url: d.icon_url,
              }))}
            />
          </Card>
        </div>
      </div>

      {pbBoard && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-osrs-gold text-lg font-semibold">{t("Personal bests")}</h2>
            <span className="text-osrs-parchment-dark/60 text-xs">
              {t("{players} ranked players · {times} recorded times", {
                players: pbBoard.player_count.toLocaleString(),
                times: pbBoard.entry_count.toLocaleString(),
              })}
            </span>
          </div>
          <PbBoards board={pbBoard} />
        </section>
      )}
    </div>
  );
}
