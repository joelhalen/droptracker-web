/**
 * A player's public profile, rendered from a layout (web137a).
 *
 * The layout is the player's own (Supporter perk), their clan's member
 * layout, or the standard profile from lib/page-layout/catalog.ts. Like the
 * group page, the header (avatar, name, account type, supporter badge) is
 * fixed and always first.
 */
import { BossShowcase, TrophyShelf } from "@/app/(site)/f5/profile-3d";
import type { ReactNode } from "react";
import type { Route } from "next";
import { PageBlockSchema, type PageBlock, type PageLayout, type PageTheme } from "@droptracker/api-types";
import type { api } from "@/lib/api";
import { BLOCK_DEF } from "@/lib/page-layout/catalog";
import { msg, type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { formatDate } from "@/lib/format";
import { entityPath } from "@/lib/slug";
import { SOON_BADGE, soonTitle, STATE_SYNC_RELEASED } from "@/lib/plugin-features";
import { momDelta, percentileHint } from "@/lib/player-profile";
import { SITE_IMG_BASE, caTierIcon } from "@/lib/player-progress";
import { AccountTypeBadge } from "@/components/account-type-badge";
import { CountUp } from "@/components/count-up";
import { EntityHoverCard } from "@/components/entity-hover-card";
import { PersonalBestsGrid } from "@/components/personal-bests-grid";
import { SitePlayerClanPoints } from "@/components/player-clan-points";
import { ProfileBadgeIcons } from "@/components/player-badges";
import { PlayerPvpCard, hasPvpHistory } from "@/components/player-pvp-card";
import { ProfileShowcase } from "@/components/profile-showcase";
import { CollectionLogBrowser } from "@/components/collection-log-browser";
import { CombatAchievementsBrowser } from "@/components/combat-achievements-browser";
import { SubmissionList } from "@/components/submission-list";
import { Badge, EntityChip, NameTile, StatTile } from "@/components/ui";
import { HighlightsBlock } from "./group-data-blocks";
import { BannerFrame, BlockSlot, LayoutFrame, LayoutGrid, LIGHT_SURFACES, PreviewPlaceholder } from "./frame";
import { LinkRow, renderSharedBlock, type LinkItem } from "./shared-blocks";

type Api = typeof api;

export type PlayerPageContext = {
  player: Awaited<ReturnType<Api["player"]>>;
  loot: Awaited<ReturnType<Api["playerLoot"]>> | null;
  collectionLog: Awaited<ReturnType<Api["playerCollectionLog"]>> | null;
  achievements: Awaited<ReturnType<Api["playerAchievements"]>> | null;
  pvp: Awaited<ReturnType<Api["playerPvp"]>> | null;
  overview?: Awaited<ReturnType<Api["playerOverview"]>> | null;
};

async function PlayerHeader({ ctx, theme }: { ctx: PlayerPageContext; theme: PageTheme }) {
  const t = await getT();
  const { player } = ctx;
  const centered = theme.header_style === "centered";
  const banner = theme.header_style === "banner";
  const name = (
    <h1
      className={`flex flex-wrap items-center gap-2 text-3xl font-bold ${centered ? "justify-center" : ""} ${
        player.is_supporter
          ? "from-osrs-gold via-osrs-gold-bright to-osrs-gold bg-gradient-to-r bg-clip-text text-transparent"
          : "text-osrs-gold"
      } ${banner ? "drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]" : ""}`}
    >
      {player.name}
      <AccountTypeBadge type={player.account_type} />
      {player.is_supporter && (
        <Badge variant="gold" title={t("This player supports DropTracker")}>
          ★ Supporter
        </Badge>
      )}
    </h1>
  );
  const facts = playerFacts(ctx, t);
  const subtitle = theme.show_description ? (
    facts.length > 0 ? (
      // What you would glance at on an account in game: levels, combat
      // achievement tier, collection log.
      <ul
        className={`mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm ${centered ? "justify-center" : ""} ${
          banner ? "text-white/90" : "text-osrs-parchment-dark/85"
        }`}
      >
        {facts.map((fact) => (
          <li key={fact.label} className="flex items-center gap-1.5" title={fact.title}>
            <img src={fact.icon} alt="" className="size-4 object-contain [image-rendering:pixelated]" />
            <span className={banner ? "font-semibold text-white" : "text-osrs-parchment font-semibold"}>
              {fact.value}
            </span>
            <span>{fact.label}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className={`text-sm ${banner ? "text-white/85" : "text-osrs-parchment-dark/80"}`}>{t("Old School RuneScape player")}</p>
    )
  ) : null;

  if (banner) {
    return (
      <BannerFrame theme={theme}>
        <div className="flex min-w-0 items-end gap-4">
          <NameTile name={player.name} size="lg" playerId={player.id} />
          <div className="min-w-0">
            {name}
            {subtitle}
            <PreviousNames names={player.previous_names} t={t} banner centered={false} />
          </div>
        </div>
      </BannerFrame>
    );
  }
  return (
    <header className={`rise-in flex items-center gap-4 ${centered ? "flex-col text-center" : ""}`}>
      <NameTile name={player.name} size="lg" playerId={player.id} />
      <div className="min-w-0">
        {name}
        {subtitle}
        <PreviousNames names={player.previous_names} t={t} banner={false} centered={centered} />
      </div>
    </header>
  );
}

/** Names the account used to have, newest first. Closed, it reads "Formerly
 * X"; open, it lists every earlier name with the date the account left it. */
function PreviousNames({
  names,
  t,
  banner,
  centered,
}: {
  names: PlayerPageContext["player"]["previous_names"];
  t: Translator;
  banner: boolean;
  centered: boolean;
}) {
  if (!names || names.length === 0) return null;
  return (
    <details className={`mt-1 text-xs ${banner ? "text-white/80" : "text-osrs-parchment-dark/75"}`}>
      <summary className={`cursor-pointer select-none ${centered ? "inline-block" : ""}`}>
        {names.length > 1
          ? t("Formerly {name} and {count} more", { name: names[0]!.name, count: names.length - 1 })
          : t("Formerly {name}", { name: names[0]!.name })}
      </summary>
      <ul className={`mt-1 space-y-0.5 ${centered ? "inline-block text-left" : ""}`}>
        {names.map((entry) => (
          <li key={entry.name}>
            <span className={banner ? "font-semibold text-white" : "text-osrs-parchment font-semibold"}>{entry.name}</span>{" "}
            {t("until {date}", { date: formatDate(Math.floor(Date.parse(entry.changed_at) / 1000), t) })}
          </li>
        ))}
      </ul>
    </details>
  );
}

type PlayerFact = { label: string; value: string; icon: string; title?: string };

/** The header's one-line summary, from whatever the account has synced. */
function playerFacts(ctx: PlayerPageContext, t: Translator): PlayerFact[] {
  const out: PlayerFact[] = [];
  const skills = ctx.overview?.skills;
  const combatLevel = skills?.combat_level ?? ctx.achievements?.combat_level;
  if (combatLevel != null) {
    out.push({ label: t("combat"), value: String(combatLevel), icon: `${SITE_IMG_BASE}/metrics/attack.png` });
  }
  if (skills?.has_data && skills.total_level != null) {
    out.push({
      label: t("total level"),
      value: skills.total_level.toLocaleString("en-US"),
      icon: `${SITE_IMG_BASE}/metrics/overall.png`,
    });
  }
  const ca = ctx.achievements?.combat_achievements;
  if (ca?.points != null && ca.points > 0) {
    out.push({
      label: ca.tier ? t("{tier} combat achievements", { tier: ca.tier }) : t("combat achievement points"),
      value: ca.points.toLocaleString("en-US"),
      icon: caTierIcon(ca.tier) ?? "/osrs/ca.png",
      title: t("{points} combat achievement points", { points: ca.points.toLocaleString("en-US") }),
    });
  }
  const clog = ctx.collectionLog;
  const slots = clog?.has_synced ? (clog.slots ?? clog.obtained_unique) : null;
  if (slots != null && slots > 0) {
    out.push({
      label: t("collection log slots"),
      value: slots.toLocaleString("en-US"),
      icon: `${SITE_IMG_BASE}/itemdb/22711.png`,
    });
  }
  return out;
}

function playerLinks(ctx: PlayerPageContext, keys: readonly string[], t: Translator): LinkItem[] {
  const { player, collectionLog, achievements } = ctx;
  const soon = (synced?: boolean) =>
    !STATE_SYNC_RELEASED && !synced ? (
      <Badge variant="neutral" size="sm" title={soonTitle(t)}>
        {t(SOON_BADGE)}
      </Badge>
    ) : undefined;
  const all: Record<string, LinkItem> = {
    collection_log: {
      key: "collection_log",
      label: t("Collection log"),
      href: `/players/${player.id}/collection-log`,
      badge: soon(collectionLog?.has_synced),
    },
    achievements: {
      key: "achievements",
      label: t("Achievements"),
      href: `/players/${player.id}/achievements`,
      badge: soon(achievements?.has_synced),
    },
    // The recap is generated on first view, so this link is the only way
    // most players will ever discover they have one.
    recap: { key: "recap", label: t("Monthly recap"), href: `/players/${player.id}/recap` },
  };
  return keys.map((k) => all[k]).filter((x): x is LinkItem => x != null);
}

async function PlayerStatTiles({
  ctx,
  stats,
  stacked,
  columns = "auto",
  tileStyle = "auto",
}: {
  ctx: PlayerPageContext;
  stats: readonly string[];
  stacked?: boolean;
  columns?: string;
  tileStyle?: string;
}) {
  const t = await getT();
  const { collectionLog: clog, achievements: ach, pvp } = ctx;
  const { player } = ctx;
  const pctHint = percentileHint(player.global_rank, player.ranked_players, t);
  const delta = momDelta(player.total_loot?.value, player.previous_month_loot?.value, t);
  const tiles = stats.map((key) => {
    switch (key) {
      case "monthly_loot":
        return (
          <StatTile
            key={key}
            label={t("Monthly loot")}
            value={
              player.total_loot ? (
                <CountUp value={player.total_loot.value} formatted={player.total_loot.value_formatted} />
              ) : (
                "—"
              )
            }
            hint={delta?.text}
          />
        );
      case "rank":
        return (
          <StatTile
            key={key}
            label={t("Global rank")}
            value={player.global_rank != null ? `#${player.global_rank}` : "—"}
            hint={pctHint}
          />
        );
      case "clan_points":
        // Renders nothing for players outside a clan that runs points.
        return <SitePlayerClanPoints key={key} playerId={player.id} />;
      case "last_month_loot":
        return <StatTile key={key} label={t("Last month")} value={player.previous_month_loot?.value_formatted ?? "—"} />;
      case "clog_slots": {
        // The game's own slot count when the log has been synced, else what
        // we've recorded (see the obtained/obtained_unique note in memory).
        const have = clog?.slots ?? clog?.obtained_unique;
        const of = clog?.slots_total ?? clog?.total;
        return (
          <StatTile
            key={key}
            label={t("Collection log")}
            value={have != null && clog?.has_synced ? have.toLocaleString() : "—"}
            hint={have != null && of && clog?.has_synced ? t("of {total} slots", { total: of.toLocaleString() }) : undefined}
          />
        );
      }
      case "ca_tasks": {
        const ca = ach?.combat_achievements;
        return (
          <StatTile
            key={key}
            label={t("Combat achievements")}
            value={ca?.tasks_completed != null ? ca.tasks_completed.toLocaleString() : "—"}
            hint={ca?.total ? t("of {total} tasks", { total: ca.total.toLocaleString() }) : undefined}
          />
        );
      }
      case "quests": {
        const q = ach?.quests;
        const total = q ? q.finished + q.in_progress + q.not_started : 0;
        return (
          <StatTile
            key={key}
            label={t("Quests")}
            value={q && ach?.has_synced ? q.finished.toLocaleString() : "—"}
            hint={q && total ? t("of {total} done", { total }) : undefined}
          />
        );
      }
      case "combat_level":
        return <StatTile key={key} label={t("Combat level")} value={ach?.combat_level != null ? String(ach.combat_level) : "—"} />;
      case "pbs_count":
        return <StatTile key={key} label={t("Personal bests")} value={String(player.personal_bests?.length ?? 0)} />;
      case "badges_count":
        return <StatTile key={key} label={t("Badges")} value={String(player.badges?.length ?? 0)} />;
      case "pvp_kills":
        return <StatTile key={key} label={t("PvP kills this month")} value={pvp ? String(pvp.stats.kills ?? 0) : "—"} />;
      case "top_npc":
        return (
          <StatTile
            key={key}
            label={t("Top NPC")}
            // A boss name is prose, not a figure.
            value={<span className="text-lg leading-snug font-semibold">{player.top_npc ?? "—"}</span>}
          />
        );
      default:
        return null;
    }
  });
  if (stacked) return <div data-pl-stats={tileStyle} className="space-y-2">{tiles}</div>;
  const n = tiles.filter(Boolean).length;
  const cols =
    columns === "2" || (columns === "auto" && n <= 2)
      ? "grid-cols-2"
      : columns === "3" || (columns === "auto" && n === 3)
        ? "grid-cols-2 sm:grid-cols-3"
        : "grid-cols-2 sm:grid-cols-4";
  return <div data-pl-stats={tileStyle} className={`grid gap-3 ${cols}`}>{tiles}</div>;
}

async function ProgressList({
  rows,
  headline,
}: {
  rows: { name: string; done: number; total: number }[];
  headline?: { done: number; total: number };
}) {
  const t = await getT();
  const pct = (d: number, total: number) => (total > 0 ? Math.min(100, (d / total) * 100) : 0);
  return (
    <div className="space-y-3">
      {headline && (
        <div className="flex items-baseline justify-between">
          <span className="text-osrs-gold-bright text-2xl font-bold">{Math.round(pct(headline.done, headline.total))}%</span>
          <span className="text-osrs-parchment-dark/70 text-sm">
            {t("{done} of {total}", { done: headline.done.toLocaleString(), total: headline.total.toLocaleString() })}
          </span>
        </div>
      )}
      <ul className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
        {rows
          .filter((r) => r.total > 0)
          .map((r) => (
            <li key={r.name}>
              <div className="mb-1 flex justify-between text-xs">
                <span>{r.name}</span>
                <span className="text-osrs-parchment-dark/70 tabular-nums">
                  {r.done}/{r.total}
                </span>
              </div>
              <div className="bg-osrs-surface-3 h-2 overflow-hidden rounded-full">
                <div className="bg-osrs-gold h-full rounded-full" style={{ width: `${pct(r.done, r.total)}%` }} />
              </div>
            </li>
          ))}
      </ul>
    </div>
  );
}

function renderPlayerBlock(block: PageBlock, ctx: PlayerPageContext, light: boolean, t: Translator): ReactNode | null {
  const shared = renderSharedBlock(block, { light });
  if (shared !== undefined) return shared;
  const { player } = ctx;
  switch (block.type) {
    case "player_links":
      return <LinkRow items={playerLinks(ctx, block.items, t)} style={block.style} align={block.align} />;
    case "player_showcase":
      // Character beside the account tabs: collection log, combat
      // achievements and diaries in one place.
      return (
        <ProfileShowcase
          playerId={player.id}
          modelFingerprint={player.model_fingerprint}
          modelHasPet={player.model_has_pet}
          collectionLog={ctx.collectionLog}
          achievements={ctx.achievements}
          loot={ctx.loot}
          submissions={player.recent_submissions}
          overview={ctx.overview ?? null}
          badges={player.badges && player.badges.length > 0 ? <ProfileBadgeIcons badges={player.badges} /> : null}
          stats={<PlayerStatTiles ctx={ctx} stats={["monthly_loot", "rank", "clan_points", "top_npc"]} stacked />}
        />
      );
    case "player_stats":
      return block.stats.length > 0 ? <PlayerStatTiles ctx={ctx} stats={block.stats} columns={block.columns} tileStyle={block.tile_style} /> : null;
    case "player_clog": {
      const clog = ctx.collectionLog;
      if (!clog?.has_synced || clog.tabs.length === 0) return null;
      if (block.view === "browser") return <CollectionLogBrowser tabs={clog.tabs} details={clog.details} />;
      return <ProgressList rows={clog.tabs.map((tab) => ({ name: tab.name, done: tab.obtained, total: tab.total }))} />;
    }
    case "player_ca": {
      const ca = ctx.achievements?.combat_achievements;
      if (!ctx.achievements?.has_synced || !ca) return null;
      if (block.view === "browser") return <CombatAchievementsBrowser combat={ca} />;
      return (
        <ProgressList
          rows={(ca.tiers ?? []).map((tier) => ({ name: tier.tier, done: tier.completed, total: tier.total }))}
          headline={ca.tasks_completed != null && ca.total ? { done: ca.tasks_completed, total: ca.total } : undefined}
        />
      );
    }
    case "player_quests": {
      const a = ctx.achievements;
      if (!a?.has_synced) return null;
      const q = a.quests;
      const totals = [0, 1, 2, 3].map((tier) =>
        a.diaries.reduce((sum, area) => sum + (area.tiers.find((row) => row.tier === tier)?.completed ?? 0), 0),
      );
      return (
        <div className="space-y-4">
          {q && (
            <div className="grid grid-cols-3 gap-3">
              <StatTile label={t("Finished")} value={String(q.finished)} />
              <StatTile label={t("In progress")} value={String(q.in_progress)} />
              <StatTile label={t("Not started")} value={String(q.not_started)} />
            </div>
          )}
          {a.diaries.length > 0 && (
            <div>
              <div className="text-osrs-parchment-dark/60 mb-1.5 text-xs tracking-wide uppercase">{t("Diary tasks done")}</div>
              <div className="grid grid-cols-4 gap-3">
                {["Easy", "Medium", "Hard", "Elite"].map((name, i) => (
                  <StatTile key={name} label={name} value={String(totals[i] ?? 0)} />
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }
    case "player_highlights":
      return <HighlightsBlock scope="player" id={player.id} types={block.types} limit={block.limit} />;
    case "personal_bests":
      return (player.personal_bests?.length ?? 0) > 0 ? (
        <div>
          <div className="mb-2 flex justify-end">
            <Badge variant="sky">{t.plural(player.personal_bests!.length, "{count} boss", "{count} bosses")}</Badge>
          </div>
          <PersonalBestsGrid pbs={player.personal_bests!} initial={block.limit} />
        </div>
      ) : null;
    case "top_bosses":
      return (player.top_bosses?.length ?? 0) > 0 ? (
        <BossShowcase bosses={player.top_bosses!.slice(0, block.limit)} />
      ) : null;
    case "player_groups":
      return player.groups.length > 0 ? (
        <ul className="space-y-2.5 text-sm">
          {player.groups.map((g) => (
            <li key={g.id}>
              <EntityHoverCard kind="group" id={g.id} name={g.name} className="flex min-w-0">
                <EntityChip
                  href={entityPath("groups", g.id, g.name) as Route}
                  name={g.name}
                  size="sm"
                  flair={g.flair?.style}
                  flairTitle={g.flair?.tier_name}
                />
              </EntityHoverCard>
            </li>
          ))}
        </ul>
      ) : null;
    case "player_pvp":
      return hasPvpHistory(ctx.pvp) ? <PlayerPvpCard pvp={ctx.pvp!} /> : null;
    case "player_recent_drops":
      return player.recent_submissions.length > 0 ? (
        <>
          <TrophyShelf submissions={player.recent_submissions} />
          <SubmissionList submissions={player.recent_submissions.slice(0, block.limit)} />
        </>
      ) : null;
    case "player_badges":
      return player.badges && player.badges.length > 0 ? <ProfileBadgeIcons badges={player.badges} /> : null;
    default:
      return null;
  }
}

const EMPTY_HINT: Partial<Record<string, string>> = {
  personal_bests: msg("Shows once the player sets a personal best."),
  top_bosses: msg("Shows once loot comes in this month."),
  player_groups: msg("Shows when the player is in a clan."),
  player_pvp: msg("Shows after a first PvP kill or death."),
  player_recent_drops: msg("Shows once the player submits loot."),
  player_badges: msg("Shows once the player earns a badge."),
  player_clog: msg("Shows once the collection log syncs from the plugin."),
  player_ca: msg("Shows once combat achievements sync from the plugin."),
  player_quests: msg("Shows once quests and diaries sync from the plugin."),
  player_highlights: msg("Shows once the player gets the chosen kinds of loot."),
  markdown: msg("Write something in the settings."),
  image: msg("Add an image address in the settings."),
  buttons: msg("Add a button in the settings."),
};

export async function PlayerPageView({
  layout,
  ctx,
  preview = false,
}: {
  layout: PageLayout;
  ctx: PlayerPageContext;
  preview?: boolean;
}) {
  const t = await getT();
  const blocks: ReactNode[] = [];
  for (const raw of layout.blocks) {
    const parsed = PageBlockSchema.safeParse(raw);
    if (!parsed.success) continue;
    const block = parsed.data;
    const def = BLOCK_DEF[block.type];
    if (!def || def.scope === "group") continue;
    const light = LIGHT_SURFACES.has(block.surface);
    let content = renderPlayerBlock(block, ctx, light, t);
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
      <PlayerHeader ctx={ctx} theme={layout.theme} />
      <LayoutGrid>{blocks}</LayoutGrid>
    </LayoutFrame>
  );
}
