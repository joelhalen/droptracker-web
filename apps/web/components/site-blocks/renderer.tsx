/**
 * Block renderer for tenant mini-site pages (sites-v1).
 *
 * Server component. Receives the page's stored blocks (loosely typed — the
 * backend validated structure at save time) plus the group profile fetched
 * once by the page; each block is narrowed with `SiteBlockSchema.safeParse`
 * and anything unrecognized renders nothing (forward compat with newer
 * schema_versions, and the deferred v1 types: lootboard/pb_board/recap/
 * announcements/live_ticker land in a later pass).
 *
 * `custom_html` renders the SERVER-SANITIZED `html` field only (nh3 at save
 * time, see disc/web_api/site_sanitizer.py); `source` never reaches this
 * surface. The tenant-host CSP is the backstop.
 */
import type { GroupProfile } from "@droptracker/api-types";
import { SiteBlockSchema, type SiteBlock } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { intlLocale, msg, type Translator } from "@/lib/i18n";
import { getT, setRequestLocale } from "@/lib/i18n/server";
import { formatRelativeTime } from "@/lib/format";
import { resolveTokens, resolveTokensInHtml } from "@/lib/site-tokens";
import { SiteRoster } from "@/components/site-roster";
import { CountUp } from "@/components/count-up";
import { FilterableLeaderboard } from "@/components/filterable-leaderboard";
import { LiveDropTicker } from "@/components/live-drop-ticker";
import { LootboardCanvas } from "@/components/lootboard-canvas";
import { Markdown } from "@/components/markdown";
import { PbBoards } from "@/components/pb-boards";
import { BossActivityList, RecordsShowcase, TopPlayersList } from "@/components/profile-stats";
import { RecapCard } from "@/components/recap-card";
import { SubmissionList } from "@/components/submission-list";
import { Card, EmptyState, StatTile } from "@/components/ui";
import { BlockEmpty } from "@/components/page-layout/frame";
import { PeriodEmpty, PeriodTabs } from "@/components/page-layout/period-tabs";

async function StatsRow({ group, stats }: { group: GroupProfile; stats: string[] }) {
  const t = await getT();
  const tiles = stats.map((key) => {
    switch (key) {
      case "members":
        return (
          <StatTile
            key={key}
            label={t("Members")}
            value={
              <CountUp value={group.member_count} formatted={group.member_count.toLocaleString()} />
            }
          />
        );
      case "monthly_loot":
        return (
          <StatTile
            key={key}
            label={t("Monthly loot")}
            value={
              group.monthly_loot ? (
                <CountUp
                  value={group.monthly_loot.value}
                  formatted={group.monthly_loot.value_formatted}
                />
              ) : (
                "—"
              )
            }
          />
        );
      case "rank":
        return <StatTile key={key} label={t("Global rank")} value={`#${group.global_rank ?? "—"}`} />;
      case "top_player":
        return (
          <StatTile key={key} label={t("Top player")} value={group.top_player?.name ?? "—"} />
        );
      default:
        return null;
    }
  });
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{tiles.filter(Boolean)}</div>
  );
}

function HeroBlock({
  block,
  group,
}: {
  block: Extract<SiteBlock, { type: "hero" }>;
  group: GroupProfile;
}) {
  return (
    <header className="flex flex-wrap items-center gap-5 py-4">
      {block.image_url ? (
        // Plain <img>: uploaded GIFs stay animated (repo-wide convention).
        <img
          src={block.image_url}
          alt=""
          className="border-osrs-bronze/40 size-20 shrink-0 rounded-2xl border object-cover"
        />
      ) : group.icon_url ? (
        <img
          src={group.icon_url}
          alt=""
          className="border-osrs-bronze/40 size-20 shrink-0 rounded-2xl border object-cover"
        />
      ) : null}
      <div>
        <h1 className="text-osrs-gold font-display text-4xl font-bold">{block.heading}</h1>
        {block.tagline && (
          <p className="text-osrs-parchment-dark/90 mt-1 max-w-2xl text-lg">{block.tagline}</p>
        )}
      </div>
    </header>
  );
}

