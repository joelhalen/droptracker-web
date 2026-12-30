/**
 * Event site renderer (web186a): an event's page layout, drawn on its own
 * address ({sub}.osrs.site) and in the builder preview on droptracker.io.
 *
 * Every data block reads the event the page belongs to; no block names an
 * event of its own. Links that leave the page go to the event on
 * droptracker.io by absolute URL, since the tenant host only serves the
 * page itself (plus /players/{id}, which next.config.ts rewrites).
 */
import type { ReactNode } from "react";
import {
  PageBlockSchema,
  type EventDetail,
  type EventStatKey,
  type PageBlock,
  type PageLayout,
} from "@droptracker/api-types";
import { StatTile } from "@/components/ui";
import { api } from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import type { Translator } from "@/lib/i18n";
import { BLOCK_DEF } from "@/lib/page-layout/catalog";
import { eventUsesPoints, teamColorMap } from "@/lib/events";
import { isSoloEvent } from "@/lib/event-scale";
import { BingoBoard } from "@/components/bingo-board";
import { EventBoardView } from "@/components/event-board-view";
import { ConquestView } from "@/components/conquest-view";
import { LootSweepMatrix } from "@/components/loot-sweep-matrix";
import { Markdown } from "@/components/markdown";
import { BannerFrame, BlockSlot, LayoutFrame, LayoutGrid, LIGHT_SURFACES, PreviewPlaceholder } from "./frame";
import { renderSharedBlock } from "./shared-blocks";
import { EventCountdown } from "./event-countdown";

export type EventPageContext = {
  event: EventDetail;
  /** The event on droptracker.io (absolute): sign-up, full standings. */
  eventUrl: string;
};

const EMPTY_HINT: Partial<Record<PageBlock["type"], string>> = {
  event_stats: "None of the picked tiles apply to this event.",
  event_team_standings: "Standings appear once teams are formed.",
  event_board: "This event has no board to show yet.",
  event_leaderboard: "The leaderboard fills in as players score.",
  event_feed: "Completions show here as they happen.",
  event_teams: "Teams appear once they are formed.",
  event_rules: "Write your rules in the block settings.",
  markdown: "Write some text in the block settings.",
  image: "Add an image link in the block settings.",
  buttons: "Add a button in the block settings.",
};

const ALIGN_TEXT = { left: "text-left", center: "text-center", right: "text-right" } as const;
const ALIGN_FLEX = { left: "justify-start", center: "justify-center", right: "justify-end" } as const;

