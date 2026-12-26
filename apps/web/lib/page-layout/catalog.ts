/**
 * Block library for the page builder (web137a): what each block is called,
 * where it can go, what it starts with, plus the standard layouts every page
 * falls back to and the starter templates.
 *
 * Client-safe (no server imports): the builder, the page renderers and the
 * tests all read it. The Python validator in
 * `disc/web_api/page_layouts_shared.py` is the authority on what can be
 * saved; keep the two in step.
 */
// i18n-area: groups
import { msg } from "@/lib/i18n";
import type {
  BlockSurface,
  LayoutScope,
  PageBlockType,
  PageLayout,
  PageTheme,
} from "@droptracker/api-types";

export type BlockCategory = "basics" | "clan" | "loot" | "records" | "community" | "profile" | "event";

export type BlockDef = {
  type: PageBlockType;
  label: string;
  /** One line for the library card. */
  description: string;
  icon: string;
  category: BlockCategory;
  /** "both" = the shared basics, which event pages (web186a) take too. */
  scope: "group" | "player" | "event" | "both";
  /** Surface a fresh block starts in. */
  surface: BlockSurface;
  /** Initial props for a fresh block. */
  props: Record<string, unknown>;
  /** At most one per page (it would only repeat itself). */
  single?: boolean;
  /** No longer offered in the library; saved layouts may still hold one. */
  retired?: boolean;
};

export const BLOCK_CATEGORIES: { key: BlockCategory; label: string }[] = [
  { key: "basics", label: msg("Basics") },
  { key: "clan", label: msg("Clan") },
  { key: "profile", label: msg("Profile") },
  { key: "loot", label: msg("Loot") },
  { key: "records", label: msg("Records") },
  { key: "community", label: msg("Community") },
  { key: "event", label: msg("Event") },
];

