"use client";

/**
 * Loot Sweep live board, matrix edition (web design pass 2026-07): a
 * collection-log grid — one row per item grouped under collapsible boss
 * header rows, one column per team. Each cell is the team's receipt tabs
 * (one per scoring receipt, filled in team color), so a row compares teams
 * on an item and a column reads as a team's whole log. The left rail
 * (points + icon + name) is sticky, the viewer's team column is pinned, and
 * the team header row lives in its own scroll-synced strip that PINS below
 * the site nav — scores stay visible however deep the page scrolls.
 *
 * Cells adapt to the field: ≤4 columns go elastic (minmax → 1fr, full page
 * width) with the item's own icon as each receipt tab (grayscale until
 * received) and tab counts up to 25; bigger fields use compact squares and
 * fall back to a progress bar past 8 receipts. Set/group header cells tally
 * one box per required unique. Hovering any cell opens the site's standard
 * rich hover card (who pulled each receipt, when, points, screenshot proof),
 * lazily fetched per item and cached until the next scoring frame.
 *
 * Realtime: scoring frames on the event SSE scope schedule a DEBOUNCED
 * refetch (≥2s apart) — the payload is whole-board, so bursts coalesce into
 * one consistent reload.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type {
  LootSweepBoard,
  LootSweepGroup,
  LootSweepSet,
  RealtimeEvent,
} from "@droptracker/api-types";
import { fetchEventLootSweep, fetchLootSweepReceipts } from "@/app/(site)/(public)/events/[id]/actions";
import { HoverCard } from "@/components/hover-card";
import { ItemDbIcon } from "@/components/item-db-icon";
import {
  IconCluster,
  ItemInfoCard,
  SectionInfoCard,
  metricSource,
} from "@/components/loot-sweep-info-cards";
import {
  LootSweepReceiptCard,
  clearLootSweepReceiptsCache,
  type ReceiptsFetcher,
} from "@/components/loot-sweep-receipt-card";
import {
  buildMatrixRows,
  buildTeamColumns,
  filterMatrixRows,
  fmtPoints,
  gatingCounts,
  iconIdsOf,
  isMetricItem,
  maxAwardsOf,
  metricStepLabel,
  sectionClearPoints,
  sectionMaxPoints,
  sweepCategories,
  sweepCategoryLabel,
  sweepCategoryOf,
  type LootSweepTeamEntry,
  type TeamColumn,
} from "@/lib/loot-sweep-matrix";
import { teamColorMap } from "@/lib/events";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import { useEventStream } from "@/lib/use-event-stream";

const REFETCH_KINDS = new Set(["loot_sweep", "revoke", "completion", "progress"]);
/** Minimum spacing between board refetches — SSE frames arrive in bursts. */
const REFETCH_GAP_MS = 2000;
/** Layout constants (px). Sticky offsets need real numbers, so these live in
 * inline styles rather than Tailwind classes. */
const RAIL_W = 224;
const COL_W = 76;
/** Phone-sized layout: a slimmer rail + columns so team data isn't shoved off
 * the right edge by the item names. */
const RAIL_W_COMPACT = 128;
const COL_W_COMPACT = 60;
/** Column width floor when receipt tabs render as item icons (≤4 teams). */
const COL_W_ICON = 124;
/** Tab-count ceilings before a cell falls back to the progress bar: narrow
 * columns cap early; elastic small-field columns show every receipt (the
 * template tops out at 25). */
const SQUARES_MAX = 8;
const WIDE_TABS_MAX = 25;

const PREVIEW_COLUMN: TeamColumn = {
  id: -1,
  name: msg("Items"),
  color: "#c8a165",
  score: 0,
  rank: 0,
  isViewer: false,
};

const fmt = fmtPoints;

function groupImg(group: LootSweepGroup): string | null {
  return group.image_url || (group.npc_id != null ? `/img/npcdb/${group.npc_id}.png` : null);
}

function BossArt({ src, size }: { src: string | null; size: number }) {
  if (!src) return null;
  return (
    <img
      src={src}
      alt=""
      style={{ width: size, height: size }}
      loading="lazy"
      decoding="async"
      className="shrink-0 object-contain"
      onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = "none")}
    />
  );
}

/** Receipt tabs — item icons in small-field mode, squares otherwise — with a
 * compact progress bar once the cap outgrows the mode's tab ceiling. */