function formatDate(ts: number | null): string | null {
  if (!ts) return null;
  return new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Date plus the GMT time, when the event doesn't start or end on a midnight
 * ("15 Jan 2027, 18:00 GMT"). Kick-off times are the whole point of a header. */
function formatDateTime(ts: number | null): string | null {
  const date = formatDate(ts);
  if (!date || !ts || ts % 86400 === 0) return date;
  const time = new Date(ts * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${date}, ${time} GMT`;
}

function fmtScore(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2);
}

/** Teams best first. */
function rankedTeams(event: EventDetail) {
  return [...event.teams].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

/** droptracker.io's origin, from the event's absolute URL. */
function siteOrigin(eventUrl: string): string {
  try {
    return new URL(eventUrl).origin;
  } catch {
    return "";
  }
}

/** The same colour a team has on the event's board and team pages. */
function teamColours(event: EventDetail): (teamId: number) => string {
  const map = teamColorMap([...event.teams].sort((a, b) => a.id - b.id));
  return (id) => map.get(id) ?? "#c8a165";
}

/* --- header -------------------------------------------------------------------------------------- */

function statusLabel(t: Translator, event: EventDetail): string {
  if (event.status === "active") return t("Live now");
  if (event.status === "past") return t("Finished");
  return t("Coming soon");
}

function EventHero({
  block,
  ctx,
  theme,
  t,
}: {
  block: Extract<PageBlock, { type: "event_hero" }>;
  ctx: EventPageContext;
  theme: PageLayout["theme"];
  t: Translator;
}) {
  const { event } = ctx;
  const start = formatDateTime(event.starts_at);
  const end = formatDateTime(event.ends_at);
  const body = (
    <div className={`flex w-full flex-col gap-3 ${ALIGN_TEXT[block.align]}`}>
      <div className={`flex flex-wrap items-center gap-2 ${ALIGN_FLEX[block.align]}`}>
        <span className="bg-osrs-bronze/40 text-osrs-parchment rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase">
          {statusLabel(t, event)}
        </span>
        {block.show_countdown && event.status !== "past" && (
          <EventCountdown startsAt={event.starts_at} endsAt={event.ends_at} />
        )}
      </div>
      <h1 className="font-osrs text-osrs-gold-bright text-4xl leading-tight sm:text-5xl">{event.name}</h1>
      {block.tagline && <p className="text-osrs-parchment text-lg">{block.tagline}</p>}
      {block.show_dates && (start || end) && (
        <p className="text-osrs-parchment-dark/80 text-sm">{[start, end].filter(Boolean).join(" – ")}</p>
      )}
      {theme.show_description && event.description && (
        <div className={`max-w-3xl ${block.align === "center" ? "mx-auto" : block.align === "right" ? "ml-auto" : ""}`}>
          <Markdown mentions={{}}>{event.description}</Markdown>
        </div>
      )}
    </div>
  );
  if (theme.header_style === "banner") return <BannerFrame theme={theme}>{body}</BannerFrame>;
  return <header className="rise-in py-4">{body}</header>;
}

/* --- at a glance --------------------------------------------------------------------------------- */

const STAT_COLS: Record<string, string> = {
  "2": "grid-cols-2",
  "3": "grid-cols-2 sm:grid-cols-3",
  "4": "grid-cols-2 sm:grid-cols-4",
};

function autoStatCols(n: number): string {
  if (n >= 4) return "grid-cols-2 sm:grid-cols-4";
  if (n === 3) return "grid-cols-2 sm:grid-cols-3";
  return "grid-cols-2";
}

function shortDate(ts: number): string {
  return new Date(ts * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Whole days between two timestamps, as a tile value ("12 days"). */
function lengthLabel(t: Translator, startsAt: number, endsAt: number): string | null {
  const days = Math.round((endsAt - startsAt) / 86400);
  if (days >= 1) return t.plural(days, "{count} day", "{count} days");
  const hours = Math.max(1, Math.round((endsAt - startsAt) / 3600));
  return t.plural(hours, "{count} hour", "{count} hours");
}

/** Event facts as stat tiles. A tile that doesn't apply (no sweep, no pot,
 * no deadline) is dropped rather than shown as a dash. */
async function EventStats({
  block,
  ctx,
  t,
}: {
  block: Extract<PageBlock, { type: "event_stats" }>;
  ctx: EventPageContext;
  t: Translator;
}) {
  const { event } = ctx;
  const want = new Set<EventStatKey>(block.stats);
  const sweep =
    event.kind === "loot_sweep" && !event.tasks_hidden && (want.has("sweep_sets") || want.has("sweep_items"))
      ? await api.eventLootSweep(event.id).catch(() => null)
      : null;
  const clans = event.mode === "clan_vs_clan";
  const nowSec = Math.floor(Date.now() / 1000);

  const tile = (key: EventStatKey): ReactNode => {
    switch (key) {
      case "teams":
        return <StatTile key={key} label={clans ? t("Clans entered") : t("Teams")} value={event.teams.length.toLocaleString("en-US")} />;
      case "players": {
        const players = event.teams.reduce((n, team) => n + (team.member_count ?? 0), 0);
        return players > 0 ? <StatTile key={key} label={t("Players")} value={players.toLocaleString("en-US")} /> : null;
      }
      case "starts":
        return event.starts_at ? <StatTile key={key} label={t("Starts")} value={shortDate(event.starts_at)} /> : null;
      case "ends":
        return event.ends_at ? <StatTile key={key} label={t("Ends")} value={shortDate(event.ends_at)} /> : null;
      case "duration": {
        const len = event.starts_at && event.ends_at ? lengthLabel(t, event.starts_at, event.ends_at) : null;
        return len ? <StatTile key={key} label={t("Length")} value={len} /> : null;
      }
      case "signups_close": {
        if (event.status === "past") return null;
        const at = event.signups_close_at ?? null;
        const closed = event.signups_open === false || (at != null && at <= nowSec);
        if (!closed && at == null) return null;
        return <StatTile key={key} label={t("Sign-ups close")} value={closed ? t("Closed") : shortDate(at as number)} />;
      }
      case "roster_min":
        return clans && event.clan_roster_min ? (
          <StatTile key={key} label={t("Roster minimum")} value={t.plural(event.clan_roster_min, "{count} player", "{count} players")} />
        ) : null;
      case "tasks":
        return event.kind !== "loot_sweep" && !event.tasks_hidden && event.tasks.length > 0 ? (
          <StatTile key={key} label={t("Tasks")} value={event.tasks.length.toLocaleString("en-US")} />
        ) : null;
      case "sweep_sets":
        return sweep && sweep.sets.length > 0 ? (
          <StatTile key={key} label={t("Sets to sweep")} value={sweep.sets.length.toLocaleString("en-US")} />
        ) : null;
      case "sweep_items": {
        const items = sweep ? sweep.sets.reduce((n, set) => n + set.groups.reduce((m, g) => m + g.items.length, 0), 0) : 0;
        return items > 0 ? <StatTile key={key} label={t("Items that score")} value={items.toLocaleString("en-US")} /> : null;
      }
      case "prize_pot": {
        const pot = event.prize_pot;
        return pot?.enabled && pot.advertise && pot.total.value > 0 ? (
          <StatTile key={key} label={t("Prize pot")} value={pot.total.value_formatted} />
        ) : null;
      }
      default:
        return null;
    }
  };

  const tiles = block.stats.map(tile).filter(Boolean);
  if (tiles.length === 0) return null;
  return (
    <div data-pl-stats={block.tile_style} className={`stagger-children grid gap-3 ${STAT_COLS[block.columns] ?? autoStatCols(tiles.length)}`}>
      {tiles}
    </div>
  );
}

/* --- data blocks --------------------------------------------------------------------------------- */

function TeamStandings({
  block,
  ctx,
  t,
}: {
  block: Extract<PageBlock, { type: "event_team_standings" }>;
  ctx: EventPageContext;
  t: Translator;
}) {
  const { event } = ctx;
  if (event.teams.length === 0) return null;
  const colour = teamColours(event);
  // Before anyone scores, a 1-to-N ranking on zero points is noise: list the
  // field without ranks or scores and say when scoring starts.
  const unscored = event.status !== "active" && event.status !== "past" && event.teams.every((tm) => tm.score === 0);
  const points = !unscored && eventUsesPoints(event);
  const ranked = rankedTeams(event).slice(0, block.limit);
  const top = Math.max(1, ...ranked.map((team) => team.score));
  const start = formatDateTime(event.starts_at);
  return (
    <ol className="space-y-2">
      {unscored && start && (
        <li className="text-osrs-parchment-dark/70 pb-1 text-sm">{t("Scores start counting on {date}.", { date: start })}</li>
      )}
      {ranked.map((team, rank) => (
        <li key={team.id}>
          <div className="flex items-center gap-3">
            {!unscored && <span className="text-osrs-parchment-dark/70 w-6 text-right text-sm tabular-nums">{rank + 1}</span>}
            <span className="size-3 shrink-0 rounded-full" style={{ background: colour(team.id) }} />
            <span className="min-w-0 flex-1 truncate font-medium">{team.name}</span>
            {points && <span className="text-osrs-gold-bright font-semibold tabular-nums">{fmtScore(team.score)}</span>}
          </div>
          {block.show_progress && points && (
            <div className="bg-osrs-surface-3/60 mt-1 ml-9 h-1.5 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(2, (team.score / top) * 100)}%`, background: colour(team.id) }}
              />
            </div>
          )}
        </li>
      ))}
      {event.teams.length > ranked.length && (
        <li className="pt-1 text-right text-xs">
          <a href={`${ctx.eventUrl}/teams`} className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright">
            {t("All {count} teams →", { count: event.teams.length })}
          </a>
        </li>
      )}
    </ol>
  );
}

