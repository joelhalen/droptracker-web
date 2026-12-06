"use client";

/**
 * Stat blocks for the public group/player profile pages: ranked member lists,
 * most-farmed boss meters, and PB record showcases. Server components — all
 * motion is CSS (`stagger-children`, `bar-grow`, `record-glow` in globals.css)
 * so the sections animate on arrival without any client JS. Links and icons go
 * through EntityLink/EmbedImg, so the Discord Activity mounts these unchanged.
 */

import type { GroupRecord, GroupTopPlayer, TopBoss } from "@droptracker/api-types";

import { EntityHoverCard } from "@/components/entity-hover-card";
import { EmbedImg, EntityLink } from "@/components/entity-link";
import { Badge, Card, EntityChip, RankMedal } from "@/components/ui";
import { formatRelativeTime } from "@/lib/format";
import { useT } from "@/lib/i18n/areas/groups";

const IMG_BASE = "https://www.droptracker.io/img";
const NEW_RECORD_WINDOW_S = 7 * 24 * 3600;

/** Ranked members by monthly loot, with a relative meter per row. */
export function TopPlayersList({ players }: { players: GroupTopPlayer[] }) {
  const t = useT();
  const max = Math.max(...players.map((p) => p.loot.value), 1);
  return (
    <ol className="stagger-children divide-osrs-bronze/15 divide-y">
      {players.map((p) => (
        <li key={p.id} className="flex items-center gap-3 py-2.5">
          <RankMedal rank={p.rank} />
          <div className="min-w-0 flex-1">
            <EntityHoverCard
              kind="player"
              id={p.id}
              name={p.name}
              seed={{ rank: p.rank, loot: p.loot.value_formatted, periodLabel: t("this month") }}
              className="flex min-w-0"
            >
              <EntityChip
                entity={{ kind: "player", id: p.id, name: p.name }}
                name={p.name}
                size="sm"
                playerId={p.id}
              />
            </EntityHoverCard>
            <div className="bg-osrs-surface-3/60 mt-1.5 h-1 overflow-hidden rounded-full">
              <div
                className="bar-grow bg-osrs-gold/70 h-full rounded-full"
                style={{ width: `${Math.max(2, (p.loot.value / max) * 100)}%` }}
              />
            </div>
          </div>
          <span className="text-osrs-gold-bright text-sm font-semibold tabular-nums">
            {p.loot.value_formatted}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Most-farmed NPCs this month — icon, drop count, loot meter. */
export function BossActivityList({ bosses }: { bosses: TopBoss[] }) {
  const t = useT();
  const max = Math.max(...bosses.map((b) => b.loot.value), 1);
  return (
    <ul className="stagger-children space-y-3">
      {bosses.map((b) => (
        <li key={b.npc_id} className="flex items-center gap-3">
          {/* npcdb icons exist for tracked bosses; hide the img on 404 via alt="" + no border */}
          <EmbedImg
            src={`${IMG_BASE}/npcdb/${b.npc_id}.png`}
            alt=""
            className="size-9 shrink-0 rounded object-contain"
            loading="lazy"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <EntityLink
                kind="npc"
                id={b.npc_id}
                name={b.name}
                className="hover:text-osrs-gold-bright truncate text-sm font-medium transition-colors"
              >
                {b.name}
              </EntityLink>
              <span className="text-osrs-gold-bright shrink-0 text-sm font-semibold tabular-nums">
                {b.loot.value_formatted}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="bg-osrs-surface-3/60 h-1.5 flex-1 overflow-hidden rounded-full">
                <div
                  className="bar-grow bg-osrs-ember/70 h-full rounded-full"
                  style={{ width: `${Math.max(2, (b.loot.value / max) * 100)}%` }}
                />
              </div>
              <span className="text-osrs-parchment-dark/60 shrink-0 text-xs tabular-nums">
                {t.plural(b.drops, "{count} drop", "{count} drops", { count: b.drops.toLocaleString() })}
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Group records: the fastest kill per boss and who holds it. */
export function RecordsShowcase({ records }: { records: GroupRecord[] }) {
  const t = useT();
  const now = Math.floor(Date.now() / 1000);
  return (
    <div className="stagger-children grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {records.map((r) => {
        const isNew = r.date_ts > 0 && now - r.date_ts < NEW_RECORD_WINDOW_S;
        return (
          <Card
            key={r.npc_id}
            padding="p-4"
            className={`relative overflow-hidden ${isNew ? "record-glow" : ""}`}
          >
            {isNew && (
              <Badge variant="gold" className="absolute top-2 right-2">
                {t("New")}
              </Badge>
            )}
            <div className="flex items-center gap-2.5">
              <EmbedImg
                src={`${IMG_BASE}/npcdb/${r.npc_id}.png`}
                alt=""
                className="size-8 shrink-0 rounded object-contain"
                loading="lazy"
              />
              <EntityLink
                kind="npc"
                id={r.npc_id}
                name={r.boss}
                className="hover:text-osrs-gold-bright truncate text-sm font-medium transition-colors"
                title={r.boss}
              >
                {r.boss}
              </EntityLink>
            </div>
            <div className="text-osrs-gold-bright mt-2 font-mono text-xl font-bold tabular-nums">
              {r.time_display}
            </div>
            <div className="text-osrs-parchment-dark/70 mt-1 flex items-center justify-between gap-2 text-xs">
              <EntityHoverCard
                kind="player"
                id={r.holder.id}
                name={r.holder.name}
                className="min-w-0 truncate"
              >
                <EntityLink
                  kind="player"
                  id={r.holder.id}
                  name={r.holder.name}
                  className="hover:text-osrs-gold-bright truncate font-medium transition-colors"
                >
                  {r.holder.name}
                </EntityLink>
              </EntityHoverCard>
              <span className="shrink-0">{r.team_size}</span>
            </div>
            {r.date_ts > 0 && (
              <div className="text-osrs-parchment-dark/50 mt-1 text-xs">
                {formatRelativeTime(r.date_ts, t)}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
