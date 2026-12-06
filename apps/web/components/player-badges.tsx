"use client";

import type { CompactBadge, PlayerBadge } from "@droptracker/api-types";

import { formatDate, formatGp } from "@/lib/format";
import { Badge } from "@/components/ui";
import { HoverCard } from "@/components/hover-card";
import type { Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

/* -------------------------------------------------------------------------- */
/* Player badges: labelled pill chips beside names (leaderboards) and the     */
/* detailed list on player profiles. Definitions/awards come from the badge   */
/* system (web_api/routes/badges.py); tones map onto the shared Badge         */
/* component so chips look identical to the ones on /admin/badges.            */
/* -------------------------------------------------------------------------- */

function formatKillTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const tenths = Math.floor((ms % 1000) / 100);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}.${tenths}`;
}

function formatDayToken(day: string): string {
  // "20260704" -> local date string
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(4, 6));
  const d = Number(day.slice(6, 8));
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatMonthToken(period: string): string {
  // "202607" -> "July 2026" (the partition token the loot-leader badges store)
  const y = Number(period.slice(0, 4));
  const m = Number(period.slice(4, 6));
  if (period.length !== 6 || !y || !m || m > 12) return period;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

/** Short award-specific detail shown in parentheses on chips — the thing that
 * distinguishes "Daily Loot Champion (Jul 3, 2026)" from another player's.
 * Unknown keys/contexts return null and the chip stays generic. */
export function badgeDetail(
  key: string,
  context: Record<string, unknown> | null | undefined,
  t?: Translator,
): string | null {
  const ctx = context ?? {};
  if (key === "daily_loot_champion" && typeof ctx.day === "string") {
    return formatDayToken(ctx.day);
  }
  if (key.startsWith("loot_streak") && typeof ctx.days === "number") {
    return t ? t("{count} days", { count: ctx.days }) : `${ctx.days} days`;
  }
  if (key === "boss_record" && typeof ctx.npc_name === "string") {
    return typeof ctx.team_size === "string" ? `${ctx.npc_name}, ${ctx.team_size}` : ctx.npc_name;
  }
  // One monthly-leader award per month, so the month IS the distinguishing bit.
  if (key === "global_loot_leader_monthly" && typeof ctx.period === "string") {
    return formatMonthToken(ctx.period);
  }
  return null;
}

function ChipIcon({ badge }: { badge: { icon_url?: string | null; emoji?: string | null } }) {
  if (badge.icon_url) {
    return <img src={badge.icon_url} alt="" className="size-3.5 shrink-0 object-contain" />;
  }
  return <span aria-hidden>{badge.emoji ?? "★"}</span>;
}

/** Compact icon-only badge chips for listings (leaderboards, member lists).
 * Deliberately minimal so the player NAME always wins the space fight:
 *  - below `sm`: ONE tiny summary chip (first badge's icon + total award
 *    count) — a tap target for the hover card, never wide enough to squeeze
 *    the name;
 *  - `sm` and up: icon-only chips (+×count, "+N" overflow).
 * Full labels/details live in the player hover card and on the profile. */
export function PlayerBadgeIcons({ badges, max = 4 }: { badges: CompactBadge[]; max?: number }) {
  const t = useT();
  const first = badges[0];
  if (!first) return null;
  const shown = badges.slice(0, max);
  const overflow = badges.length - shown.length;
  const totalAwards = badges.reduce((n, b) => n + (b.count && b.count > 1 ? b.count : 1), 0);
  return (
    <>
      <Badge
        variant={first.tone}
        title={t.plural(totalAwards, "{count} badge — tap for details", "{count} badges — tap for details")}
        className="shrink-0 px-1.5 sm:hidden"
      >
        <ChipIcon badge={first} />
        {totalAwards > 1 && <span>×{totalAwards}</span>}
      </Badge>
      <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
        {shown.map((b, i) => {
          const detail = badgeDetail(b.key, b.context, t);
          const count = b.count && b.count > 1 ? b.count : null;
          const title = `${b.label}${detail ? ` (${detail})` : ""}${count ? ` ×${count}` : ""}`;
          return (
            <Badge key={`${b.key}-${i}`} variant={b.tone} title={title} className="px-1.5">
              <ChipIcon badge={b} />
              {count && <span>×{count}</span>}
            </Badge>
          );
        })}
        {overflow > 0 && (
          <Badge variant="neutral" title={t.plural(overflow, "{count} more badge", "{count} more badges")} className="px-1.5">
            +{overflow}
          </Badge>
        )}
      </span>
    </>
  );
}

/** Full badge rows (icon + label + award specifics + count) for the player
 * hover card — the detail that used to crowd listing rows inline. */
export function CompactBadgeDetails({ badges }: { badges: CompactBadge[] }) {
  const t = useT();
  if (!badges.length) return null;
  return (
    <ul className="space-y-1.5">
      {badges.map((b, i) => {
        const detail = badgeDetail(b.key, b.context, t);
        const count = b.count && b.count > 1 ? b.count : null;
        return (
          <li key={`${b.key}-${i}`} className="flex items-center gap-2 text-sm">
            <Badge variant={b.tone} className="shrink-0 px-1.5">
              <ChipIcon badge={b} />
            </Badge>
            <span className="min-w-0 truncate">
              <span className="font-medium">{b.label}</span>
              {detail && <span className="text-osrs-parchment-dark/70"> ({detail})</span>}
              {count && <span className="text-osrs-parchment-dark/70"> ×{count}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Human context line derived from the badge key + award context. Unknown
 * keys simply render no context line. */
function contextLine(b: PlayerBadge, t: Translator): string | null {
  const ctx = (b.context ?? {}) as Record<string, unknown>;
  if (b.key === "daily_loot_champion" && typeof ctx.day === "string") {
    return typeof ctx.loot === "number"
      ? t("Top looter on {day} · {loot} GP", { day: formatDayToken(ctx.day), loot: formatGp(ctx.loot) })
      : t("Top looter on {day}", { day: formatDayToken(ctx.day) });
  }
  if (b.key.startsWith("loot_streak") && typeof ctx.days === "number") {
    return typeof ctx.day === "string"
      ? t.plural(ctx.days, "{count} day in a row, ending {day}", "{count} days in a row, ending {day}", {
          day: formatDayToken(ctx.day),
        })
      : t.plural(ctx.days, "{count} day in a row", "{count} days in a row");
  }
  if (b.key === "boss_record" && typeof ctx.npc_name === "string") {
    const team = typeof ctx.team_size === "string" ? ` (${ctx.team_size})` : "";
    const time = typeof ctx.pb_ms === "number" ? ` · ${formatKillTime(ctx.pb_ms)}` : "";
    return `${ctx.npc_name}${team}${time}`;
  }
  if (b.key === "global_loot_leader_alltime" && typeof ctx.loot === "number") {
    return t("{loot} GP tracked all time", { loot: formatGp(ctx.loot) });
  }
  if (b.key === "global_loot_leader_monthly" && typeof ctx.period === "string") {
    return typeof ctx.loot === "number"
      ? t("Top looter in {month} · {loot} GP", { month: formatMonthToken(ctx.period), loot: formatGp(ctx.loot) })
      : t("Top looter in {month}", { month: formatMonthToken(ctx.period) });
  }
  if (typeof ctx.note === "string" && ctx.note) {
    return ctx.note;
  }
  return null;
}

/** Detailed badge rows for the player profile. Lost held badges render dimmed
 * as history ("Held until ..."). */
export function PlayerBadgeList({ badges }: { badges: PlayerBadge[] }) {
  const t = useT();
  if (!badges.length) return null;
  return (
    <ul className="space-y-3">
      {badges.map((b) => {
        const lost = b.status === "lost";
        const line = contextLine(b, t);
        const detail = badgeDetail(b.key, b.context as Record<string, unknown> | null, t);
        return (
          <li key={b.id} className={`flex items-start gap-3 ${lost ? "opacity-50" : ""}`}>
            {b.icon_url ? (
              <img src={b.icon_url} alt="" className="mt-0.5 size-7 shrink-0 object-contain" />
            ) : (
              <Badge variant={b.tone} className="mt-0.5 shrink-0 px-1.5 text-sm">
                <span aria-hidden>{b.icon_emoji ?? "★"}</span>
              </Badge>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-osrs-parchment font-semibold">
                  {b.name}
                  {detail && (
                    <span className="text-osrs-parchment-dark/80 font-normal"> ({detail})</span>
                  )}
                </span>
                {b.semantic === "held" && !lost && (
                  <Badge variant="ember" title={t("Currently held record")}>
                    {t("Held")}
                  </Badge>
                )}
                {lost && (
                  <Badge variant="neutral" title={t("A new record holder has taken this badge")}>
                    {t("Held until {date}", { date: formatDate(b.lost_at_ts ?? null, t) })}
                  </Badge>
                )}
              </div>
              <p className="text-osrs-parchment-dark/70 text-sm">{b.description}</p>
              <p className="text-osrs-parchment-dark/50 text-xs">
                {line ? `${line} · ` : ""}
                {t("Earned {date}", { date: formatDate(b.awarded_at_ts, t) })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Icon-only badges for the character panel, each opening the full detail on
 * hover (desktop) or tap (touch) via the shared HoverCard.
 *
 * The profile used to spend a whole card on `PlayerBadgeList`, which is a lot
 * of vertical space for something most visitors glance at. Icons keep every
 * badge visible at once and put the wording one interaction away, which is the
 * same trade the leaderboard rows already make.
 *
 * Lost badges stay in the row, dimmed: "held until ..." is history worth
 * showing, and hiding them would make a player look like they never held the
 * record at all.
 */
export function ProfileBadgeIcons({ badges }: { badges: PlayerBadge[] }) {
  const t = useT();
  if (!badges.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-1.5">
      {badges.map((b) => {
        const lost = b.status === "lost";
        const line = contextLine(b, t);
        const detail = badgeDetail(b.key, b.context as Record<string, unknown> | null, t);
        return (
          <li key={b.id}>
            <HoverCard
              width={260}
              content={
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-osrs-parchment text-sm font-semibold">{b.name}</span>
                    {b.semantic === "held" && !lost && (
                      <Badge variant="ember" size="sm">
                        {t("Held")}
                      </Badge>
                    )}
                    {lost && (
                      <Badge variant="neutral" size="sm">
                        {t("Held until {date}", { date: formatDate(b.lost_at_ts ?? null, t) })}
                      </Badge>
                    )}
                  </div>
                  {detail && (
                    <p className="text-osrs-gold-bright/90 text-xs">{detail}</p>
                  )}
                  <p className="text-osrs-parchment-dark/80 text-xs">{b.description}</p>
                  <p className="text-osrs-parchment-dark/50 text-xs">
                    {line ? `${line} · ` : ""}
                    {t("Earned {date}", { date: formatDate(b.awarded_at_ts, t) })}
                  </p>
                </div>
              }
            >
              {/* The title is the no-JS / screen-reader fallback for the card. */}
              <span
                className={`border-osrs-bronze/40 bg-osrs-surface-2 hover:border-osrs-gold flex size-8 cursor-help items-center justify-center rounded border transition-colors ${
                  lost ? "opacity-50" : ""
                }`}
                title={`${b.name}${detail ? ` (${detail})` : ""}`}
              >
                {b.icon_url ? (
                  <img src={b.icon_url} alt="" className="size-5 object-contain" />
                ) : (
                  <span aria-hidden className="text-sm">
                    {b.icon_emoji ?? "\u2605"}
                  </span>
                )}
                <span className="sr-only">{b.name}</span>
              </span>
            </HoverCard>
          </li>
        );
      })}
    </ul>
  );
}