function ButtonsBlock({ block }: { block: Extract<SiteBlock, { type: "buttons" }> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {block.items.map((item, i) => (
        <a
          key={i}
          href={item.href}
          rel="noopener noreferrer"
          className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-4 py-2 text-sm font-medium transition-colors"
        >
          {item.label}
        </a>
      ))}
    </div>
  );
}

const DIVIDER_SPACE = { sm: "py-2", md: "py-5", lg: "py-10" } as const;

/* --- data blocks: async server components, each owns its fetch + fallback.
   Exported for the page builder's group pages (components/page-layout/). --- */

export async function LootboardBlock({ groupId, period }: { groupId: number; period: string }) {
  const t = await getT();
  const board = await api.lootboard(groupId, period).catch(() => null);
  if (!board) return <BlockEmpty hint={t("Lootboard unavailable")} />;
  return <LootboardCanvas board={board} />;
}

export async function PbBoardBlock({
  groupId,
  selections,
  rows,
  maxSizes,
}: {
  groupId: number;
  /** Empty `team_sizes` on a selection = every size for that boss. */
  selections: Array<{ npc_id: number; team_sizes: string[] }>;
  /** Entries per team-size board (page builder). Absent = all of them. */
  rows?: number;
  /** Team-size boards per boss when none were picked (page builder). */
  maxSizes?: number;
}) {
  const t = await getT();
  let picks = selections;
  if (picks.length === 0) {
    // Nothing chosen yet: fall back to the group's most-contested boss so the
    // block is never blank on a fresh page.
    const index = await api.pbBosses(groupId).catch(() => null);
    const first = index?.bosses[0]?.npc_id;
    if (first == null) return <BlockEmpty hint={t("No personal bests yet")} />;
    picks = [{ npc_id: first, team_sizes: [] }];
  }

  const boards = (
    await Promise.all(
      picks.slice(0, 8).map(async (pick) => {
        const board = await api.pbBoard(pick.npc_id, groupId).catch(() => null);
        if (!board) return null;
        const wanted = new Set(pick.team_sizes);
        let boards = pick.team_sizes.length === 0 ? board.boards : board.boards.filter((b) => wanted.has(b.team_size));
        if (pick.team_sizes.length === 0 && maxSizes) boards = boards.slice(0, maxSizes);
        if (rows) boards = boards.map((b) => ({ ...b, entries: b.entries.slice(0, rows) }));
        return boards.length > 0 ? { ...board, boards } : null;
      }),
    )
  ).filter((b): b is NonNullable<typeof b> => b != null);

  if (boards.length === 0) return <BlockEmpty hint={t("No ranked times yet")} />;
  return (
    <div className="space-y-6">
      {boards.map((board) => (
        <div key={board.npc_id}>
          {boards.length > 1 && (
            <h3 className="text-osrs-gold-bright mb-2 flex items-center gap-2 text-base font-semibold">
              {board.icon_url && <img src={board.icon_url} alt="" className="size-5" />}
              {board.name}
            </h3>
          )}
          <PbBoards board={board} />
        </div>
      ))}
    </div>
  );
}

const LOOT_PERIOD_LABELS: Record<string, string> = {
  month: msg("This month"),
  week: msg("This week"),
  day: msg("Today"),
  all: msg("All time"),
};

/** A player loot board for one period, or (two or more `periods`) one per
 * period behind time-frame buttons. */
async function LootBoard({
  scope,
  period,
  periods,
  limit,
  emptyHint,
}: {
  scope: string;
  period: string;
  periods?: readonly string[];
  limit: number;
  emptyHint: string;
}) {
  const t = await getT();
  const want = periods && periods.length > 1 ? periods : [period];
  const pages = await Promise.all(
    want.map((p) => api.playerLeaderboard({ scope, period: p, limit }).catch(() => null)),
  );
  const entries = pages.map((page) => page?.entries.slice(0, limit) ?? []);
  if (entries.every((e) => e.length === 0)) return <BlockEmpty hint={emptyHint} />;
  if (want.length === 1)
    return <FilterableLeaderboard entries={entries[0]!} scope={scope} period={want[0]!} limit={limit} />;
  return (
    <PeriodTabs
      initial={period}
      panels={want.map((p, i) => ({
        key: p,
        label: LOOT_PERIOD_LABELS[p] ? t(LOOT_PERIOD_LABELS[p]) : p,
        content:
          entries[i]!.length > 0 ? (
            <FilterableLeaderboard entries={entries[i]!} scope={scope} period={p} limit={limit} />
          ) : (
            <PeriodEmpty>{p === "all" ? t("No loot ranked yet.") : t("No loot ranked in this period yet.")}</PeriodEmpty>
          ),
      }))}
    />
  );
}

