/**
 * A group's public page, rendered from a layout (web137a).
 *
 * Every group page goes through here: a published custom layout, or the
 * standard one from lib/page-layout/catalog.ts. The header (icon, name, tier
 * badge, description, admin shortcut) is fixed and always first, so every
 * clan page keeps the site's identity in the same place. Everything below it
 * is the layout's blocks.
 *
 * A block with nothing to show is left out for visitors (a quiet month should
 * not fill the page with empty boxes). In the builder preview it renders a
 * dashed placeholder instead, so the editor can still see and select it.
 */
import { BossShowcase, TrophyShelf } from "@/app/(site)/f5/profile-3d";
import type { ReactNode } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  PageBlockSchema,
  type GroupProfile,
  type PageBlock,
  type PageLayout,
  type PageTheme,
} from "@droptracker/api-types";
import type { api } from "@/lib/api";
import { groupEventsHref, hasGroupEvents, type GroupEvents } from "@/lib/group-events";
import { BLOCK_DEF, boardPeriods } from "@/lib/page-layout/catalog";
import { msg, type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { GroupBankPanel } from "@/components/group-bank-panel";
import { GroupSupportCard } from "@/components/group-support-card";
import { LiveDropTicker } from "@/components/live-drop-ticker";
import { RecordsShowcase, TopPlayersList } from "@/components/profile-stats";
import { SubmissionList } from "@/components/submission-list";
import { NameTile, TierBadge } from "@/components/ui";
import {
  AnnouncementsBlock,
  EventStandingsBlock,
  LeaderboardBlock,
  LootboardBlock,
  MemberRosterBlock,
  NpcBoardBlock,
  PbBoardBlock,
  RecapBlock,
  WomAchievementsBlock,
} from "@/components/site-blocks/renderer";
import {
  ClanLogBlock,
  EventsListBlock,
  GroupStats,
  HighlightsBlock,
  PointsBlock,
  PvpSummaryBlock,
  StandoutsBlock,
} from "./group-data-blocks";
import { BannerFrame, BlockSlot, LayoutFrame, LayoutGrid, LIGHT_SURFACES, PreviewPlaceholder } from "./frame";
import { LinkRow, renderSharedBlock, type LinkItem } from "./shared-blocks";

type Api = typeof api;

export type GroupPageContext = {
  group: GroupProfile;
  /** Pretty base for the group's own sub-pages (slug or id). */
  base: string;
  subSummary: Awaited<ReturnType<Api["groupSubscriptionSummary"]>> | null;
  bank: Awaited<ReturnType<Api["groupBank"]>> | null;
  latestRecap: string | null;
  signedIn: boolean;
  manage: { href: string; label: string } | null;
  /** The group's public live and past events (suggestion #210). */
  events: GroupEvents;
};

function GroupHeader({ ctx, theme }: { ctx: GroupPageContext; theme: PageTheme }) {
  const { group, manage } = ctx;
  const centered = theme.header_style === "centered";
  const banner = theme.header_style === "banner";
  const description = theme.show_description ? group.description : null;

  const icon = group.icon_url ? (
    // Plain <img>: admin-uploaded GIF icons stay animated.
    <img
      src={group.icon_url}
      alt=""
      width={56}
      height={56}
      className={`border-osrs-bronze/40 shrink-0 rounded-xl border object-cover ${banner ? "size-20 shadow-lg" : "size-14"}`}
    />
  ) : (
    <NameTile name={group.name} size="lg" flair={group.flair?.style} />
  );

  const manageLink = manage && (
    <Link
      href={manage.href as Route}
      className="border-osrs-gold/60 text-osrs-gold-bright hover:bg-osrs-gold/15 inline-flex shrink-0 items-center gap-1.5 rounded border px-3 py-1.5 text-sm font-medium"
    >
      <span aria-hidden>⚙</span> {manage.label}
    </Link>
  );

  const title = (
    <div className={`flex flex-wrap items-center gap-2 ${centered ? "justify-center" : ""}`}>
      <h1 className={`text-osrs-gold text-3xl font-bold ${banner ? "drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" : ""}`}>
        {group.name}
      </h1>
      {group.flair && <TierBadge tierKey={group.flair.tier_key} name={group.flair.tier_name} />}
    </div>
  );

  if (banner) {
    return (
      <BannerFrame theme={theme} aside={manageLink}>
        <div className="flex min-w-0 items-end gap-4">
          {icon}
          <div className="min-w-0">
            {title}
            {description && <p className="max-w-2xl text-sm text-white/85 sm:text-base">{description}</p>}
          </div>
        </div>
      </BannerFrame>
    );
  }

  if (centered) {
    return (
      <header className="rise-in flex flex-col items-center gap-3 text-center">
        {icon}
        {title}
        {description && <p className="text-osrs-parchment-dark/80 max-w-2xl">{description}</p>}
        {manageLink}
      </header>
    );
  }

  return (
    <header className="rise-in flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        {icon}
        <div className="min-w-0">
          {title}
          {description && <p className="text-osrs-parchment-dark/80 max-w-2xl">{description}</p>}
        </div>
      </div>
      {manageLink}
    </header>
  );
}

function groupLinks(ctx: GroupPageContext, keys: readonly string[], t: Translator): LinkItem[] {
  const { group, base } = ctx;
  const all: Record<string, LinkItem | null> = {
    lootboard: { key: "lootboard", label: t("Lootboard"), href: `${base}/lootboard` },
    stats: { key: "stats", label: t("Clan stats"), href: `${base}/stats` },
    clan_log: { key: "clan_log", label: t("Clan Log"), href: `${base}/log` },
    personal_bests: { key: "personal_bests", label: t("Personal bests"), href: `${base}/personal-bests` },
    pvp: { key: "pvp", label: t("PvP"), href: `${base}/pvp` },
    points:
      group.points_enabled !== false
        ? { key: "points", label: t("Points"), href: `${base}/points/leaderboard` }
        : null,
    recaps: ctx.latestRecap
      ? { key: "recaps", label: t("Recaps"), href: `/groups/${group.id}/recap/${ctx.latestRecap}` }
      : null,
    // Only once there is something to list, so it is never a dead end.
    events: hasGroupEvents(ctx.events) ? { key: "events", label: t("Events"), href: groupEventsHref(group) } : null,
    discord: group.discord_url
      ? { key: "discord", label: t("Join Discord"), href: group.discord_url, external: true, accent: true }
      : null,
  };
  return keys.map((k) => all[k]).filter((x): x is LinkItem => x != null);
}

/** Content for one block, or null when it has nothing to show right now. */
function renderGroupBlock(block: PageBlock, ctx: GroupPageContext, light: boolean, t: Translator): ReactNode | null {
  const shared = renderSharedBlock(block, { light });
  if (shared !== undefined) return shared;
  const { group } = ctx;
  switch (block.type) {
    case "group_links":
      return <LinkRow items={groupLinks(ctx, block.items, t)} style={block.style} align={block.align} />;
    case "support_card":
      return ctx.subSummary ? (
        <GroupSupportCard groupId={group.id} summary={ctx.subSummary} signedIn={ctx.signedIn} />
      ) : null;
    case "stats_row":
      return <GroupStats ctx={ctx} stats={block.stats} columns={block.columns} tileStyle={block.tile_style} />;
    case "bank":
      return ctx.bank?.visible && ctx.bank.has_activity ? (
        <GroupBankPanel bank={ctx.bank} manageHref={ctx.bank.can_manage ? `/groups/${group.id}/bank` : null} />
      ) : null;
    case "records":
      return (group.records?.length ?? 0) > 0 ? (
        <RecordsShowcase records={group.records!.slice(0, block.limit)} />
      ) : null;
    case "top_players":
      return (group.top_players?.length ?? 0) > 0 ? (
        <TopPlayersList players={group.top_players!.slice(0, block.limit)} />
      ) : null;
    case "boss_activity":
      return (group.top_bosses?.length ?? 0) > 0 ? (
        <BossShowcase bosses={group.top_bosses!.slice(0, block.limit)} />
      ) : null;
    case "recent_drops":
      return group.recent_submissions.length > 0 ? (
        <>
          <TrophyShelf submissions={group.recent_submissions} showPlayer />
          <SubmissionList submissions={group.recent_submissions.slice(0, block.limit)} showPlayer />
        </>
      ) : null;
    case "lootboard":
      return <LootboardBlock groupId={group.id} period={block.period} />;
    case "pb_board":
      return (
        <PbBoardBlock
          groupId={group.id}
          selections={block.bosses.map((b) => ({ npc_id: b.npc_id, team_sizes: b.team_sizes }))}
          rows={block.rows}
          maxSizes={block.max_sizes}
        />
      );
    case "leaderboard":
      return (
        <LeaderboardBlock
          groupId={group.id}
          limit={block.limit}
          period={block.period}
          periods={boardPeriods(block.period, block.switchable, block.periods)}
        />
      );
    case "npc_board":
      return block.npc_id ? (
        <NpcBoardBlock
          groupId={group.id}
          npcId={block.npc_id}
          period={block.period}
          periods={boardPeriods(block.period, block.switchable, block.periods)}
          limit={block.limit}
        />
      ) : null;
    case "recap":
      return ctx.latestRecap ? <RecapBlock groupId={group.id} period={block.period} /> : null;
    case "announcements":
      return <AnnouncementsBlock groupId={group.id} limit={block.limit} />;
    case "event_standings":
      return <EventStandingsBlock groupId={group.id} eventId={block.event_id ?? undefined} />;
    case "wom_achievements":
      return <WomAchievementsBlock groupId={group.id} limit={block.limit} />;
    case "member_roster":
      return (
        <MemberRosterBlock
          groupId={group.id}
          limit={block.limit}
          sort={block.sort}
          layout={block.layout}
          showRank={block.show_rank}
          sortable={block.sortable}
        />
      );
    case "live_ticker":
      return <LiveDropTicker scope={`group:${group.id}`} />;
    case "clan_log":
      return (
        <ClanLogBlock
          groupId={group.id}
          base={ctx.base}
          view={block.view}
          showCategories={block.show_categories}
          recent={block.recent}
          showLink={block.show_link}
        />
      );
    case "points_leaderboard":
      return (
        <PointsBlock
          group={group}
          base={ctx.base}
          limit={block.limit}
          period={block.period}
          switchable={block.switchable}
          periods={block.periods}
          showLink={block.show_link}
        />
      );
    case "standouts":
      return (
        <StandoutsBlock
          groupId={group.id}
          base={ctx.base}
          period={block.period}
          categories={block.categories}
          depth={block.depth}
          view={block.view}
          showLink={block.show_link}
        />
      );
    case "pvp_summary":
      return (
        <PvpSummaryBlock
          groupId={group.id}
          base={ctx.base}
          period={block.period}
          limit={block.limit}
          showRecent={block.show_recent}
          showLink={block.show_link}
        />
      );
    case "events_list":
      return hasGroupEvents(ctx.events) ? (
        <EventsListBlock
          events={ctx.events}
          show={block.show}
          limit={block.limit}
          allHref={groupEventsHref(group)}
        />
      ) : null;
    case "highlights":
      return <HighlightsBlock scope="group" id={group.id} types={block.types} limit={block.limit} />;
    default:
      return null;
  }
}

const EMPTY_HINT: Partial<Record<string, string>> = {
  support_card: msg("Shows when the group can take contributions."),
  bank: msg("Shows once the clan bank has entries (and isn't private)."),
  records: msg("Shows once members set personal bests."),
  top_players: msg("Shows once loot comes in this month."),
  boss_activity: msg("Shows once loot comes in this month."),
  recent_drops: msg("Shows once members submit loot."),
  npc_board: msg("Pick a boss in the settings."),
  recap: msg("Shows after the first monthly recap."),
  markdown: msg("Write something in the settings."),
  image: msg("Add an image address in the settings."),
  buttons: msg("Add a button in the settings."),
  group_links: msg("None of the chosen links apply to this group yet."),
  stats_row: msg("Pick at least one stat."),
  clan_log: msg("Shows once members fill the collection log."),
  points_leaderboard: msg("Shows when clan points are on and members have some."),
  pvp_summary: msg("Shows after a member's first PvP kill."),
  standouts: msg("Shows once members score in the chosen categories."),
  events_list: msg("Shows when the group runs a public event."),
  highlights: msg("Shows once members get the chosen kinds of loot."),
};

export async function GroupPageView({
  layout,
  ctx,
  preview = false,
}: {
  layout: PageLayout;
  ctx: GroupPageContext;
  preview?: boolean;
}) {
  const t = await getT();
  const blocks: ReactNode[] = [];
  for (const raw of layout.blocks) {
    const parsed = PageBlockSchema.safeParse(raw);
    if (!parsed.success) continue;
    const block = parsed.data;
    const def = BLOCK_DEF[block.type];
    if (!def || def.scope === "player") continue;
    const light = LIGHT_SURFACES.has(block.surface);
    let content = renderGroupBlock(block, ctx, light, t);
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
      <GroupHeader ctx={ctx} theme={layout.theme} />
      <LayoutGrid>{blocks}</LayoutGrid>
    </LayoutFrame>
  );
}