function ReceiptCell({
  count,
  max,
  color,
  iconId,
  iconSize = 20,
  wide = false,
}: {
  count: number;
  max: number;
  color: string;
  iconId?: number | null;
  /** Icon-tab edge length; scaled up as the field shrinks. */
  iconSize?: number;
  /** Small-field mode: cells stretch, so tabs/bars grow with them. */
  wide?: boolean;
}) {
  const t = useT();
  const filled = Math.min(count, max);
  if (max > (wide ? WIDE_TABS_MAX : SQUARES_MAX)) {
    const pct = Math.round((filled / max) * 100);
    return (
      <div className="flex w-full flex-col items-center gap-0.5" aria-label={t("{count} of {max} received", { count: filled, max })}>
        <span
          className={`bg-osrs-surface-3 overflow-hidden rounded-full ${
            wide ? "h-[8px] w-4/5 max-w-[150px]" : "h-[6px] w-[44px]"
          }`}
        >
          <span className="block h-full" style={{ width: `${pct}%`, backgroundColor: color }} />
        </span>
        <span className="text-osrs-parchment-dark/50 text-[10px] leading-none tabular-nums">
          {filled}/{max}
        </span>
      </div>
    );
  }
  if (iconId != null) {
    return (
      <div
        className="flex max-w-full flex-wrap justify-center gap-[3px] px-1"
        aria-label={t("{count} of {max} received", { count: filled, max })}
      >
        {Array.from({ length: max }).map((_, i) => (
          <ItemDbIcon
            key={i}
            itemId={iconId}
            size={iconSize}
            // Not-yet-received tabs use the pre-baked grayscale icon (no
            // client-side filter raster — the desktop scroll-jank fix); opacity
            // stays as a cheap CSS dim.
            gray={i >= filled}
            className={i < filled ? "" : "opacity-25"}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      className={`flex flex-wrap justify-center ${wide ? "gap-[3px]" : "max-w-[58px] gap-[2px]"}`}
      aria-label={t("{count} of {max} received", { count: filled, max })}
    >
      {Array.from({ length: max }).map((_, i) => (
        <span
          key={i}
          className={`rounded-[2px] border ${wide ? "h-[13px] w-[13px]" : "h-[9px] w-[9px]"} ${
            i < filled ? "" : "border-osrs-stone/50"
          }`}
          style={i < filled ? { backgroundColor: color, borderColor: color } : undefined}
        />
      ))}
    </div>
  );
}

/** Section tally — a compact collection-log strip: one cell per required
 * unique (or per group on a meta-set) that fills as the pieces come in. Once
 * the whole thing is cleared the cells turn gold (banked) and a "✓×N" counter
 * shows how many times it's been cleared — because a clear is repeatable and
 * each repeat scores a little less (it decays like an item). */
function TallyBoxes({
  got,
  of,
  completions,
  color,
  wide,
}: {
  got: number;
  of: number;
  /** Times the set/section has been fully cleared (repeatable). */
  completions: number;
  color: string;
  wide: boolean;
}) {
  const t = useT();
  const cleared = completions > 0;
  const cell = wide ? "h-[12px] w-[12px]" : "h-[10px] w-[10px]";
  return (
    <div
      className="flex items-center justify-center gap-1"
      aria-label={
        cleared
          ? t.plural(completions, "cleared {count} time", "cleared {count} times")
          : t("{got} of {of} collected", { got, of })
      }
    >
      <div className={`flex flex-wrap justify-center gap-[3px] ${wide ? "max-w-[104px]" : "max-w-[54px]"}`}>
        {Array.from({ length: of }).map((_, i) => {
          const filled = i < got;
          return (
            <span
              key={i}
              className={`rounded-[3px] transition-colors ${cell} ${
                filled
                  ? cleared
                    ? "bg-osrs-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]"
                    : "shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]"
                  : "border-osrs-stone/40 bg-osrs-surface-2/50 border"
              }`}
              style={filled && !cleared ? { backgroundColor: color } : undefined}
            />
          );
        })}
      </div>
      {cleared && (
        <span
          className="text-osrs-gold-bright ring-osrs-gold/40 bg-osrs-gold/10 inline-flex items-center gap-[1px] rounded-full px-1 py-[1px] text-[10px] font-bold leading-none tabular-nums ring-1"
          title={t("Cleared {count}×", { count: completions })}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-[9px] w-[9px]"
            fill="none"
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          {completions > 1 ? `×${completions}` : null}
        </span>
      )}
    </div>
  );
}

/** Per-team cell on a set (boss) header row. */
function SetCell({
  set,
  gatingGroups,
  team,
  col,
  wide,
}: {
  set: LootSweepSet;
  gatingGroups: number;
  team: LootSweepTeamEntry | undefined;
  col: TeamColumn;
  wide: boolean;
}) {
  const t = useT();
  const multiGroup = set.groups.length > 1;
  let completions: number;
  let got: number;
  let of: number;
  if (multiGroup) {
    got = set.groups.filter(
      (g, gi) =>
        g.items.some((it) => it.counts_for_group !== false) &&
        (team?.groups[gi]?.awarded ?? 0) > 0,
    ).length;
    of = gatingGroups;
    completions = team?.set_completions ?? 0;
  } else {
    const counts = gatingCounts(set.groups[0]!, team?.groups[0]);
    got = counts.got;
    of = counts.of;
    completions = team?.groups[0]?.completions ?? 0;
  }
  const status =
    completions > 0
      ? completions > 1
        ? t("cleared {count}× (each repeat scores less — decays)", { count: completions })
        : t("cleared {count}×", { count: completions })
      : multiGroup
        ? t("{got}/{of} sets collected", { got, of })
        : t("{got}/{of} pieces collected", { got, of });
  const title = t("{set} — {team}: {status} · {points} pts in this set", {
    set: set.label,
    team: col.name,
    status,
    points: fmt(team?.total ?? 0),
  });
  return (
    <div title={title}>
      <TallyBoxes got={got} of={of} completions={completions} color={col.color} wide={wide} />
    </div>
  );
}

export function LootSweepMatrix({
  eventId,
  initial,
  live,
  viewerTeamId,
  teamId,
  fetchBoard = fetchEventLootSweep,
  fetchReceipts = fetchLootSweepReceipts,
  stickyTop,
  onOpenPlayer,
  openLink,
}: {
  eventId: number;
  initial: LootSweepBoard;
  live: boolean;
  viewerTeamId?: number | null;
  /** A team page: lock the board to this one team's column (full-size icon
   * view) and drop the team switcher. */
  teamId?: number | null;
  /** Board transport — website cookie action by default; the Discord activity
   * passes its bearer BFF twin. */
  fetchBoard?: (eventId: number) => Promise<LootSweepBoard>;
  /** Receipt-ledger transport for the hover cards (same story). */
  fetchReceipts?: ReceiptsFetcher;
  /** Where the pinned team-header strip sticks. Omitted = measure the site
   * nav (the website); the activity passes 0 (its own scroll container). */
  stickyTop?: number;
  /** Discord Activity: navigation for the hover cards' contributor names and
   * screenshots (site links and `target="_blank"` don't work in the iframe).
   * The site leaves both unset. */
  onOpenPlayer?: (playerId: number) => void;
  openLink?: (url: string) => void;
}) {
  const t = useT();
  const [board, setBoard] = useState<LootSweepBoard>(initial);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  // null = show all teams; a team id = focus that one column (its receipt
  // tabs render at full size — the "zoom into one team" view for big events).
  const [focusTeamId, setFocusTeamId] = useState<number | null>(teamId ?? null);
  // Public filters for big boards: a content tab ("all" or a category key)
  // and a free-text search over boss, NPC and item names.
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [, startTransition] = useTransition();

  const refetchNow = useCallback(() => {
    clearLootSweepReceiptsCache();
    startTransition(async () => {
      try {
        setBoard(await fetchBoard(eventId));
      } catch {
        /* keep the last good board */
      }
    });
  }, [eventId, fetchBoard]);

  // Leading + trailing debounce: an idle frame refetches immediately; a burst
  // schedules exactly one trailing refetch REFETCH_GAP_MS after the last run.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRunAt = useRef(0);
  const scheduleRefetch = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(0, lastRunAt.current + REFETCH_GAP_MS - Date.now());
    timer.current = setTimeout(() => {
      timer.current = null;
      lastRunAt.current = Date.now();
      refetchNow();
    }, wait);
  }, [refetchNow]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const onFrame = useCallback(
    (frame: RealtimeEvent) => {
      if (frame.type !== "event_update") return;
      const kind = (frame.data as { kind?: string }).kind;
      if (kind && REFETCH_KINDS.has(kind)) scheduleRefetch();
    },
    [scheduleRefetch],
  );
  useEventStream(live ? [`event:${eventId}`] : [], onFrame);

  // The header strip pins below the site nav — measure the nav's sticky
  // wrapper so the strip lands flush under it (0 = viewport top fallback).
  // When the host supplies an explicit offset (the activity, which has its own
  // scroll container and no site nav) skip the measurement entirely.
  const [measuredTop, setMeasuredTop] = useState(0);
  useEffect(() => {
    if (stickyTop != null) return;
    const nav = document.querySelector<HTMLElement>("div.sticky.top-0");
    const measure = () => setMeasuredTop(nav?.offsetHeight ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [stickyTop]);
  const headerTop = stickyTop ?? measuredTop;

  // One horizontal scroller (the body) drives the pinned header strip.
  const headScrollRef = useRef<HTMLDivElement>(null);
  const onBodyScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (headScrollRef.current) headScrollRef.current.scrollLeft = e.currentTarget.scrollLeft;
  }, []);

  // Elastic columns are MEASURED, not fr-based: rows lay out at max-content
  // width (needed for the fixed-column overflow mode), and under max-content
  // sizing a 1fr track grows to fit an UNWRAPPED run of receipt tabs —
  // pushing into the next team's column instead of line-breaking. Fixed
  // pixel tracks derived from the scroller's width make flex-wrap actually
  // wrap while still filling the page.
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const [bodyW, setBodyW] = useState(0);
  useEffect(() => {
    const el = bodyScrollRef.current;
    if (!el) return;
    const measure = () => setBodyW(el.clientWidth);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  // Phone-sized layout: slim the rail + columns so the item names don't push
  // every team off-screen. Desktop-first so SSR/hydration matches on desktop.
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setCompact(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const railW = compact ? RAIL_W_COMPACT : RAIL_W;
  const colW = compact ? COL_W_COMPACT : COL_W;

  // Colors resolve against the id-ordered roster, as on every other surface
  // (the Teams panel, the Discord channel circles, the in-game orb): the API
  // sends these teams ranked by score, so indexing them as-is recolored a
  // colorless team whenever the standings changed. Columns then rank by score.
  const colors = useMemo(
    () => teamColorMap([...board.teams].sort((a, b) => a.id - b.id)),
    [board.teams],
  );
  const columns = useMemo(
    () => buildTeamColumns(board.teams, viewerTeamId ?? null, colors),
    [board.teams, viewerTeamId, colors],
  );
  const categories = useMemo(() => sweepCategories(board.sets), [board.sets]);
  // A tab that emptied out after a refetch falls back to "all".
  const activeCategory = categories.some((c) => c.key === category) ? category : "all";
  const searching = query.trim().length > 0;
  const rows = useMemo(() => {
    const sets =
      activeCategory === "all"
        ? board.sets
        : board.sets.filter((s) => sweepCategoryOf(s) === activeCategory);
    return filterMatrixRows(buildMatrixRows(sets), query);
  }, [board.sets, activeCategory, query]);
  const shownSetCount = rows.reduce((n, r) => (r.kind === "set" ? n + 1 : n), 0);
  const teamsBySet = useMemo(
    () =>
      new Map(
        board.sets.map((s) => [s.task_id, new Map(s.teams.map((team) => [team.team_id, team]))]),
      ),
    [board.sets],
  );

  if (!board.sets.length) {
    return (
      <p className="text-osrs-parchment-dark/50 text-sm">
        {t("No Loot Sweep sets have been set up for this event yet.")}
      </p>
    );
  }

  const preview = columns.length === 0;
  // Focus mode narrows to one team so a big field can be read one column at a
  // time at full size (a stale focus id after a roster change falls back to
  // all). `focusIdx` drives the prev/next cycler.
  const focused = focusTeamId != null && columns.some((c) => c.id === focusTeamId);
  const shownColumns = focused ? columns.filter((c) => c.id === focusTeamId) : columns;
  const focusIdx = focused ? columns.findIndex((c) => c.id === focusTeamId) : -1;
  const cols = preview ? [PREVIEW_COLUMN] : shownColumns;
  // Small fields get the collection-log treatment: with ≤4 columns there's
  // room to use the item icon itself as each receipt tab, and the columns
  // flex (minmax → 1fr) to fill the page instead of leaving it empty —
  // receipt art scales up with the extra room.
  const iconTabs = cols.length <= 4;
  const iconSize = cols.length <= 2 ? 34 : 28;
  // 1100 ≈ content width before first measure (SSR + hydration render).
  const iconColW = Math.max(
    compact ? COL_W_COMPACT * 2 : COL_W_ICON,
    Math.floor(((bodyW || 1100) - railW) / cols.length),
  );
  const gridTemplate = `${railW}px repeat(${cols.length}, ${iconTabs ? iconColW : colW}px)`;
  // Rows are as wide as their fixed grid tracks (this exact px sum == their
  // `max-content` width, so the layout is pixel-identical). Setting it EXPLICITLY
  // instead of `w-max` gives `content-visibility:auto` a definite inline size —
  // otherwise the browser must lay out every row's contents to find its
  // max-content width, which defeats the off-screen skip and keeps big boards
  // janky to scroll. `minWidth:100%` still stretches short rows to fill.
  const rowW = railW + cols.length * (iconTabs ? iconColW : colW);
  const rowBase: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: gridTemplate,
    width: rowW,
    minWidth: "100%",
  };

  const toggleSet = (taskId: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });

  // Sticky cells sit above scrolling siblings, so they need opaque backgrounds
  // matching their row (set rows are a surface step up from item rows).
  const railBase = "sticky left-0 z-10 border-osrs-bronze/20 border-r";
  const pinBase = "sticky z-[5] border-osrs-gold/25 border-x";
  // Every team column carries a left divider so adjacent columns read as
  // separate logs — essential in elastic mode, where receipt tabs would
  // otherwise run edge-to-edge into one continuous strip.
  const colBase = "border-osrs-bronze/25 border-l";
  const bonusNum = (c: React.ReactNode) => (
    <span className="text-osrs-gold-bright/90 tabular-nums">{c}</span>
  );

  return (
    <div className="space-y-3">
      <details className="border-osrs-bronze/25 bg-osrs-surface-1 rounded-lg border px-4 py-2.5 text-sm">
        <summary className="text-osrs-parchment-dark/80 cursor-pointer select-none">
          {t(
            "Each row is a drop, each column a team — hover any cell for who got it and what's next.",
          )}{" "}
          <span className="text-osrs-gold-bright ml-1">{t("How scoring works")}</span>
        </summary>
        <div className="text-osrs-parchment-dark/70 mt-2 space-y-2 leading-relaxed">
          <p>
            {t(
              "Every item is worth its listed points the first time your team receives it, and a little less each time after — so spreading out across many bosses beats farming one. Hover (or tap) any cell for the full story: every receipt so far, who pulled it, the screenshot when there is one, and what the next one is worth.",
            )}
          </p>
          <p>
            {rich(
              t,
              "A boss's header row tallies its required uniques — one box each — and the <ring>gold ring</ring> means the full-set bonus is banked. Rows marked <tag>bonus</tag> or <tag>pet</tag> still score but aren't needed to complete the set. Click a boss row to collapse it.",
              {
                ring: (c) => <span className="ring-osrs-gold/50 rounded px-1 ring-1">{c}</span>,
                tag: (c) => <span className="ring-osrs-gold/40 rounded px-1 ring-1">{c}</span>,
              },
            )}
          </p>
        </div>
      </details>

      {board.sets.length > 1 && (
        <div className="border-osrs-bronze/25 bg-osrs-surface-1 flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center">
          {categories.length > 1 && (
            <div
              role="tablist"
              aria-label={t("Filter by content")}
              className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            >
              {[{ key: "all", count: board.sets.length }, ...categories].map((c) => {
                const on = activeCategory === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setCategory(c.key)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      on
                        ? "border-osrs-gold/50 text-osrs-gold-bright bg-osrs-gold/10"
                        : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
                    }`}
                  >
                    {c.key === "all" ? t("All") : t(sweepCategoryLabel(c.key))}
                    <span className="text-osrs-parchment-dark/45 ml-1 tabular-nums">{c.count}</span>
                  </button>
                );
              })}
            </div>
          )}
          {(searching || activeCategory !== "all") && (
            <span className="text-osrs-parchment-dark/50 shrink-0 text-xs tabular-nums sm:ml-auto">
              {t("{n} of {total} sets", { n: shownSetCount, total: board.sets.length })}
            </span>
          )}
          <label
            className={`relative flex items-center sm:w-64 ${
              searching || activeCategory !== "all" ? "" : "sm:ml-auto"
            }`}
          >
            <span className="sr-only">{t("Search bosses and items")}</span>
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              className="text-osrs-parchment-dark/40 pointer-events-none absolute left-2.5 size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="8.5" cy="8.5" r="5.5" />
              <path d="m13 13 4 4" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  e.preventDefault();
                  setQuery("");
                }
              }}
              placeholder={t("Search bosses and items…")}
              className="bg-osrs-surface-2 border-osrs-bronze/40 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:border-osrs-gold/60 w-full rounded border py-1.5 pl-8 pr-2 text-xs outline-none"
            />
          </label>
        </div>
      )}

      {!preview && columns.length > 1 && teamId == null && (
        <div className="border-osrs-bronze/25 bg-osrs-surface-1 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm">
          <span className="text-osrs-parchment-dark/60 text-xs">{t("View")}</span>
          <button
            type="button"
            onClick={() => setFocusTeamId(null)}
            className={`rounded-full border px-2.5 py-1 text-xs ${
              !focused
                ? "border-osrs-gold/50 text-osrs-gold-bright bg-osrs-gold/10"
                : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
            }`}
          >
            {t("All teams ({count})", { count: columns.length })}
          </button>
          {viewerTeamId != null && columns.some((c) => c.id === viewerTeamId) && (
            <button
              type="button"
              onClick={() => setFocusTeamId(viewerTeamId)}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                focusTeamId === viewerTeamId
                  ? "border-osrs-gold/50 text-osrs-gold-bright bg-osrs-gold/10"
                  : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
              }`}
            >
              {t("My team")}
            </button>
          )}
          <span className="text-osrs-parchment-dark/30 mx-0.5">·</span>
          {/* Focus one team, and step through them. Selecting a single team
              zooms it to the full-size icon view (no compressed squares). */}
          <button
            type="button"
            aria-label={t("Previous team")}
            disabled={!focused}
            onClick={() => setFocusTeamId(columns[(focusIdx - 1 + columns.length) % columns.length]!.id)}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright disabled:opacity-30"
          >
            ‹
          </button>
          <select
            value={focused ? String(focusTeamId) : "all"}
            onChange={(e) => setFocusTeamId(e.target.value === "all" ? null : Number(e.target.value))}
            className="bg-osrs-surface-2 border-osrs-bronze/40 text-osrs-parchment max-w-[12rem] rounded border px-2 py-1 text-xs"
          >
            <option value="all">{t("Focus a team…")}</option>
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {t("#{rank} {name} — {points} pts", {
                  rank: c.rank,
                  name: c.name,
                  points: fmt(c.score),
                })}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={t("Next team")}
            disabled={!focused}
            onClick={() => setFocusTeamId(columns[(focusIdx + 1) % columns.length]!.id)}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright disabled:opacity-30"
          >
            ›
          </button>
          {focused && (
            <span className="text-osrs-parchment-dark/50 text-xs">
              {t("{n} of {total}", { n: focusIdx + 1, total: columns.length })}
            </span>
          )}
        </div>
      )}

      <div>
        {/* Team header strip: pinned below the site nav, scroll-synced to the
            board so columns stay labelled (and scores visible) all the way
            down a 300-row page. */}
        <div
          ref={headScrollRef}
          className="border-osrs-bronze/25 bg-osrs-surface-2 shadow-osrs-card sticky z-30 overflow-x-hidden rounded-t-lg border"
          style={{ top: headerTop }}
        >
          <div style={rowBase}>
            <div className={`${railBase} bg-osrs-surface-2 text-osrs-parchment-dark/50 flex items-end px-3 pb-2 pt-3 text-[11px] uppercase tracking-wider`}>
              {t("Boss / item")}
            </div>
            {cols.map((col) => (
              <div
                key={col.id}
                className={`flex flex-col items-center gap-0.5 px-1 pb-2 pt-3 ${
                  col.isViewer ? `${pinBase} bg-osrs-surface-2` : colBase
                }`}
                style={col.isViewer ? { left: railW } : undefined}
                title={
                  preview
                    ? t("Team progress appears here once teams are added")
                    : t("{team} — {points} pts overall", { team: col.name, points: fmt(col.score) })
                }
              >
                <span className="flex w-full items-center justify-center gap-1">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: col.color }}
                  />
                  <span
                    className={`truncate text-[11px] ${
                      col.isViewer ? "text-osrs-gold-bright font-semibold" : "text-osrs-parchment-dark/80"
                    }`}
                  >
                    {col.isViewer
                      ? t("{team} (you)", { team: col.name })
                      : preview
                        ? t(col.name)
                        : col.name}
                  </span>
                </span>
                {!preview && (
                  <>
                    <span className="text-sm font-bold leading-tight tabular-nums" style={{ color: col.color }}>
                      {fmt(col.score)}
                    </span>
                    <span className="text-osrs-parchment-dark/40 text-[10px] leading-none">
                      #{col.rank}
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          ref={bodyScrollRef}
          className="border-osrs-bronze/25 overflow-x-auto rounded-b-lg border border-t-0"
          onScroll={onBodyScroll}
        >
          {rows.length === 0 && (
            <div className="text-osrs-parchment-dark/60 flex flex-wrap items-center justify-center gap-2 px-4 py-8 text-sm">
              {searching
                ? t("Nothing on this board matches “{query}”.", { query: query.trim() })
                : t("No sets in this category.")}
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                }}
                className="text-osrs-gold-bright hover:underline"
              >
                {t("Show everything")}
              </button>
            </div>
          )}
          {rows.map((row) => {
            // A search shows its matches even inside a collapsed boss.
            if (row.kind !== "set" && !searching && collapsed.has(row.set.task_id)) return null;
            const setTeams = teamsBySet.get(row.set.task_id);

            if (row.kind === "set") {
              const single = row.multiGroup ? null : row.set.groups[0]!;
              const art = single ? groupImg(single) : null;
              const bonus = single ? single.bonus_points : row.set.set_bonus_points;
              const bonusMax = single ? single.bonus_max : row.set.set_bonus_max;
              const isCollapsed = !searching && collapsed.has(row.set.task_id);
              const clearPts = sectionClearPoints(row.set);
              const maxPts = sectionMaxPoints(row.set);
              return (
                <div
                  key={`set-${row.set.task_id}`}
                  className="bg-osrs-surface-2 border-osrs-bronze/20 border-t first:border-t-0"
                  style={{ ...rowBase, contentVisibility: "auto", containIntrinsicSize: "auto 56px" }}
                >
                  <div className={`${railBase} bg-osrs-surface-2 flex items-center gap-1.5 px-2 py-1.5`}>
                    <button
                      type="button"
                      onClick={() => toggleSet(row.set.task_id)}
                      aria-expanded={!isCollapsed}
                      aria-label={
                        isCollapsed
                          ? t("Expand {set}", { set: row.set.label })
                          : t("Collapse {set}", { set: row.set.label })
                      }
                      className="text-osrs-parchment-dark/50 hover:text-osrs-gold-bright w-3 shrink-0 text-xs"
                    >
                      {isCollapsed ? "▸" : "▾"}
                    </button>
                    {preview ? (
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <BossArt src={art} size={compact ? 26 : 34} />
                        <span className="text-osrs-gold truncate text-sm font-semibold">
                          {row.set.label}
                        </span>
                      </span>
                    ) : (
                      <HoverCard
                        className="flex min-w-0 flex-1 cursor-help items-center gap-2"
                        width={300}
                        content={<SectionInfoCard set={row.set} />}
                      >
                        <BossArt src={art} size={compact ? 26 : 34} />
                        <span className="flex min-w-0 flex-1 flex-col leading-snug">
                          <span className="text-osrs-gold truncate text-sm font-semibold">
                            {row.set.label}
                          </span>
                          <span
                            className="text-osrs-parchment-dark/55 text-[11px]"
                            title={
                              bonus > 0
                                ? row.multiGroup
                                  ? t(
                                      "Clear it once for {clear} pts — up to {max} available. Collecting all sets scores +{bonus} pts, repeatable up to {repeats}× (each repeat decays).",
                                      {
                                        clear: fmt(clearPts),
                                        max: fmt(maxPts),
                                        bonus: fmt(bonus),
                                        repeats: bonusMax,
                                      },
                                    )
                                  : t(
                                      "Clear it once for {clear} pts — up to {max} available. Collecting all items scores +{bonus} pts, repeatable up to {repeats}× (each repeat decays).",
                                      {
                                        clear: fmt(clearPts),
                                        max: fmt(maxPts),
                                        bonus: fmt(bonus),
                                        repeats: bonusMax,
                                      },
                                    )
                                : t("Clear it once for {clear} pts — up to {max} available.", {
                                    clear: fmt(clearPts),
                                    max: fmt(maxPts),
                                  })
                            }
                          >
                            {rich(
                              t,
                              "<n>{points}</n> pts available",
                              { n: (c) => <span className="text-osrs-gold-bright tabular-nums">{c}</span> },
                              { points: fmt(maxPts) },
                            )}
                            {bonus > 0 && (
                              <span className="text-osrs-parchment-dark/45">
                                {" · "}
                                {row.multiGroup
                                  ? rich(t, "all sets = <n>+{bonus}</n>", { n: bonusNum }, { bonus: fmt(bonus) })
                                  : rich(t, "all items = <n>+{bonus}</n>", { n: bonusNum }, { bonus: fmt(bonus) })}
                                {bonusMax > 1 ? ` ${t("(×{count}, decays)", { count: bonusMax })}` : ""}
                              </span>
                            )}
                          </span>
                        </span>
                      </HoverCard>
                    )}
                  </div>
                  {cols.map((col) => (
                    <div
                      key={col.id}
                      className={`flex items-center justify-center py-2 ${
                        col.isViewer ? `${pinBase} bg-osrs-surface-2` : colBase
                      }`}
                      style={col.isViewer ? { left: railW } : undefined}
                    >
                      {!preview && (
                        <SetCell
                          set={row.set}
                          gatingGroups={row.gatingGroups}
                          team={setTeams?.get(col.id)}
                          col={col}
                          wide={iconTabs}
                        />
                      )}
                    </div>
                  ))}
                </div>
              );
            }

            if (row.kind === "group") {
              return (
                <div
                  key={`group-${row.set.task_id}-${row.groupIdx}`}
                  className="bg-osrs-surface-1 border-osrs-bronze/10 border-t"
                  style={{ ...rowBase, contentVisibility: "auto", containIntrinsicSize: "auto 40px" }}
                >
                  {preview ? (
                    <div className={`${railBase} bg-osrs-surface-1 flex items-center gap-1.5 py-1.5 pl-6 pr-3`}>
                      <BossArt src={groupImg(row.group)} size={compact ? 20 : 26} />
                      <span className="text-osrs-parchment-dark/70 min-w-0 truncate text-xs font-medium">
                        {row.group.label || row.group.npcs[0] || "—"}
                      </span>
                    </div>
                  ) : (
                    <HoverCard
                      className={`${railBase} bg-osrs-surface-1 flex cursor-help items-center gap-1.5 py-1.5 pl-6 pr-3`}
                      width={300}
                      content={<SectionInfoCard set={row.set} groupIdx={row.groupIdx} />}
                    >
                      <BossArt src={groupImg(row.group)} size={compact ? 20 : 26} />
                      <span className="text-osrs-parchment-dark/70 min-w-0 flex-1 truncate text-xs font-medium">
                        {row.group.label || row.group.npcs[0] || "—"}
                      </span>
                      {row.group.bonus_points > 0 && (
                        <span className="text-osrs-parchment-dark/50 text-[10px] tabular-nums">
                          +{fmt(row.group.bonus_points)}
                        </span>
                      )}
                    </HoverCard>
                  )}
                  {cols.map((col) => {
                    const tg = setTeams?.get(col.id)?.groups[row.groupIdx];
                    const counts = gatingCounts(row.group, tg);
                    const completions = tg?.completions ?? 0;
                    return (
                      <div
                        key={col.id}
                        className={`flex items-center justify-center py-1.5 ${
                          col.isViewer ? `${pinBase} bg-osrs-surface-1` : colBase
                        }`}
                        style={col.isViewer ? { left: railW } : undefined}
                        title={
                          preview
                            ? undefined
                            : t("{group} — {team}: {status}", {
                                group: row.group.label || row.group.npcs[0] || t("Group"),
                                team: col.name,
                                status:
                                  completions > 0
                                    ? completions > 1
                                      ? t("cleared {count}× (each repeat scores less)", {
                                          count: completions,
                                        })
                                      : t("cleared {count}×", { count: completions })
                                    : t("{got}/{of} pieces collected", {
                                        got: counts.got,
                                        of: counts.of,
                                      }),
                              })
                        }
                      >
                        {!preview && (
                          <TallyBoxes
                            got={counts.got}
                            of={counts.of}
                            completions={completions}
                            color={col.color}
                            wide={iconTabs}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            }

            const max = maxAwardsOf(row.item);
            const isPet = row.item.source === "pet";
            return (
              <div
                key={`item-${row.set.task_id}-${row.groupIdx}-${row.itemIdx}`}
                className="border-osrs-bronze/10 bg-osrs-surface-1 border-t"
                style={{
                  ...rowBase,
                  contentVisibility: "auto",
                  containIntrinsicSize: iconTabs ? "auto 48px" : "auto 37px",
                }}
              >
                {(() => {
                  const railInner = (
                    <>
                      {/* Points-per-first-receipt: dropped on phones to save
                          width (still in the hover card). */}
                      {!compact && (
                        <span className="text-osrs-parchment-dark/60 w-7 shrink-0 text-right text-xs tabular-nums">
                          {fmt(row.item.points)}
                        </span>
                      )}
                      <IconCluster
                        ids={iconIdsOf(row.item)}
                        size={compact ? 18 : 22}
                        max={compact ? 3 : 4}
                        metric={metricSource(row.item)}
                      />
                      {/* Name on top; the pet / bonus tag sits BELOW it. */}
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className={`text-osrs-parchment truncate ${compact ? "text-xs" : "text-sm"}`}>
                          {row.item.item_name}
                          {(row.item.required ?? 1) > 1 && (
                            <span className="text-osrs-parchment-dark/45 ml-1 text-[11px]">
                              ×{row.item.required}
                            </span>
                          )}
                        </span>
                        {isMetricItem(row.item) && (
                          <span className="text-osrs-parchment-dark/50 text-[10px]">
                            {metricStepLabel(row.item, t)}
                          </span>
                        )}
                        {(isPet || !row.gates) && (
                          <span className="mt-0.5 flex items-center gap-1">
                            {isPet && (
                              <span className="text-osrs-gold/70 ring-osrs-gold/30 rounded px-1 text-[9px] font-medium uppercase tracking-wider ring-1">
                                {t("pet")}
                              </span>
                            )}
                            {!row.gates && (
                              <span className="text-osrs-gold/70 ring-osrs-gold/30 rounded px-1 text-[9px] font-medium uppercase tracking-wider ring-1">
                                {t("bonus")}
                              </span>
                            )}
                          </span>
                        )}
                      </span>
                    </>
                  );
                  const indent = compact
                    ? row.set.groups.length > 1
                      ? "pl-4"
                      : "pl-2"
                    : row.set.groups.length > 1
                      ? "pl-9"
                      : "pl-5";
                  const railCls = `${railBase} bg-osrs-surface-1 flex items-center py-1.5 pr-2 ${
                    compact ? "gap-1.5" : "gap-2"
                  } ${indent}`;
                  return preview ? (
                    <div className={railCls}>{railInner}</div>
                  ) : (
                    <HoverCard
                      className={`${railCls} cursor-help`}
                      width={300}
                      content={<ItemInfoCard item={row.item} set={row.set} />}
                    >
                      {railInner}
                    </HoverCard>
                  );
                })()}
                {cols.map((col) => {
                  const prog = setTeams?.get(col.id)?.groups[row.groupIdx]?.items[row.itemIdx];
                  const cell = (
                    <ReceiptCell
                      count={prog?.count ?? 0}
                      max={max}
                      color={col.color}
                      iconId={iconTabs ? row.item.item_id : null}
                      iconSize={iconSize}
                      wide={iconTabs}
                    />
                  );
                  return (
                    <div
                      key={col.id}
                      className={`flex items-center justify-center ${iconTabs ? "px-2 py-2" : "py-1.5"} ${
                        col.isViewer ? `${pinBase} bg-osrs-surface-1` : colBase
                      }`}
                      style={col.isViewer ? { left: railW } : undefined}
                    >
                      {preview ? (
                        cell
                      ) : (
                        <HoverCard
                          className="flex w-full cursor-help items-center justify-center"
                          width={320}
                          content={
                            <LootSweepReceiptCard
                              eventId={eventId}
                              set={row.set}
                              item={row.item}
                              groupIdx={row.groupIdx}
                              team={{ id: col.id, name: col.name, color: col.color }}
                              count={prog?.count ?? 0}
                              banked={prog?.points ?? 0}
                              fetchReceipts={fetchReceipts}
                              onOpenPlayer={onOpenPlayer}
                              openLink={openLink}
                            />
                          }
                        >
                          {cell}
                        </HoverCard>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {preview && (
        <p className="text-osrs-parchment-dark/40 text-xs">
          {t("No teams yet — each team's progress appears as a column once teams are added.")}
        </p>
      )}
    </div>
  );
}