export async function LeaderboardBlock({
  groupId,
  limit,
  period = "month",
  periods,
}: {
  groupId: number;
  limit: number;
  period?: string;
  /** Time frames visitors can switch between (page builder). */
  periods?: readonly string[];
}) {
  const t = await getT();
  return (
    <LootBoard scope={`group:${groupId}`} period={period} periods={periods} limit={limit} emptyHint={t("No ranked players yet")} />
  );
}

export async function RecapBlock({ groupId, period }: { groupId: number; period: string }) {
  const t = await getT();
  // "month"/"year" resolve to the newest frozen card via the recap index.
  const index = await api.recapIndex("group", groupId).catch(() => null);
  const match = index?.periods.find((p) => p.kind === period);
  const recap = match
    ? await api.recap("group", groupId, match.period).catch(() => null)
    : null;
  if (!recap) return <BlockEmpty hint={t("No recap yet. Recaps appear after the period ends.")} />;
  // The clan's own design (web154a), so the block shows the card they posted.
  const design = recap.period.length === 7 ? await api.recapDesign(groupId, recap.period).catch(() => null) : null;
  return <RecapCard recap={recap} fluid design={design && design.source !== "builtin" ? design.design : null} />;
}

export async function AnnouncementsBlock({ groupId, limit }: { groupId: number; limit: number }) {
  const t = await getT();
  const page = await api.announcements(`group:${groupId}`).catch(() => null);
  const items = page?.items.slice(0, limit) ?? [];
  if (items.length === 0) return <BlockEmpty hint={t("No announcements yet")} />;
  return (
    <ul className="space-y-4">
      {items.map((a) => (
        <li key={a.id} className="border-osrs-bronze/20 border-b pb-4 last:border-0 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-osrs-gold-bright font-semibold">{a.title}</h3>
            <span className="text-osrs-parchment-dark/60 text-xs">
              {new Date(a.published_at * 1000).toLocaleDateString(intlLocale(t.locale))}
            </span>
          </div>
          <div className="mt-1 text-sm">
            <Markdown>{a.body_md}</Markdown>
          </div>
        </li>
      ))}
    </ul>
  );
}

export async function MemberRosterBlock({
  groupId,
  limit,
  sort,
  layout,
  showRank,
  sortable,
}: {
  groupId: number;
  limit: number;
  sort: "monthly" | "all_time" | "name";
  layout: "cards" | "table";
  showRank: boolean;
  sortable: boolean;
}) {
  const t = await getT();
  const roster = await api.siteRoster(groupId, limit, sort).catch(() => null);
  if (!roster || roster.members.length === 0) {
    return (
      <BlockEmpty hint={t("The member list goes public when you publish this page.")} />
    );
  }
  return (
    <SiteRoster
      members={roster.members}
      total={roster.total}
      initialSort={sort}
      layout={layout}
      showRank={showRank}
      sortable={sortable}
    />
  );
}