async function EventBoardBlock({ ctx }: { ctx: EventPageContext }) {
  const { event } = ctx;
  const live = event.status === "active";
  if (event.kind === "board_game") {
    const board = await api.eventBoard(event.id).catch(() => null);
    if (!board) return null;
    return <EventBoardView event={event} initialBoard={board} viewerTeamId={null} />;
  }
  if (event.kind === "conquest") {
    const map = await api.eventConquest(event.id).catch(() => null);
    if (!map) return null;
    return <ConquestView eventId={event.id} initial={map} live={live} viewerTeamId={null} />;
  }
  if (event.kind === "loot_sweep" && !event.tasks_hidden) {
    const sweep = await api.eventLootSweep(event.id).catch(() => null);
    if (!sweep) return null;
    return <LootSweepMatrix eventId={event.id} initial={sweep} live={live} viewerTeamId={null} />;
  }
  if (event.bingo) {
    return (
      <BingoBoard
        board={event.bingo}
        teams={event.teams.map((team) => ({ id: team.id, name: team.name, color: team.color }))}
        tasks={event.tasks}
        eventId={event.id}
        live={live}
        progress={event.progress}
        solo={isSoloEvent(event)}
      />
    );
  }
  return null;
}

async function PlayerLeaderboard({
  block,
  ctx,
  t,
}: {
  block: Extract<PageBlock, { type: "event_leaderboard" }>;
  ctx: EventPageContext;
  t: Translator;
}) {
  const data = await api.eventPlayers(ctx.event.id).catch(() => null);
  const players = (data?.players ?? [])
    .filter((p) => p.points > 0 || p.completions > 0)
    .sort((a, b) => b.points - a.points || b.completions - a.completions)
    .slice(0, block.limit);
  if (players.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-osrs-parchment-dark/60 text-left text-xs uppercase">
          <th className="w-8 pb-2 font-medium">#</th>
          <th className="pb-2 font-medium">{t("Player")}</th>
          <th className="pb-2 text-right font-medium">{t("Points")}</th>
        </tr>
      </thead>
      <tbody>
        {players.map((p, i) => (
          <tr key={`${p.player_id ?? p.player_name}`} className="border-osrs-bronze/15 border-t">
            <td className="py-1.5 tabular-nums">{i + 1}</td>
            <td className="py-1.5">
              {p.player_id ? (
                <a href={`/players/${p.player_id}`} className="hover:text-osrs-gold-bright">
                  {p.player_name}
                </a>
              ) : (
                p.player_name
              )}
              {p.team_name && <span className="text-osrs-parchment-dark/55 ml-2 text-xs">{p.team_name}</span>}
            </td>
            <td className="text-osrs-gold-bright py-1.5 text-right font-semibold tabular-nums">{fmtScore(p.points)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function CompletionFeed({
  block,
  ctx,
  t,
}: {
  block: Extract<PageBlock, { type: "event_feed" }>;
  ctx: EventPageContext;
  t: Translator;
}) {
  const history = await api.eventCompletionHistory(ctx.event.id, { mode: "completions" }).catch(() => null);
  const entries = (history?.entries ?? []).filter((e) => !e.hidden).slice(0, block.limit);
  if (entries.length === 0) return null;
  return (
    <ul className="space-y-2 text-sm">
      {entries.map((e) => (
        <li key={e.completion_id} className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1">
            <span className="font-medium">{e.player_name ?? t("Someone")}</span>{" "}
            <span className="text-osrs-parchment-dark/70">{t("completed")}</span>{" "}
            <span>{e.task_label ?? e.matched_target ?? t("a task")}</span>
            {e.team_name && <span className="text-osrs-parchment-dark/55 ml-1 text-xs">({e.team_name})</span>}
          </span>
          {e.points > 0 && <span className="text-osrs-gold-bright shrink-0 tabular-nums">+{fmtScore(e.points)}</span>}
        </li>
      ))}
    </ul>
  );
}

function TeamsList({
  block,
  ctx,
}: {
  block: Extract<PageBlock, { type: "event_teams" }>;
  ctx: EventPageContext;
}) {
  const { event } = ctx;
  if (event.teams.length === 0) return null;
  const colour = teamColours(event);
  return (
    // Fits as many columns as the slot allows, so names don't truncate in a third-width slot.
    <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
      {[...event.teams].sort((a, b) => a.name.localeCompare(b.name)).map((team) => (
        <div key={team.id} className="border-osrs-bronze/25 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium">
            <span className="size-3 shrink-0 rounded-full" style={{ background: colour(team.id) }} />
            {/* A clan-vs-clan team is a clan: link its page on droptracker.io. */}
            {team.group_id != null ? (
              <a href={`${siteOrigin(ctx.eventUrl)}/groups/${team.group_id}`} className="hover:text-osrs-gold-bright truncate">
                {team.name}
              </a>
            ) : (
              <span className="truncate">{team.name}</span>
            )}
            {team.chat_tag && (
              <span className="bg-osrs-bronze/25 text-osrs-parchment-dark/80 rounded px-1.5 text-[10px] tracking-wide uppercase">
                {team.chat_tag}
              </span>
            )}
            {team.member_count > 0 && (
              <span className="text-osrs-parchment-dark/55 ml-auto text-xs tabular-nums">{team.member_count}</span>
            )}
          </div>
          {block.show_members && team.members && team.members.length > 0 && (
            <p className="text-osrs-parchment-dark/75 mt-2 text-xs leading-relaxed">
              {team.members.map((m) => m.player_name).join(", ")}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function Rules({
  block,
  ctx,
  light,
}: {
  block: Extract<PageBlock, { type: "event_rules" }>;
  ctx: EventPageContext;
  light: boolean;
}) {
  const parts = [block.show_description ? ctx.event.description : null, block.body].filter(
    (p): p is string => !!p && !!p.trim(),
  );
  if (parts.length === 0) return null;
  return <Markdown tone={light ? "ink" : "default"} mentions={{}}>{parts.join("\n\n")}</Markdown>;
}

function SignUp({ block, ctx }: { block: Extract<PageBlock, { type: "event_signup" }>; ctx: EventPageContext }) {
  if (ctx.event.status === "past") return null;
  return (
    <div className={`flex ${ALIGN_FLEX[block.align]}`}>
      <a href={ctx.eventUrl} className="pl-btn-osrs" rel="noopener">
        {block.label || "Sign up"}
      </a>
    </div>
  );
}

/* --- page ---------------------------------------------------------------------------------------- */

/** A block's content, or null when it has nothing to show. The blocks are
 * CALLED, not mounted as <Element />: an element is always truthy, so an empty
 * block (no completions yet, no players scored, no rules written) used to
 * draw its card frame around nothing. Calling them lets the page leave it out. */
async function renderEventBlock(
  block: PageBlock,
  ctx: EventPageContext,
  light: boolean,
  t: Translator,
): Promise<ReactNode | null> {
  switch (block.type) {
    case "event_stats":
      return EventStats({ block, ctx, t });
    case "event_team_standings":
      return TeamStandings({ block, ctx, t });
    case "event_board":
      return EventBoardBlock({ ctx });
    case "event_leaderboard":
      return PlayerLeaderboard({ block, ctx, t });
    case "event_feed":
      return CompletionFeed({ block, ctx, t });
    case "event_teams":
      return TeamsList({ block, ctx });
    case "event_rules":
      return Rules({ block, ctx, light });
    case "event_signup":
      return SignUp({ block, ctx });
    default: {
      const shared = renderSharedBlock(block, { light });
      return shared === undefined ? null : shared;
    }
  }
}

export async function EventPageView({
  layout,
  ctx,
  preview = false,
}: {
  layout: PageLayout;
  ctx: EventPageContext;
  preview?: boolean;
}) {
  const t = await getT();
  let hero: ReactNode = null;
  const parsedBlocks = layout.blocks.flatMap((raw) => {
    const parsed = PageBlockSchema.safeParse(raw);
    if (!parsed.success) return [];
    const def = BLOCK_DEF[parsed.data.type];
    if (!def || (def.scope !== "event" && def.scope !== "both")) return [];
    return [{ block: parsed.data, def }];
  });
  // Blocks fetch their own data: resolve them together, not one after another.
  const contents = await Promise.all(
    parsedBlocks.map(({ block }) =>
      block.type === "event_hero" ? null : renderEventBlock(block, ctx, LIGHT_SURFACES.has(block.surface), t),
    ),
  );
  const blocks: ReactNode[] = [];
  parsedBlocks.forEach(({ block, def }, i) => {
    if (block.type === "event_hero") {
      // The header sits above the grid, like the group page's own header,
      // and still takes a slot in the preview so it can be clicked.
      hero = (
        <BlockSlot key={block.id} id={block.id} label={t(def.label)} width="full" surface="plain" hideOn={block.hide_on} preview={preview}>
          <EventHero block={block} ctx={ctx} theme={layout.theme} t={t} />
        </BlockSlot>
      );
      return;
    }
    let content = contents[i];
    if (content == null) {
      if (!preview) return;
      content = <PreviewPlaceholder label={t(def.label)} hint={t(EMPTY_HINT[block.type] ?? "Nothing to show yet.")} />;
    }
    blocks.push(
      <BlockSlot
        key={block.id}
        id={block.id}
        label={t(def.label)}
        width={block.width}
        surface={block.surface}
        title={block.title ? t(block.title) : block.title}
        hideOn={block.hide_on}
        preview={preview}
      >
        {content}
      </BlockSlot>,
    );
  });
  return (
    <LayoutFrame theme={layout.theme} preview={preview}>
      {hero ?? <EventHero block={DEFAULT_HERO} ctx={ctx} theme={layout.theme} t={t} />}
      <LayoutGrid>{blocks}</LayoutGrid>
    </LayoutFrame>
  );
}

/** A page whose owner removed the header still names its event. */
const DEFAULT_HERO = {
  id: "default-hero",
  type: "event_hero",
  title: null,
  width: "full",
  surface: "plain",
  hide_on: "none",
  tagline: "",
  show_dates: true,
  show_countdown: false,
  align: "center",
} as Extract<PageBlock, { type: "event_hero" }>;
