"use client";

/**
 * RuneLite-style loot tracker for player profile pages: one box per NPC with
 * kill count + total GP in the header and a grid of stacked item icons below,
 * exactly like the in-game plugin panel (ported from the old XenForo
 * `player_drops` template). Server renders the current month; switching months
 * — the all-time view, which spans the life of the account, or a custom range
 * picked on the calendar behind the month label — fetches through the BFF
 * (`/api/players/[id]/loot`).
 */

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { entityPath } from "@/lib/slug";
import {
  LOOT_ALL_TIME,
  type LootPeriod,
  type LootTrackerItem,
  type LootTrackerNpc,
  type PlayerLootTracker,
} from "@droptracker/api-types";
import { CARD_SECTION_CLASS, CardStatLine, HoverCard } from "@/components/hover-card";
import { Button, Card, EmptyState, Input, ToggleChip } from "@/components/ui";
import { formatGp, formatRelativeTime } from "@/lib/format";
import { intlLocale, msg, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/players";
import { LootCalendar } from "@/components/loot-calendar";
import { lootPeriodQuery, lootToday, partitionOf, shiftPartition } from "@/lib/loot-period";

const IMG_BASE = "https://www.droptracker.io/img";
const INITIAL_BOXES = 12;

/**
 * Where the tracker is mounted. The Discord Activity has neither the site's
 * routes nor its image host: its iframe CSP only allows same-origin `/img`, and
 * an item or NPC page link would navigate the SPA away. It passes
 * `{ imgBase: "/img", links: false }`; the site keeps the defaults.
 */
export type LootTrackerEmbed = { imgBase: string; links: boolean };
const SITE_EMBED: LootTrackerEmbed = { imgBase: IMG_BASE, links: true };

/** How the boxes can be ordered (suggestion #248). */
type LootSort = "value" | "kills" | "recent" | "name";
const SORT_LABELS: Record<LootSort, string> = {
  value: msg("Most GP"),
  kills: msg("Most kills"),
  recent: msg("Most recent"),
  name: msg("A to Z"),
};

/**
 * Filter headings. The backend tags each NPC with the task generator's
 * content category; several of those fold into one chip here so the row
 * stays short. Anything untagged (slayer task monsters, chests, skilling
 * loot) is "Other".
 */
type LootFilter = "all" | "raids" | "bosses" | "slayer" | "wilderness" | "other";
const FILTER_LABELS: Record<LootFilter, string> = {
  all: msg("All"),
  raids: msg("Raids"),
  bosses: msg("Bosses"),
  slayer: msg("Slayer bosses"),
  wilderness: msg("Wilderness"),
  other: msg("Other"),
};
const FILTER_ORDER: LootFilter[] = ["all", "raids", "bosses", "slayer", "wilderness", "other"];

export function lootFilterOf(category: string | undefined): Exclude<LootFilter, "all"> {
  switch (category) {
    case "raids":
      return "raids";
    case "slayer":
      return "slayer";
    case "wilderness":
      return "wilderness";
    case "gwd":
    case "dt2":
    case "bosses":
    case "group":
    case "skilling":
      return "bosses";
    default:
      return "other";
  }
}

/** Newest drop in the box (unix seconds), 0 when the payload carries none. */
function newestDrop(npc: LootTrackerNpc): number {
  return npc.items.reduce((max, item) => Math.max(max, item.last_ts ?? 0), 0);
}

/**
 * Search, filter and order the boxes. A box matches a query when its NPC
 * name does, or any item in it does; in the latter case only the matching
 * items are shown, so "zenyte" lists the shards under Demonic gorillas and
 * nothing else from them. Pure, so the Activity can reuse it.
 */
export function arrangeLoot(
  npcs: LootTrackerNpc[],
  { query, sort, filter }: { query: string; sort: LootSort; filter: LootFilter },
): LootTrackerNpc[] {
  const q = query.trim().toLowerCase();
  const out: LootTrackerNpc[] = [];
  for (const npc of npcs) {
    if (filter !== "all" && lootFilterOf(npc.category) !== filter) continue;
    if (!q) {
      out.push(npc);
      continue;
    }
    if (npc.name.toLowerCase().includes(q)) {
      out.push(npc);
      continue;
    }
    const items = npc.items.filter((item) => item.name.toLowerCase().includes(q));
    if (items.length) out.push({ ...npc, items });
  }
  const by: Record<LootSort, (a: LootTrackerNpc, b: LootTrackerNpc) => number> = {
    value: (a, b) => b.loot.value - a.loot.value,
    kills: (a, b) => b.kills - a.kills || b.loot.value - a.loot.value,
    recent: (a, b) => newestDrop(b) - newestDrop(a) || b.loot.value - a.loot.value,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return out.sort(by[sort]);
}

function partitionLabel(partition: number, t: Translator): string {
  const date = new Date(Math.floor(partition / 100), (partition % 100) - 1, 1);
  return date.toLocaleDateString(t.locale === "nl" ? intlLocale(t.locale) : "en-GB", { month: "long", year: "numeric" });
}

function dayLabel(day: string, t: Translator): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(t.locale === "nl" ? intlLocale(t.locale) : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What the header reads for whichever period is on screen. */
function periodLabel(data: PlayerLootTracker, t: Translator): string {
  if (data.all_time) return t("All time");
  if (!data.start || !data.end) return partitionLabel(data.partition, t);
  const from = dayLabel(data.start, t);
  return data.start === data.end ? from : `${from} – ${dayLabel(data.end, t)}`;
}

/** Rich item tooltip: share of the NPC's period, avg per drop, first/last seen —
 * replaces the browser-default `title` attribute the grid used to rely on. */
function ItemCardContent({
  item,
  npc,
  embed,
}: {
  item: LootTrackerItem;
  npc: LootTrackerNpc;
  embed: LootTrackerEmbed;
}) {
  const t = useT();
  const unit = item.quantity > 1 ? Math.floor(item.loot.value / item.quantity) : null;
  const share = npc.loot.value > 0 ? (item.loot.value / npc.loot.value) * 100 : null;
  return (
    <div>
      <div className="flex items-center gap-2.5">
        <span className="bg-osrs-surface-3/60 flex size-9 shrink-0 items-center justify-center rounded">
          <img
            src={`${embed.imgBase}/itemdb/${item.item_id}.png`}
            alt=""
            className="max-h-7 max-w-7 object-contain [image-rendering:pixelated]"
          />
        </span>
        <div className="min-w-0">
          {embed.links ? (
            <Link
              href={entityPath("items", item.item_id, item.name)}
              className="hover:text-osrs-gold-bright block truncate font-semibold transition-colors"
            >
              {item.name}
            </Link>
          ) : (
            <span className="block truncate font-semibold">{item.name}</span>
          )}
          <div className="text-osrs-parchment-dark/60 text-xs">{t("from {npc}", { npc: npc.name })}</div>
        </div>
      </div>
      <div className={`${CARD_SECTION_CLASS} space-y-1`}>
        <CardStatLine label={t("Quantity")} value={`× ${item.quantity.toLocaleString()}`} />
        <CardStatLine
          label={t("Total value")}
          value={
            <span className="text-osrs-gold-bright">{item.loot.value_formatted} gp</span>
          }
        />
        {unit != null && unit > 0 && (
          <CardStatLine label={t("Avg. per item")} value={`${formatGp(unit)} gp`} />
        )}
        {item.drops != null && item.drops > 0 && (
          <CardStatLine
            label={t("Received in")}
            value={t.plural(item.drops, "{count} drop", "{count} drops", { count: item.drops.toLocaleString() })}
          />
        )}
        {share != null && share >= 1 && (
          <CardStatLine label={t("Share of {npc}", { npc: npc.name })} value={`${Math.round(share)}%`} />
        )}
      </div>
      {(item.first_ts != null || item.last_ts != null) && (
        <div className={`${CARD_SECTION_CLASS} space-y-1`}>
          {item.first_ts != null && (
            <CardStatLine label={t("First received")} value={formatRelativeTime(item.first_ts, t)} />
          )}
          {item.last_ts != null && (
            <CardStatLine label={t("Last received")} value={formatRelativeTime(item.last_ts, t)} />
          )}
        </div>
      )}
    </div>
  );
}

function NpcBox({ npc, embed }: { npc: LootTrackerNpc; embed: LootTrackerEmbed }) {
  return (
    <Card padding="p-0" className="overflow-hidden">
      <div className="border-osrs-bronze/25 bg-osrs-surface-2/70 flex items-baseline gap-2 border-b px-3 py-2">
        {embed.links ? (
          <Link
            href={entityPath("npcs", npc.npc_id, npc.name)}
            className="hover:text-osrs-gold-bright truncate text-sm font-medium transition-colors"
            title={npc.name}
          >
            {npc.name}
          </Link>
        ) : (
          <span className="truncate text-sm font-medium" title={npc.name}>
            {npc.name}
          </span>
        )}
        <span className="text-osrs-parchment-dark/60 shrink-0 text-xs tabular-nums">
          × {npc.kills.toLocaleString()}
        </span>
        <span className="text-osrs-gold-bright ml-auto shrink-0 text-xs font-semibold tabular-nums">
          {npc.loot.value_formatted}
        </span>
      </div>
      <div className="grid grid-cols-5">
        {npc.items.map((item) => (
          <HoverCard
            key={item.item_id}
            content={<ItemCardContent item={item} npc={npc} embed={embed} />}
            className="border-osrs-bronze/15 hover:bg-osrs-bronze/10 relative flex aspect-square cursor-help items-center justify-center border-r border-b p-1 transition-colors"
          >
            {item.quantity > 1 && (
              <span className="absolute top-0.5 left-0.5 z-10 rounded-sm bg-black/70 px-0.5 text-[10px] leading-tight font-bold text-yellow-300">
                {formatGp(item.quantity)}
              </span>
            )}
            <img
              src={`${embed.imgBase}/itemdb/${item.item_id}.png`}
              alt={item.name}
              loading="lazy"
              className="max-h-full max-w-full object-contain [image-rendering:pixelated]"
            />
          </HoverCard>
        ))}
      </div>
    </Card>
  );
}

export function LootTracker({
  playerId,
  initial,
  embed = SITE_EMBED,
}: {
  playerId: number;
  initial: PlayerLootTracker;
  embed?: LootTrackerEmbed;
}) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [loadingAllTime, setLoadingAllTime] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LootSort>("value");
  const [filter, setFilter] = useState<LootFilter>("all");
  // Periods already fetched this visit — switching back is instant.
  const cache = useRef(new Map<string, PlayerLootTracker>([[lootPeriodQuery(initial.partition), initial]]));
  // The month to come back to when leaving the all-time view.
  const lastMonth = useRef(initial.partition);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const calendarId = useId();
  const calendarButton = useRef<HTMLButtonElement>(null);

  const allTime = data.all_time === true;
  const range = data.start && data.end ? { start: data.start, end: data.end } : null;
  const atNewest = data.partition >= partitionOf(lootToday());
  const atOldest = data.partition <= data.earliest_partition;

  function closeCalendar() {
    setCalendarOpen(false);
    calendarButton.current?.focus();
  }

  async function load(target: LootPeriod) {
    const key = lootPeriodQuery(target);
    setCalendarOpen(false);
    setShowAll(false);
    setError(null);
    if (typeof target === "number") lastMonth.current = target;
    const cached = cache.current.get(key);
    if (cached) {
      setData(cached);
      return;
    }
    setLoading(true);
    setLoadingAllTime(target === LOOT_ALL_TIME);
    try {
      const res = await fetch(`/api/players/${playerId}/loot?${key}`);
      if (!res.ok) {
        // The backend caps each read server-side and 503s rather than hanging
        // when an account has too much history to summarise at once.
        throw new Error(
          res.status === 503
            ? t("That’s too much loot to total up right now — browse it a month at a time.")
            : target === LOOT_ALL_TIME
              ? t("Couldn’t load all-time loot — try again.")
              : typeof target === "number"
                ? t("Couldn’t load that month — try again.")
                : t("Couldn’t load those dates — try again."),
        );
      }
      const payload = (await res.json()) as PlayerLootTracker;
      cache.current.set(key, payload);
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Couldn’t load that — try again."));
    } finally {
      setLoading(false);
    }
  }

  const periodTotal = data.npcs.reduce((sum, npc) => sum + npc.loot.value, 0);
  // Only chips for headings this period actually has loot under.
  const filters = useMemo(() => {
    const present = new Set(data.npcs.map((npc) => lootFilterOf(npc.category)));
    return FILTER_ORDER.filter((f) => f === "all" || present.has(f));
  }, [data.npcs]);
  const arranged = useMemo(
    () => arrangeLoot(data.npcs, { query, sort, filter }),
    [data.npcs, query, sort, filter],
  );
  const narrowed = query.trim().length > 0 || filter !== "all";
  const visible = showAll ? arranged : arranged.slice(0, INITIAL_BOXES);
  const toolbarField =
    "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1 text-sm outline-none";

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="border-osrs-bronze/40 flex items-center rounded border">
          <button
            type="button"
            onClick={() => load(shiftPartition(data.partition, -1))}
            disabled={loading || allTime || atOldest}
            aria-label={t("Previous month")}
            className="hover:bg-osrs-bronze/30 px-2.5 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-30"
          >
            ‹
          </button>
          <button
            ref={calendarButton}
            type="button"
            onClick={() => setCalendarOpen((open) => !open)}
            disabled={loading}
            aria-expanded={calendarOpen}
            aria-controls={calendarId}
            title={t("Choose dates")}
            className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 min-w-32 border-x px-3 py-1 text-center text-sm font-medium"
          >
            {periodLabel(data, t)} <span aria-hidden>▾</span>
          </button>
          <button
            type="button"
            onClick={() => load(shiftPartition(data.partition, 1))}
            disabled={loading || allTime || atNewest}
            aria-label={t("Next month")}
            className="hover:bg-osrs-bronze/30 px-2.5 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-30"
          >
            ›
          </button>
        </div>
        <button
          type="button"
          onClick={() => load(allTime ? lastMonth.current : LOOT_ALL_TIME)}
          disabled={loading}
          aria-pressed={allTime}
          className={`border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-3 py-1 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
            allTime ? "bg-osrs-bronze/30 text-osrs-gold-bright" : ""
          }`}
        >
          {allTime ? t("Show a month") : t("Show all-time")}
        </button>
        {data.npcs.length > 0 && (
          <span className="text-osrs-parchment-dark/60 text-sm">
            {t("{count} NPCs", { count: data.npcs.length.toLocaleString() })} •{" "}
            <span className="text-osrs-gold-bright font-semibold">{formatGp(periodTotal)} gp</span>
            {allTime && <> • {t("since {date}", { date: partitionLabel(data.earliest_partition, t) })}</>}
          </span>
        )}
        {loading && (
          <span className="text-osrs-parchment-dark/60 text-sm" role="status">
            {/* Building an account's first all-time view reads every month it
                has — seconds on a long-lived account, instant afterwards. */}
            {loadingAllTime ? t("Adding up every month…") : t("Loading…")}
          </span>
        )}
        {error && <span className="text-sm text-red-400">{error}</span>}
      </div>

      {calendarOpen && (
        <LootCalendar
          id={calendarId}
          month={data.partition}
          earliest={data.earliest_partition}
          range={range}
          busy={loading}
          onPickMonth={load}
          onPickRange={load}
          onClose={closeCalendar}
        />
      )}

      {data.npcs.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("Search NPCs or items…")}
            aria-label={t("Search loot by NPC or item")}
            className="w-full sm:w-56"
          />
          <label className="flex items-center gap-1.5 text-xs">
            <span className="text-osrs-parchment-dark/60">{t("Sort")}</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as LootSort)}
              className={toolbarField}
              aria-label={t("Sort loot boxes")}
            >
              {(Object.keys(SORT_LABELS) as LootSort[]).map((key) => (
                <option key={key} value={key}>
                  {t(SORT_LABELS[key])}
                </option>
              ))}
            </select>
          </label>
          {filters.length > 2 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("Filter loot by content")}>
              {filters.map((key) => (
                <ToggleChip key={key} active={filter === key} onClick={() => setFilter(key)}>
                  {t(FILTER_LABELS[key])}
                </ToggleChip>
              ))}
            </div>
          )}
          {narrowed && (
            <span className="text-osrs-parchment-dark/60 text-xs">
              {t("{shown} of {total} NPCs", { shown: arranged.length.toLocaleString(), total: data.npcs.length.toLocaleString() })}
            </span>
          )}
        </div>
      )}

      {data.npcs.length === 0 ? (
        <EmptyState
          title={allTime ? t("No tracked loot yet") : t("No tracked loot in {month}", { month: periodLabel(data, t) })}
          hint={t("Drops submitted with the DropTracker plugin will appear here.")}
        />
      ) : arranged.length === 0 ? (
        <EmptyState
          title={t("Nothing matches")}
          hint={t("Try another search, or clear the filter.")}
        />
      ) : (
        <>
          <div
            className={`stagger-children grid items-start gap-3 transition-opacity sm:grid-cols-2 lg:grid-cols-3 ${loading ? "pointer-events-none opacity-50" : ""}`}
          >
            {visible.map((npc) => (
              <NpcBox key={npc.npc_id} npc={npc} embed={embed} />
            ))}
          </div>
          {arranged.length > INITIAL_BOXES && (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="mt-4"
            >
              {showAll ? t("Show fewer") : t("Show all {count} NPCs", { count: arranged.length.toLocaleString() })}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