export async function EventStandingsBlock({ groupId, eventId }: { groupId: number; eventId?: number }) {
  const t = await getT();
  let id = eventId;
  let eventName: string | null = null;
  if (id == null) {
    const events = await api.events({ groupId, status: "active" }).catch(() => []);
    id = events[0]?.id;
    eventName = events[0]?.name ?? null;
  } else {
    eventName = (await api.event(id).catch(() => null))?.name ?? null;
  }
  const teams = id != null ? await api.eventTeams(id).catch(() => null) : null;
  if (!teams || teams.teams.length === 0) {
    return <BlockEmpty hint={t("No event running. Standings appear during events.")} />;
  }
  const sorted = [...teams.teams].sort((a, b) => b.score - a.score);
  return (
    <div>
      {eventName && (
        <p className="text-osrs-parchment-dark/80 mb-2 text-sm font-medium">{eventName}</p>
      )}
      <ul className="divide-osrs-bronze/20 divide-y">
        {sorted.map((team, i) => (
          <li key={team.id} className="flex items-center justify-between gap-3 py-2">
            <span className="flex items-center gap-2.5">
              <span className="text-osrs-parchment-dark/60 w-6 text-right text-sm">{i + 1}.</span>
              <span
                className="size-2.5 rounded-full"
                style={{ background: team.color ?? "var(--dt-bronze)" }}
              />
              <span className="font-medium">{team.name}</span>
              <span className="text-osrs-parchment-dark/50 text-xs">
                {t.plural(team.member_count, "{count} member", "{count} members")}
              </span>
            </span>
            <span className="text-osrs-gold-bright font-semibold">
              {team.score.toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function NpcBoardBlock({
  groupId,
  npcId,
  period,
  periods,
  limit,
}: {
  groupId: number;
  npcId: number;
  period: string;
  periods?: readonly string[];
  limit: number;
}) {
  const t = await getT();
  return (
    <LootBoard
      scope={`group:${groupId}:npc:${npcId}`}
      period={period}
      periods={periods}
      limit={limit}
      emptyHint={t("No tracked kills yet. Drops from this boss will rank here.")}
    />
  );
}

export async function WomAchievementsBlock({ groupId, limit }: { groupId: number; limit: number }) {
  const t = await getT();
  const payload = await api.womAchievements(groupId, limit).catch(() => null);
  const items = payload?.items ?? [];
  if (items.length === 0) {
    return (
      <BlockEmpty hint={t("No recent achievements. Achievements come from Wise Old Man once the group is linked.")} />
    );
  }
  return (
    <ul className="divide-osrs-bronze/20 divide-y">
      {items.map((a, i) => (
        <li key={i} className="flex flex-wrap items-center gap-3 py-2.5">
          {/* Skill/boss/activity art, resolved server-side. Fixed box so rows
              stay aligned whether or not a metric has an asset. */}
          <span className="flex size-7 shrink-0 items-center justify-center">
            {a.icon_url ? (
              // Plain <img>: same convention as every other game asset here.
              <img
                src={a.icon_url}
                alt=""
                loading="lazy"
                className="max-h-7 max-w-7 object-contain"
              />
            ) : (
              <span className="text-osrs-parchment-dark/35 text-sm">◆</span>
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-osrs-gold-bright font-medium">{a.player_name}</span>
            <span className="text-osrs-parchment-dark/90 ml-2 text-sm">{a.name}</span>
          </span>
          <span className="text-osrs-parchment-dark/60 shrink-0 text-xs">
            {a.created_at ? formatRelativeTime(new Date(a.created_at).getTime() / 1000, t) : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

function renderBlock(block: SiteBlock, group: GroupProfile, t: Translator) {
  switch (block.type) {
    case "hero":
      return <HeroBlock block={block} group={group} />;
    case "markdown":
      return (
        <div className="max-w-3xl">
          <Markdown>{resolveTokens(block.body, group)}</Markdown>
        </div>
      );
    case "stats_row":
      return <StatsRow group={group} stats={block.stats} />;
    case "top_players":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Top players")}</h2>
          {(group.top_players?.length ?? 0) > 0 ? (
            <TopPlayersList players={(group.top_players ?? []).slice(0, block.limit)} />
          ) : (
            <EmptyState title={t("No ranked players yet")} />
          )}
        </Card>
      );
    case "records":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Clan records")}</h2>
          {(group.records?.length ?? 0) > 0 ? (
            <RecordsShowcase records={group.records ?? []} />
          ) : (
            <EmptyState title={t("No records yet")} />
          )}
        </Card>
      );
    case "boss_activity":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Most active bosses")}</h2>
          {(group.top_bosses?.length ?? 0) > 0 ? (
            <BossActivityList bosses={(group.top_bosses ?? []).slice(0, block.limit)} />
          ) : (
            <EmptyState title={t("No boss activity yet")} />
          )}
        </Card>
      );
    case "recent_drops":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Recent drops")}</h2>
          <SubmissionList
            submissions={group.recent_submissions.slice(0, block.limit)}
            showPlayer
          />
        </Card>
      );
    case "image":
      return (
        <figure>
          <img
            src={block.url}
            alt={block.alt ?? ""}
            className="border-osrs-bronze/30 max-h-[36rem] w-full rounded-xl border object-cover"
          />
          {block.caption && (
            <figcaption className="text-osrs-parchment-dark/70 mt-2 text-center text-sm">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    case "buttons":
      return <ButtonsBlock block={block} />;
    case "divider":
      return (
        <div className={DIVIDER_SPACE[block.size]}>
          {block.rule && <hr className="border-osrs-bronze/30" />}
        </div>
      );
    case "custom_html":
      return (
        <div
          className="site-custom-html max-w-none"
          // Server-sanitized at save time (nh3); never the raw source.
          // Tokens resolve here (values HTML-escaped) so hand-built pages can
          // carry live group data without hard-coding figures.
          dangerouslySetInnerHTML={{ __html: resolveTokensInHtml(block.html, group) }}
        />
      );
    case "lootboard":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Lootboard")}</h2>
          <LootboardBlock groupId={group.id} period={block.period} />
        </Card>
      );
    case "pb_board":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Personal bests")}</h2>
          <PbBoardBlock
            groupId={group.id}
            selections={
              block.bosses?.map((b) => ({ npc_id: b.npc_id, team_sizes: b.team_sizes })) ??
              (block.boss_id ? [{ npc_id: block.boss_id, team_sizes: [] }] : [])
            }
          />
        </Card>
      );
    case "leaderboard":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Monthly leaderboard")}</h2>
          <LeaderboardBlock groupId={group.id} limit={block.limit} />
        </Card>
      );
    case "recap":
      return <RecapBlock groupId={group.id} period={block.period} />;
    case "announcements":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Announcements")}</h2>
          <AnnouncementsBlock groupId={group.id} limit={block.limit} />
        </Card>
      );
    case "live_ticker":
      return <LiveDropTicker scope={`group:${group.id}`} />;
    case "wom_achievements":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Recent achievements")}</h2>
          <WomAchievementsBlock groupId={group.id} limit={block.limit} />
        </Card>
      );
    case "member_roster":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Members")}</h2>
          <MemberRosterBlock
            groupId={group.id}
            limit={block.limit}
            sort={block.sort}
            layout={block.layout}
            showRank={block.show_rank}
            sortable={block.sortable}
          />
        </Card>
      );
    case "event_standings":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 text-lg font-semibold">{t("Event standings")}</h2>
          <EventStandingsBlock groupId={group.id} eventId={block.event_id} />
        </Card>
      );
    case "npc_board":
      return (
        <Card>
          <h2 className="text-osrs-gold mb-3 flex items-center gap-2 text-lg font-semibold">
            {/* Plain <img>: NPC art off the same static tree as everything else. */}
            <img src={`/img/npcdb/${block.npc_id}.png`} alt="" className="size-6" />
            {t("Boss leaderboard")}
          </h2>
          <NpcBoardBlock
            groupId={group.id}
            npcId={block.npc_id}
            period={block.period}
            limit={block.limit}
          />
        </Card>
      );
    default:
      return null;
  }
}

export async function SiteBlockRenderer({
  blocks,
  group,
}: {
  blocks: Array<Record<string, unknown>>;
  group: GroupProfile;
}) {
  // Tenant hosts have no language switch: pin English so these ISR pages
  // never read the locale cookie (which would make them dynamic).
  setRequestLocale("en");
  const t = await getT();
  return (
    <div className="space-y-6">
      {blocks.map((raw, i) => {
        const parsed = SiteBlockSchema.safeParse(raw);
        if (!parsed.success) return null;
        return <div key={(raw.id as string) ?? i}>{renderBlock(parsed.data, group, t)}</div>;
      })}
    </div>
  );
}
