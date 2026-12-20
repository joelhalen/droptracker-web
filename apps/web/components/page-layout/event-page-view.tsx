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
import { PageBlockSchema, type EventDetail, type PageBlock, type PageLayout } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { getT } from "@/lib/i18n/server";
import type { Translator } from "@/lib/i18n";
import { BLOCK_DEF } from "@/lib/page-layout/catalog";
import { eventUsesPoints } from "@/lib/events";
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

function fmtScore(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(2);
}

/** Teams best first, keeping each team's index so its colour matches the board's palette. */
function rankedTeams(event: EventDetail) {
  return event.teams
    .map((team, index) => ({ team, index }))
    .sort((a, b) => b.team.score - a.team.score || a.team.name.localeCompare(b.team.name));
}

const PALETTE = ["#e0b44a", "#5fa8d3", "#d36a5f", "#6fbf73", "#b07cd8", "#e08a3c", "#4fc1b5", "#d65fa0"];
const teamColour = (color: string | null | undefined, index: number) => color || PALETTE[index % PALETTE.length];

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
  const start = formatDate(event.starts_at);
  const end = formatDate(event.ends_at);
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
          <Markdown>{event.description}</Markdown>
        </div>
      )}
    </div>
  );
  if (theme.header_style === "banner") return <BannerFrame theme={theme}>{body}</BannerFrame>;
  return <header className="rise-in py-4">{body}</header>;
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
  const points = eventUsesPoints(event);
  const ranked = rankedTeams(event).slice(0, block.limit);
  const top = Math.max(1, ...ranked.map((r) => r.team.score));
  return (
    <ol className="space-y-2">
      {ranked.map(({ team, index }, rank) => (
        <li key={team.id}>
          <div className="flex items-center gap-3">
            <span className="text-osrs-parchment-dark/70 w-6 text-right text-sm tabular-nums">{rank + 1}</span>
            <span className="size-3 shrink-0 rounded-full" style={{ background: teamColour(team.color, index) }} />
            <span className="min-w-0 flex-1 truncate font-medium">{team.name}</span>
            {points && <span className="text-osrs-gold-bright font-semibold tabular-nums">{fmtScore(team.score)}</span>}
          </div>
          {block.show_progress && points && (
            <div className="bg-osrs-surface-3/60 mt-1 ml-9 h-1.5 overflow-hidden rounded-full">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(2, (team.score / top) * 100)}%`, background: teamColour(team.color, index) }}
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
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {event.teams.map((team, index) => (
        <div key={team.id} className="border-osrs-bronze/25 rounded-md border p-3">
          <div className="flex items-center gap-2 font-medium">
            <span className="size-3 rounded-full" style={{ background: teamColour(team.color, index) }} />
            <span className="truncate">{team.name}</span>
            <span className="text-osrs-parchment-dark/55 ml-auto text-xs tabular-nums">{team.member_count}</span>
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
  return <Markdown tone={light ? "ink" : "default"}>{parts.join("\n\n")}</Markdown>;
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

function renderEventBlock(block: PageBlock, ctx: EventPageContext, light: boolean, t: Translator): ReactNode | null {
  switch (block.type) {
    case "event_team_standings":
      return <TeamStandings block={block} ctx={ctx} t={t} />;
    case "event_board":
      return <EventBoardBlock ctx={ctx} />;
    case "event_leaderboard":
      return <PlayerLeaderboard block={block} ctx={ctx} t={t} />;
    case "event_feed":
      return <CompletionFeed block={block} ctx={ctx} t={t} />;
    case "event_teams":
      return ctx.event.teams.length ? <TeamsList block={block} ctx={ctx} /> : null;
    case "event_rules":
      return <Rules block={block} ctx={ctx} light={light} />;
    case "event_signup":
      return ctx.event.status === "past" ? null : <SignUp block={block} ctx={ctx} />;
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
  const blocks: ReactNode[] = [];
  for (const raw of layout.blocks) {
    const parsed = PageBlockSchema.safeParse(raw);
    if (!parsed.success) continue;
    const block = parsed.data;
    const def = BLOCK_DEF[block.type];
    if (!def || (def.scope !== "event" && def.scope !== "both")) continue;
    if (block.type === "event_hero") {
      // The header sits above the grid, like the group page's own header,
      // and still takes a slot in the preview so it can be clicked.
      hero = (
        <BlockSlot key={block.id} id={block.id} label={t(def.label)} width="full" surface="plain" hideOn={block.hide_on} preview={preview}>
          <EventHero block={block} ctx={ctx} theme={layout.theme} t={t} />
        </BlockSlot>
      );
      continue;
    }
    const light = LIGHT_SURFACES.has(block.surface);
    let content = renderEventBlock(block, ctx, light, t);
    if (content == null) {
      if (!preview) continue;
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
  }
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
