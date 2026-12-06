"use client";

import type { Submission } from "@droptracker/api-types";
import { formatRelativeTime } from "@/lib/format";
import { EntityHoverCard } from "@/components/entity-hover-card";
import { EmbedImg, EntityLink } from "@/components/entity-link";
import { Badge, EmptyState, type BadgeVariant } from "@/components/ui";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

const TYPE_META: Record<string, { label: string; tone: BadgeVariant }> = {
  drop: { label: msg("Drop"), tone: "gold" },
  clog: { label: msg("Collection log"), tone: "purple" },
  pb: { label: msg("Personal best"), tone: "sky" },
  ca: { label: msg("Combat achievement"), tone: "red" },
  pet: { label: msg("Pet"), tone: "ember" },
  level: { label: msg("Level"), tone: "green" },
  quest: { label: msg("Quest"), tone: "sky" },
};

/**
 * Detailed submission feed used on player and group profiles: item/NPC icon,
 * source NPC, relative time, and (group scope) who received it. Embed-safe:
 * the Discord Activity mounts it unchanged.
 */
export function SubmissionList({
  submissions,
  showPlayer = false,
  emptyTitle,
  emptyHint,
}: {
  submissions: Submission[];
  /** Show the receiving player's name/link — group-scope listings only. */
  showPlayer?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
}) {
  const t = useT();
  if (!submissions.length) {
    return (
      <EmptyState
        title={emptyTitle ?? t("No recent submissions")}
        hint={emptyHint ?? t("Tracked drops and achievements will appear here.")}
      />
    );
  }

  return (
    <ul className="divide-osrs-bronze/20 divide-y">
      {submissions.map((s) => (
        <li key={`${s.type}-${s.id}`} className="flex items-center gap-3 py-2.5 text-sm">
          {s.image_url ? (
            <EmbedImg src={s.image_url} alt="" className="size-8 shrink-0 object-contain" />
          ) : (
            <span className="bg-osrs-bronze/20 size-8 shrink-0 rounded" aria-hidden />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Badge variant={TYPE_META[s.type]?.tone ?? "neutral"}>
                {t(TYPE_META[s.type]?.label ?? s.type)}
              </Badge>
              {s.item_id ? (
                <EntityLink
                  kind="item"
                  id={s.item_id}
                  name={s.label}
                  className="hover:text-osrs-gold-bright truncate font-medium transition-colors"
                >
                  {s.label}
                </EntityLink>
              ) : (
                <span className="truncate font-medium">{s.label}</span>
              )}
              {s.quantity != null && s.quantity > 1 && (
                <span className="text-osrs-parchment-dark/60 text-xs">×{s.quantity}</span>
              )}
            </div>
            <div className="text-osrs-parchment-dark/60 flex flex-wrap items-center gap-x-1.5 text-xs">
              {s.npc_name &&
                (s.npc_id ? (
                  <EntityLink
                    kind="npc"
                    id={s.npc_id}
                    name={s.npc_name}
                    className="hover:text-osrs-gold-bright transition-colors"
                  >
                    {s.npc_name}
                  </EntityLink>
                ) : (
                  <span>{s.npc_name}</span>
                ))}
              {s.npc_name && <span aria-hidden>·</span>}
              {showPlayer && s.player_name && (
                <>
                  {s.player_id ? (
                    <EntityHoverCard kind="player" id={s.player_id} name={s.player_name}>
                      <EntityLink
                        kind="player"
                        id={s.player_id}
                        name={s.player_name}
                        className="hover:text-osrs-gold-bright"
                      >
                        {s.player_name}
                      </EntityLink>
                    </EntityHoverCard>
                  ) : (
                    <span>{s.player_name}</span>
                  )}
                  <span aria-hidden>·</span>
                </>
              )}
              {/* Relative to "now": the server's render and the browser's can differ. */}
              <span suppressHydrationWarning>{formatRelativeTime(s.ts, t)}</span>
            </div>
          </div>

          {s.value && (
            <span className="text-osrs-gold-bright shrink-0 tabular-nums">{s.value.value_formatted}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