export const BLOCK_DEFS: BlockDef[] = [
  // basics
  { type: "markdown", label: msg("Text"), description: msg("Headings, paragraphs and lists."), icon: "¶", category: "basics", scope: "both", surface: "plain", props: { body: "## About us\n\nTell visitors who you are.", align: "left" } },
  { type: "image", label: msg("Image"), description: msg("A banner, screenshot or logo."), icon: "🖼", category: "basics", scope: "both", surface: "plain", props: { url: null, alt: "", caption: "", fit: "cover", height: "md" } },
  { type: "buttons", label: msg("Buttons"), description: msg("Links to Discord, Wise Old Man or anywhere."), icon: "⬢", category: "basics", scope: "both", surface: "plain", props: { items: [{ label: "Join our Discord", href: "https://discord.gg/" }], style: "solid", align: "left" } },
  { type: "divider", label: msg("Divider"), description: msg("Space between sections."), icon: "—", category: "basics", scope: "both", surface: "plain", props: { size: "md", rule: true } },
  // clan
  { type: "group_links", label: msg("Clan links"), description: msg("Lootboard, Clan Log, PBs, Discord and more."), icon: "☷", category: "clan", scope: "group", surface: "plain", props: { items: ["lootboard", "stats", "clan_log", "personal_bests", "pvp", "points", "recaps", "events", "discord"], style: "outline", align: "left" }, single: true },
  { type: "stats_row", label: msg("Stats"), description: msg("Pick up to 8: members, loot, Clan Log, PvP, bank and more."), icon: "▦", category: "clan", scope: "group", surface: "plain", props: { stats: ["members", "rank", "monthly_loot", "top_player"], columns: "auto", tile_style: "auto" } },
  { type: "events_list", label: msg("Events"), description: msg("What's running now, and recent results."), icon: "🚩", category: "community", scope: "group", surface: "card", props: { show: "active_and_past", limit: 4 } },
  { type: "clan_log", label: msg("Clan Log"), description: msg("Collection log progress across the clan."), icon: "📖", category: "records", scope: "group", surface: "card", props: { view: "summary", show_categories: true, recent: 6, show_link: true } },
  { type: "standouts", label: msg("Standouts"), description: msg("Who led the clan in loot, XP, kills, pets and more."), icon: "🏅", category: "clan", scope: "group", surface: "card", props: { period: "month", categories: ["loot", "xp", "kills", "ehb", "clog_slots", "pets"], depth: 3, view: "cards", show_link: true } },
  { type: "points_leaderboard", label: msg("Clan points"), description: msg("Top members by clan points, for any time frame."), icon: "✦", category: "clan", scope: "group", surface: "card", props: { limit: 10, period: "month", switchable: false, periods: ["month", "all"], show_link: true } },
  { type: "pvp_summary", label: msg("PvP"), description: msg("Kills, PvP loot and top killers."), icon: "☠", category: "loot", scope: "group", surface: "card", props: { period: "month", limit: 5, show_recent: true, show_link: true } },
  { type: "highlights", label: msg("Highlights"), description: msg("Recent pets, log slots, PBs: you pick which."), icon: "✨", category: "loot", scope: "group", surface: "card", props: { types: ["pet", "clog", "pb"], limit: 8 } },
  { type: "support_card", label: msg("Support card"), description: msg("Lets members chip in toward your plan."), icon: "♥", category: "clan", scope: "group", surface: "plain", props: {}, single: true, retired: true },
  { type: "bank", label: msg("Clan bank"), description: msg("Your bank balance and recent entries."), icon: "⛁", category: "clan", scope: "group", surface: "plain", props: {}, single: true },
  { type: "member_roster", label: msg("Member list"), description: msg("Your members, ranked or alphabetical."), icon: "👥", category: "clan", scope: "group", surface: "card", props: { limit: 50, sort: "monthly", layout: "cards", show_rank: true, sortable: true } },
  // loot
  { type: "recent_drops", label: msg("Recent drops"), description: msg("The latest tracked loot."), icon: "◈", category: "loot", scope: "group", surface: "plain", props: { limit: 10 } },
  { type: "top_players", label: msg("Top players"), description: msg("This month's biggest earners."), icon: "♛", category: "loot", scope: "group", surface: "card", props: { limit: 10 } },
  { type: "boss_activity", label: msg("Most active bosses"), description: msg("What the clan farms most."), icon: "⚔", category: "loot", scope: "group", surface: "card", props: { limit: 10 } },
  { type: "leaderboard", label: msg("Loot leaderboard"), description: msg("GP ranking for a day, week, month or all time."), icon: "☰", category: "loot", scope: "group", surface: "card", props: { limit: 10, period: "month", switchable: false, periods: ["month", "all"] } },
  { type: "npc_board", label: msg("Boss leaderboard"), description: msg("Loot ranking for one boss."), icon: "🐉", category: "loot", scope: "group", surface: "card", props: { npc_id: null, period: "month", limit: 10, switchable: false, periods: ["month", "all"] } },
  { type: "lootboard", label: msg("Lootboard"), description: msg("The lootboard image."), icon: "▤", category: "loot", scope: "group", surface: "card", props: { period: "month" } },
  { type: "live_ticker", label: msg("Live drop feed"), description: msg("Drops as they happen."), icon: "⚡", category: "loot", scope: "group", surface: "plain", props: {} },
  // records
  { type: "records", label: msg("Clan records"), description: msg("Fastest kills held by members."), icon: "⏱", category: "records", scope: "group", surface: "plain", props: { limit: 8 } },
  { type: "pb_board", label: msg("PB board"), description: msg("Ranked times for chosen bosses."), icon: "⏲", category: "records", scope: "group", surface: "card", props: { bosses: [], rows: 5, max_sizes: 3 } },
  // community
  { type: "announcements", label: msg("Announcements"), description: msg("Your latest news posts."), icon: "📣", category: "community", scope: "group", surface: "card", props: { limit: 3 } },
  { type: "event_standings", label: msg("Event standings"), description: msg("Team scores for a running event."), icon: "🚩", category: "community", scope: "group", surface: "card", props: { event_id: null } },
  { type: "wom_achievements", label: msg("Recent achievements"), description: msg("Milestones from Wise Old Man."), icon: "🏆", category: "community", scope: "group", surface: "card", props: { limit: 10 } },
  { type: "recap", label: msg("Recap card"), description: msg("Your latest monthly recap."), icon: "🗓", category: "community", scope: "group", surface: "plain", props: { period: "month" } },
  // player
  { type: "player_links", label: msg("Profile links"), description: msg("Collection log, achievements, recap."), icon: "☷", category: "profile", scope: "player", surface: "plain", props: { items: ["collection_log", "achievements", "recap"], style: "outline", align: "left" }, single: true },
  { type: "player_showcase", label: msg("Character and account"), description: msg("Your character, loot and account tabs."), icon: "🧍", category: "profile", scope: "player", surface: "plain", props: {}, single: true },
  { type: "player_stats", label: msg("Stats"), description: msg("Pick up to 8: loot, log slots, CAs, quests and more."), icon: "▦", category: "profile", scope: "player", surface: "plain", props: { stats: ["monthly_loot", "rank", "clan_points", "top_npc"], columns: "auto", tile_style: "auto" } },
  { type: "player_clog", label: msg("Collection log"), description: msg("Log progress, or the full browsable log."), icon: "📖", category: "records", scope: "player", surface: "card", props: { view: "summary" }, single: true },
  { type: "player_ca", label: msg("Combat achievements"), description: msg("Progress by tier, or every task."), icon: "🗡", category: "records", scope: "player", surface: "card", props: { view: "summary" }, single: true },
  { type: "player_quests", label: msg("Quests and diaries"), description: msg("Quest points and diary tiers."), icon: "📜", category: "records", scope: "player", surface: "card", props: {}, single: true },
  { type: "player_highlights", label: msg("Highlights"), description: msg("Recent pets, log slots, PBs: you pick which."), icon: "✨", category: "loot", scope: "player", surface: "card", props: { types: ["pet", "clog", "pb"], limit: 8 } },
  { type: "personal_bests", label: msg("Personal bests"), description: msg("Your fastest kill times."), icon: "⏱", category: "records", scope: "player", surface: "plain", props: { limit: 12 } },
  { type: "top_bosses", label: msg("Top bosses"), description: msg("Your most-killed bosses this month."), icon: "⚔", category: "loot", scope: "player", surface: "card", props: { limit: 10 } },
  { type: "player_recent_drops", label: msg("Recent drops"), description: msg("Your latest tracked loot."), icon: "◈", category: "loot", scope: "player", surface: "card", props: { limit: 10 } },
  { type: "player_groups", label: msg("Groups"), description: msg("The clans you're in."), icon: "⛨", category: "profile", scope: "player", surface: "plain", props: {}, single: true },
  { type: "player_badges", label: msg("Badges"), description: msg("Badges you've earned."), icon: "✪", category: "profile", scope: "player", surface: "plain", props: {}, single: true },
  // event sites (web186a)
  { type: "event_hero", label: msg("Event header"), description: msg("Name, dates, status and a countdown."), icon: "🚩", category: "event", scope: "event", surface: "plain", props: { tagline: "", show_dates: true, show_countdown: true, align: "center" }, single: true },
  { type: "event_stats", label: msg("At a glance"), description: msg("Teams, dates, sign-up deadline and what's up for grabs."), icon: "▦", category: "event", scope: "event", surface: "plain", props: { stats: ["teams", "duration", "signups_close", "roster_min"], columns: "auto", tile_style: "auto" } },
  { type: "event_team_standings", label: msg("Team standings"), description: msg("Teams ranked by score."), icon: "🏆", category: "event", scope: "event", surface: "card", props: { limit: 10, show_progress: true } },
  { type: "event_board", label: msg("Board"), description: msg("The bingo grid, game board or conquest map."), icon: "▦", category: "event", scope: "event", surface: "card", props: { show_legend: true }, single: true },
  { type: "event_leaderboard", label: msg("Player leaderboard"), description: msg("Top players in the event."), icon: "♛", category: "event", scope: "event", surface: "card", props: { limit: 10 } },
  { type: "event_feed", label: msg("Recent completions"), description: msg("Tasks as they're completed."), icon: "⚡", category: "event", scope: "event", surface: "card", props: { limit: 10 } },
  { type: "event_teams", label: msg("Teams"), description: msg("Every team and its players."), icon: "👥", category: "event", scope: "event", surface: "card", props: { show_members: false } },
  { type: "event_rules", label: msg("Rules"), description: msg("Your rules, with the event description."), icon: "📜", category: "event", scope: "event", surface: "card", props: { body: "", show_description: true } },
  { type: "event_signup", label: msg("Sign-up button"), description: msg("Sends visitors to sign up on DropTracker."), icon: "✚", category: "event", scope: "event", surface: "plain", props: { label: "Sign up", align: "center" } },
  { type: "player_pvp", label: msg("PvP record"), description: msg("Kills, deaths and loot from PvP."), icon: "☠", category: "profile", scope: "player", surface: "plain", props: {}, single: true },
];

export const BLOCK_DEF: Record<string, BlockDef> = Object.fromEntries(
  BLOCK_DEFS.map((d) => [d.type, d]),
);

/** The periods a board shows: just its own, or (switchable) its own plus the
 * offered ones, in the order the editor set. */
export function boardPeriods<T extends string>(period: T, switchable: boolean, offered: readonly T[]): T[] {
  if (!switchable) return [period];
  return offered.includes(period) ? [...offered] : [period, ...offered];
}

export type LayoutKind = "group" | "player" | "event";

/** member_default layouts are player profiles. */
export function layoutKind(scope: LayoutScope): LayoutKind {
  return scope === "group" || scope === "event" ? scope : "player";
}

export function defsForScope(scope: LayoutScope): BlockDef[] {
  const kind = layoutKind(scope);
  return BLOCK_DEFS.filter((d) => !d.retired && (d.scope === "both" || d.scope === kind));
}

export function newBlockId(): string {
  return `b${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function makeBlock(type: PageBlockType, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const def = BLOCK_DEF[type];
  return {
    id: newBlockId(),
    type,
    width: "full",
    surface: def?.surface ?? "plain",
    title: null,
    hide_on: "none",
    ...structuredClone(def?.props ?? {}),
    ...overrides,
  };
}

export const DEFAULT_THEME: PageTheme = {
  preset: "default",
  background: "default",
  header_style: "standard",
  banner_url: null,
  banner_height: "md",
  show_description: true,
  palette: {},
};

/** Fixed ids so the standard layouts are stable across renders (React keys,
 * and the builder's "start from the standard page"). */
function std(id: string, type: PageBlockType, overrides: Record<string, unknown> = {}) {
  return { ...makeBlock(type, overrides), id };
}

/** The standard group page: what every group shows until it publishes its own. */
export function defaultGroupLayout(): PageLayout {
  return {
    version: 1,
    theme: { ...DEFAULT_THEME },
    blocks: [
      std("std-links", "group_links"),
      std("std-stats", "stats_row"),
      // Live and recent events (suggestion #210); left out until the group has one.
      std("std-events", "events_list", { title: "Events" }),
      std("std-bank", "bank"),
      std("std-records", "records", { title: "Clan records" }),
      std("std-top", "top_players", { title: "Top players this month", width: "half" }),
      std("std-bosses", "boss_activity", { title: "Most active bosses", width: "half" }),
      std("std-recent", "recent_drops", { title: "Recent submissions" }),
    ],
  };
}

/** The standard profile. */
export function defaultPlayerLayout(): PageLayout {
  return {
    version: 1,
    theme: { ...DEFAULT_THEME },
    blocks: [
      std("std-plinks", "player_links"),
      std("std-showcase", "player_showcase"),
      std("std-pbs", "personal_bests", { title: "Personal bests" }),
      std("std-pbosses", "top_bosses", { title: "Top bosses this month", width: "half" }),
      std("std-groups", "player_groups", { title: "Groups", width: "half" }),
      std("std-pvp", "player_pvp"),
    ],
  };
}

/** A new event site: mirrors the backend's per-kind template
 * (disc/web_api/event_sites.template_for) closely enough for "start over". */
export function defaultEventLayout(): PageLayout {
  return {
    version: 1,
    theme: { ...DEFAULT_THEME, preset: "dusk", background: "stone" },
    blocks: [
      std("std-ehero", "event_hero"),
      std("std-eglance", "event_stats"),
      std("std-estandings", "event_team_standings"),
      std("std-eboard", "event_board"),
      std("std-efeed", "event_feed", { width: "two_thirds" }),
      // The header already shows the description.
      std("std-erules", "event_rules", { width: "third", show_description: false }),
      std("std-esignup", "event_signup"),
    ],
  };
}

export function defaultLayout(scope: LayoutScope): PageLayout {
  const kind = layoutKind(scope);
  if (kind === "event") return defaultEventLayout();
  return kind === "group" ? defaultGroupLayout() : defaultPlayerLayout();
}

export type LayoutTemplate = {
  key: string;
  label: string;
  description: string;
  build: () => PageLayout;
};

export const GROUP_TEMPLATES: LayoutTemplate[] = [
  { key: "standard", label: msg("Standard"), description: msg("The DropTracker page everyone starts with."), build: defaultGroupLayout },
  {
    key: "pvm",
    label: msg("PvM clan"),
    description: msg("Records and boss boards up front, stone panels."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "wilderness", background: "stone", header_style: "centered" },
      blocks: [
        makeBlock("group_links", { style: "osrs", align: "center" }),
        makeBlock("stats_row"),
        makeBlock("records", { title: "Clan records", surface: "stone" }),
        makeBlock("stats_row", { stats: ["clan_log", "top_boss", "records_held", "pvp_kills"] }),
        makeBlock("pb_board", { title: "Raid times", surface: "stone", width: "half" }),
        makeBlock("boss_activity", { title: "Most farmed", surface: "stone", width: "half" }),
        makeBlock("highlights", { title: "Pets and log slots", surface: "window", types: ["pet", "clog"], width: "half" }),
        makeBlock("recent_drops", { title: "Latest loot", surface: "stone", width: "half" }),
      ],
    }),
  },
  {
    key: "community",
    label: msg("Social clan"),
    description: msg("A welcome scroll, news and your members."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "dusk", header_style: "banner" },
      blocks: [
        makeBlock("markdown", { surface: "scroll", align: "center", body: "## Welcome, adventurer\n\nWe're a friendly clan for every kind of player. Say hello in our Discord!" }),
        makeBlock("buttons", { align: "center", style: "osrs", items: [{ label: "Join our Discord", href: "https://discord.gg/" }] }),
        makeBlock("announcements", { title: "Clan news", width: "two_thirds" }),
        makeBlock("events_list", { title: "Events", width: "third" }),
        makeBlock("stats_row", { stats: ["members", "rank", "clan_log", "points_leader"] }),
        makeBlock("top_players", { title: "Top earners", width: "half" }),
        makeBlock("wom_achievements", { title: "Recent milestones", width: "half" }),
        makeBlock("member_roster", { title: "Our members" }),
      ],
    }),
  },
  {
    key: "minimal",
    label: msg("Minimal"),
    description: msg("Just the essentials, lots of breathing room."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, background: "plain", header_style: "centered" },
      blocks: [
        makeBlock("group_links", { align: "center" }),
        makeBlock("stats_row"),
        makeBlock("recent_drops", { title: "Recent drops" }),
      ],
    }),
  },
];

export const PLAYER_TEMPLATES: LayoutTemplate[] = [
  { key: "standard", label: msg("Standard"), description: msg("The DropTracker profile everyone starts with."), build: defaultPlayerLayout },
  {
    key: "pvmer",
    label: msg("PvMer"),
    description: msg("Personal bests first, on stone."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "wilderness", background: "stone" },
      blocks: [
        makeBlock("player_links", { style: "osrs" }),
        makeBlock("player_stats", { stats: ["clog_slots", "ca_tasks", "pbs_count", "combat_level"] }),
        makeBlock("personal_bests", { title: "Personal bests", surface: "stone", limit: 24 }),
        makeBlock("player_showcase"),
        makeBlock("top_bosses", { title: "Top bosses", surface: "stone", width: "half" }),
        makeBlock("player_recent_drops", { title: "Recent drops", surface: "stone", width: "half" }),
      ],
    }),
  },
  {
    key: "about-me",
    label: msg("About me"),
    description: msg("A short bio on a scroll, then your stats."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "dusk", header_style: "banner" },
      blocks: [
        makeBlock("markdown", { surface: "scroll", align: "center", body: "## About me\n\nWrite a few lines about your account and goals." }),
        makeBlock("player_stats"),
        makeBlock("player_showcase"),
        makeBlock("player_clog", { title: "Collection log", width: "half" }),
        makeBlock("player_ca", { title: "Combat achievements", width: "half" }),
        makeBlock("player_badges", { title: "Badges", width: "half" }),
        makeBlock("player_groups", { title: "Groups", width: "half" }),
      ],
    }),
  },
];

export const EVENT_TEMPLATES: LayoutTemplate[] = [
  { key: "standard", label: msg("Standard"), description: msg("Header, standings, board, live completions and rules."), build: defaultEventLayout },
  {
    key: "board-first",
    label: msg("Board first"),
    description: msg("A banner header, then the board at full width."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "wilderness", background: "stone", header_style: "banner" },
      blocks: [
        makeBlock("event_hero", { align: "left" }),
        makeBlock("event_board", { surface: "stone" }),
        makeBlock("event_team_standings", { title: "Standings", surface: "stone", width: "half" }),
        makeBlock("event_feed", { title: "Latest completions", surface: "stone", width: "half" }),
        makeBlock("event_signup"),
      ],
    }),
  },
  {
    key: "clan-showdown",
    label: msg("Clan showdown"),
    description: msg("For clan-vs-clan events: the clans, the race, then what counts."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "wilderness", background: "starry", header_style: "banner" },
      blocks: [
        makeBlock("event_hero"),
        makeBlock("event_stats", { stats: ["teams", "duration", "signups_close", "roster_min"] }),
        makeBlock("event_team_standings", { title: "The race", surface: "panel", width: "two_thirds" }),
        makeBlock("event_teams", { title: "Clans entered", surface: "panel", width: "third" }),
        makeBlock("event_board", { title: "What counts", surface: "stone" }),
        makeBlock("event_feed", { title: "Latest scores", surface: "panel", width: "half" }),
        makeBlock("event_leaderboard", { title: "Top players", surface: "panel", width: "half" }),
        makeBlock("event_rules", { title: "Rules", surface: "scroll", show_description: false }),
        makeBlock("event_signup"),
      ],
    }),
  },
  {
    key: "race",
    label: msg("Leaderboard race"),
    description: msg("For skill or boss races: players ranked, rules beside."),
    build: () => ({
      version: 1,
      theme: { ...DEFAULT_THEME, preset: "dusk", background: "starry" },
      blocks: [
        makeBlock("event_hero"),
        makeBlock("event_leaderboard", { title: "Leaderboard", width: "two_thirds", limit: 25 }),
        makeBlock("event_rules", { title: "Rules", width: "third", surface: "scroll" }),
        makeBlock("event_signup"),
      ],
    }),
  },
];

export function templatesFor(scope: LayoutScope): LayoutTemplate[] {
  const kind = layoutKind(scope);
  if (kind === "event") return EVENT_TEMPLATES;
  return kind === "group" ? GROUP_TEMPLATES : PLAYER_TEMPLATES;
}

export const SURFACE_LABELS: Record<BlockSurface, { label: string; hint: string }> = {
  plain: { label: msg("None"), hint: msg("Sits straight on the page.") },
  card: { label: msg("Card"), hint: msg("The site's standard card.") },
  stone: { label: msg("Stone"), hint: msg("OSRS interface panel.") },
  window: { label: msg("Window"), hint: msg("OSRS window with a title bar.") },
  parchment: { label: msg("Parchment"), hint: msg("Light paper with dark ink.") },
  scroll: { label: msg("Scroll"), hint: msg("The rolled scroll from our docs.") },
  panel: { label: msg("Glass"), hint: msg("Dark panel with a gold rim.") },
};
