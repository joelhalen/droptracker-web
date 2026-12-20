/**
 * The Data API (v2) reference, as data.
 *
 * Kept here rather than as prose in the page so the endpoint list, the section
 * catalogue and the cost table are one structure that can be rendered
 * consistently and unit-tested for internal consistency (unique keys, sane
 * costs, every endpoint documented). The page is then just a view over it.
 *
 * This mirrors the server's registry in `data_api/sections.py`. It is
 * documentation, not the source of truth — `GET /v2/sections` always reports
 * what the running API actually offers, and the page says so.
 *
 * The costs are measured, not estimated: one unit is roughly 0.05 ms of
 * server work per player, taken from timing every loader over 100 real
 * players. That is why the spread is so wide — `clog_slots` really is 161x
 * `loot`, and pricing them within a factor of 8 of each other (as the first
 * version did) meant the cheap sections subsidised the expensive ones.
 */

import { msg } from "@/lib/i18n";

// i18n-area: account
// Only endpoint titles and summaries and the rate-limit budget descriptions are
// marked for translation; section summaries, parameters and errors are
// technical reference and stay English.

export const API_BASE = "https://api.droptracker.io/v2";

export type SectionCategory = "Core" | "Progress" | "Loot" | "Feed";

export interface ApiSection {
  key: string;
  cost: number;
  category: SectionCategory;
  summary: string;
}

/** Everything `?include=` accepts, cheapest first within each category. */
export const SECTIONS: ApiSection[] = [
  {
    key: "identity",
    cost: 0,
    category: "Core",
    summary:
      "Name, account type, combat and total level, EHB, last sync. Always included — every response says who it is about. last_seen is when the player's DropTracker plugin was last seen (any submission, account sync or event poll), accurate to about 5 minutes, or null if never.",
  },
  {
    key: "meta",
    cost: 0,
    category: "Core",
    summary:
      "Board standing — monthly and all-time rank, with the number of ranked players — plus group memberships. On a group request it also attaches the group's own stats. Free.",
  },
  {
    key: "plugin_config",
    cost: 1,
    category: "Core",
    summary:
      "The player's DropTracker plugin settings as their client last sent them (plugin 6.0.16+): when, plugin and RuneLite versions, settings by section, which ones differ from the defaults, and client environment. null if the plugin has never sent them. Self-reported by the client. Global keys do not receive env.custom_api_endpoint. Not part of `all`, so ask for it by name.",
  },
  {
    key: "loot",
    cost: 1,
    category: "Loot",
    summary:
      "Loot value this month and all time. Read from the same place as the leaderboard, so the two can never disagree.",
  },
  {
    key: "stats",
    cost: 1,
    category: "Progress",
    summary: "Experience in all 24 skills, plus the total.",
  },
  {
    key: "clog",
    cost: 8,
    category: "Progress",
    summary:
      "Collection log progress: slots obtained out of the game's own total, and how many individual slots we hold rows for.",
  },
  {
    key: "combat_achievements",
    cost: 1,
    category: "Progress",
    summary:
      "Combat achievement points, the tier they reach, and the next tier with the points still needed and progress towards it. Points refresh every time the player completes a task; tasks completed comes from account sync.",
  },
  {
    key: "ca_tasks",
    cost: 4,
    category: "Progress",
    summary:
      "Which combat achievement tasks the player has completed, as a sorted array of task ids; /v2/combat-achievements names them (tier, monster, description). Use it to check specific tasks, e.g. the ones an unlock with no collection log slot depends on. From account sync, so absent for a player who has never synced. Not part of include=all; ask for it by name.",
  },
  {
    key: "quests",
    cost: 20,
    category: "Progress",
    summary:
      "Every quest and miniquest by name with its state (not started, in progress, finished), in the in-game order, plus counts by state, quest points and the quest cape. The list comes from account sync, so it is empty for a player who has not synced. quest_points is the highest of the game's own count (sent with account sync), quest-completion notifications and the finished quests summed at the wiki's per-quest values; quest_points_source says which (game, notification or quest_list).",
  },
  {
    key: "diaries",
    cost: 8,
    category: "Progress",
    summary:
      "Achievement diary progress per area, in the game's area order (0 Karamja, 1 Ardougne, 2 Falador, 3 Fremennik, 4 Kandarin, 5 Desert, 6 Lumbridge & Draynor, 7 Morytania, 8 Varrock, 9 Wilderness, 10 Western Provinces, 11 Kourend & Kebos). list gives each area's name and every tier (Easy to Elite) with tasks completed, the tier's total and whether it is complete; tiers_complete, updated_at and synced_at summarise it. areas keeps the original bare {area_id: {tier: completed}} map.",
  },
  {
    key: "points",
    cost: 8,
    category: "Progress",
    summary: "Lifetime DropTracker points earned. These are the site's own points, not a clan's points: for those use /v2/groups/{group_id}/points.",
  },
  {
    key: "badges",
    cost: 1,
    category: "Progress",
    summary: "Badges the player currently holds.",
  },
  {
    key: "pets",
    cost: 3,
    category: "Progress",
    summary: "Pets received, with the date each was recorded.",
  },
  {
    key: "deaths",
    cost: 3,
    category: "Progress",
    summary: "Recorded death count and the most recent one.",
  },
  {
    key: "personal_bests",
    cost: 8,
    category: "Progress",
    summary:
      "Best time per boss, split by team-size bracket. Each entry carries npc_id and npc_name, so there is no id table to keep up to date; /v2/npcs has the full list.",
  },
  {
    key: "loot_npcs",
    cost: 16,
    category: "Loot",
    summary: "Top NPCs by loot value over the requested window.",
  },
  {
    key: "loot_items",
    cost: 121,
    category: "Loot",
    summary: "Top items by loot value over the requested window.",
  },
  {
    key: "clog_slots",
    cost: 161,
    category: "Progress",
    summary:
      "Every recorded collection log slot with its quantity — around 1,500 rows per player, so price a page accordingly.",
  },
  {
    key: "drops",
    cost: 50,
    category: "Feed",
    summary:
      "Individual drops, newest first, inside a bounded window: since / until as unix seconds (default the last 24 hours, at most 7 days) and max_drops rows per player (default 50, at most 200). Every entry carries received_at as unix seconds UTC and image_url (the submitted screenshot, or null). Priced per 24 hours of window — a week costs 350. Not part of `all`; ask for it by name.",
  },
  {
    key: "drop_ids",
    cost: 0,
    category: "Feed",
    summary:
      "Modifier: adds drop_id to every entry of drops — the stable identity you need for exactly-once processing. Free, emits nothing on its own, and does nothing without drops.",
  },
];

export interface ApiParam {
  name: string;
  default?: string;
  description: string;
}

export interface ApiEndpoint {
  method: "GET";
  path: string;
  title: string;
  summary: string;
  auth: boolean;
  params?: ApiParam[];
  example?: string;
}

export const ENDPOINTS: ApiEndpoint[] = [
  {
    method: "GET",
    path: "/v2/groups",
    title: msg("Every group"),
    summary:
      msg("All groups, cursor-paginated, with each one's visible member count. Requires a global key — the scope issued to third-party integrations."),
    auth: true,
    params: [
      { name: "limit", default: "25", description: "Groups per page. Maximum 100." },
      { name: "cursor", description: "The `next_cursor` from your previous response." },
    ],
  },
  {
    method: "GET",
    path: "/v2/players",
    title: msg("Every player"),
    summary:
      msg("All visible players, cursor-paginated, carrying whichever sections you ask for. Requires a global key; a group key pages its own roster instead."),
    auth: true,
    params: [
      { name: "include", default: "identity", description: "Comma-separated section list, or `all`." },
      { name: "limit", default: "25", description: "Players per page. Maximum 100." },
      { name: "cursor", description: "The `next_cursor` from your previous response." },
    ],
  },
  {
    method: "GET",
    path: "/v2/health",
    title: msg("Health"),
    summary: msg("Liveness check. The only endpoint that does not need a key."),
    auth: false,
  },
  {
    method: "GET",
    path: "/v2/meta",
    title: msg("About your key"),
    summary:
      msg("Your key's id, label, tier, what it is scoped to, and the limits currently applied to it. Read your limits from here at runtime rather than hardcoding them — they change when a key is promoted."),
    auth: true,
  },
  {
    method: "GET",
    path: "/v2/sections",
    title: msg("Section catalogue"),
    summary:
      msg("Every section the running API offers and what each one costs. This is the authoritative version of the table on this page."),
    auth: true,
  },
  {
    method: "GET",
    path: "/v2/collection-log",
    title: msg("Collection log structure"),
    summary:
      msg("Every collection log slot — item id and name, grouped into tabs and pages — plus a flat items map of id to name. Read from the game cache and refreshed weekly after the game update, so a new boss's drops are known without anyone editing a file. Game data, not player data: any valid key may read it. Flat cost of 20; updated_at_unix moves only when the structure actually changed, so cache on it. The ids in clog_slots are the keys here."),
    auth: true,
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/collection-log"`,
  },
  {
    method: "GET",
    path: "/v2/combat-achievements",
    title: msg("Combat achievement tasks"),
    summary:
      msg("Every combat achievement task: id, name, description, tier, points, monster and type, plus a count per tier. The ids in the ca_tasks section are the keys here. Read from the game cache; game data, not player data, so any valid key may read it. Flat cost of 20; it only changes when new tasks are released, so fetch it once and cache it."),
    auth: true,
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/combat-achievements"`,
  },
  {
    method: "GET",
    path: "/v2/npcs",
    title: msg("NPC list"),
    summary:
      msg("Every NPC id DropTracker uses (the npc_id in personal_bests, drops and loot_npcs) with its name and Wise Old Man boss slug. Raids, minigames and other content with no single NPC get DropTracker's own ids from 900000 up, flagged synthetic. Each NPC carries ehb: kills_per_hour (kills worth one efficient hour), kills_per_hour_ironman, and source. source is wom when Wise Old Man publishes a rate for the boss, or droptracker for our own estimate from players' kill times and kill counts (most non-boss monsters, newer bosses, raid entry modes); method and sample_size say how an estimate was measured. ehb is null when nothing prices the NPC, and for boss bodyguards, which the boss's rate already covers. Any valid key may read it. Flat cost of 10 for the full list, 2 when filtered; new ids only appear with new content, so fetch it once and cache it."),
    auth: true,
    params: [
      { name: "name", description: "One boss, in any spelling or as a Wise Old Man slug (`theatre_of_blood`). Can match more than one id." },
      { name: "q", description: "Names containing this text, ignoring case (`doom` returns every Doom of Mokhaiotl level)." },
    ],
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/npcs?q=doom"`,
  },
  {
    method: "GET",
    path: "/v2/npcs/{npc_id}",
    title: msg("One NPC"),
    summary:
      msg("One NPC's name, icon, wiki link, ehb rate (as in the list) and drop table from the OSRS Wiki (refreshed weekly). Each drop has item_id, item_name, quantity, noted, rarity (chance per roll, null when the wiki gives none) and rolls. Some bosses keep their table on a related entry, such as raid modes; then source is wiki_family and source_npc_id names the entry it came from. Raid rarities are the chance within the unique table, not per completion. Flat cost of 5."),
    auth: true,
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/npcs/2042"`,
  },
  {
    method: "GET",
    path: "/v2/players/{id_or_name}",
    title: msg("One player"),
    summary:
      msg("A single player by numeric id or exact RSN, carrying whichever sections you ask for."),
    auth: true,
    params: [
      { name: "include", default: "identity", description: "Comma-separated section list, or `all`." },
      { name: "days", default: "30", description: "Window for the loot sections. Maximum 366." },
      { name: "top", default: "10", description: "Rows per player in `loot_npcs` and `loot_items`. Maximum 50." },
      { name: "since", default: "until − 24h", description: "`drops` only: window start, unix seconds UTC. Clamped to at most 7 days before `until`." },
      { name: "until", default: "now", description: "`drops` only: window end, unix seconds UTC. Clamped to now." },
      { name: "max_drops", default: "50", description: "`drops` only: rows per player, newest first. Maximum 200." },
      { name: "npc", description: "`drops` only: a boss name or Wise Old Man boss slug (`barrows_chests`). Restricts the feed, and the per-player cap, to that boss." },
      { name: "min_value", default: "0", description: "`drops` only: skip drops worth less than this many gp (stack total, value × quantity). The per-player cap counts only drops that pass." },
    ],
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/players/joelhalen?include=identity,stats,loot"`,
  },
  {
    method: "GET",
    path: "/v2/groups/{group_id}/players",
    title: msg("A group's roster"),
    summary:
      msg("One page of your group's members, each carrying the same sections. Requires a group-scoped key for that group."),
    auth: true,
    params: [
      { name: "include", default: "identity", description: "Comma-separated section list, or `all`." },
      { name: "limit", default: "25", description: "Players per page. Maximum 100." },
      { name: "cursor", description: "The `next_cursor` from your previous response. Omit for the first page." },
      { name: "days", default: "30", description: "Window for the loot sections. Maximum 366." },
      { name: "top", default: "10", description: "Rows per player in the loot breakdowns. Maximum 50." },
      { name: "since", default: "until − 24h", description: "`drops` only: window start, unix seconds UTC. Clamped to at most 7 days before `until`." },
      { name: "until", default: "now", description: "`drops` only: window end, unix seconds UTC. Clamped to now." },
      { name: "max_drops", default: "50", description: "`drops` only: rows per player, newest first. Maximum 200." },
      { name: "npc", description: "`drops` only: a boss name or Wise Old Man boss slug (`barrows_chests`). Restricts the feed, and the per-player cap, to that boss — the Boss-of-the-Week query." },
      { name: "min_value", default: "0", description: "`drops` only: skip drops worth less than this many gp (stack total, value × quantity). The per-player cap counts only drops that pass." },
    ],
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/groups/19/players?include=identity,drops,drop_ids&npc=barrows_chests&since=1788343200&limit=100"`,
  },
  {
    method: "GET",
    path: "/v2/groups/{group_id}/events",
    title: msg("A group's events"),
    summary:
      msg("The group's upcoming, active and past events, for showing on another site. Each event has its name, kind, start and end (ISO 8601 UTC plus unix seconds), team and player counts, description, whether players can sign up right now and until when, and a link to its page on droptracker.io. Clan-vs-clan events appear for every clan that accepted them, with the host clan named. Only what the public events list shows is returned: private events never appear, and upcoming means a public event with a start date that has not begun yet. Flat cost of 5; cache it for a minute."),
    auth: true,
    params: [
      { name: "status", default: "upcoming,active,past", description: "Comma-separated list of which lists to return." },
      { name: "past_limit", default: "10", description: "Past events returned, most recently finished first. Maximum 50. `past_total` gives the full count." },
    ],
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/groups/7/events?status=upcoming,active"`,
  },
  {
    method: "GET",
    path: "/v2/groups/{group_id}/points",
    title: msg("A group's clan points"),
    summary:
      msg("The group's clan points board, ranked, exactly as its points leaderboard on the site shows it: current members only, manual adjustments included, and a Discord user's accounts added together when the clan combines them. Each row has its rank, points, the account it is shown under (player_id and rsn) and every account behind the total. Hidden players are left out but keep their rank, so ranks can skip a number. A group key reads its own board; a global key reads it only when the clan's board is public. Flat cost of 10; cache it for a minute."),
    auth: true,
    params: [
      { name: "period", default: "all", description: "`all`, `month`, `week`, `day`, a month `YYYYMM`, a day `YYYYMMDD`, an ISO week `YYYYwWW`, or `season:<id>`." },
      { name: "limit", default: "100", description: "Rows per page. Maximum 500." },
      { name: "page", default: "1", description: "Which page. `pages` and `total` say how many there are." },
      { name: "player", description: "An RSN or player id. Returns only that player's row as `entry` (null when they have no points in the period)." },
    ],
    example: `curl -H "Authorization: Bearer $DT_API_KEY" \\
  "${API_BASE}/groups/7/points?period=all&limit=500"`,
  },
];

export interface ApiError {
  status: number;
  meaning: string;
  fix: string;
}

export const ERRORS: ApiError[] = [
  {
    status: 400,
    meaning: "Unknown section, or a malformed parameter.",
    fix: "The response names the section it did not recognise and lists the valid ones.",
  },
  {
    status: 401,
    meaning: "Missing, malformed, unknown, revoked or expired key.",
    fix: "All of those look identical on purpose, so a token cannot be used to probe which keys exist. Check the header format first.",
  },
  {
    status: 403,
    meaning: "A valid key, but not scoped to what you asked for.",
    fix: "Group keys may only read their own group.",
  },
  {
    status: 404,
    meaning: "No such player — or one outside your scope, or hidden.",
    fix: "These are deliberately indistinguishable; otherwise the API would let you enumerate other clans' rosters.",
  },
  {
    status: 429,
    meaning: "A rate-limit budget was exhausted.",
    fix: "`Retry-After` says how long to wait, and the `limit` field names which budget you hit.",
  },
  {
    status: 503,
    meaning: "The query exceeded the server's time limit.",
    fix: "Not a crash — the server gives up cleanly rather than holding the connection. Narrow `days` or ask for fewer sections.",
  },
];

export interface RateLimitBudget {
  name: string;
  description: string;
}

export const BUDGETS: RateLimitBudget[] = [
  { name: "requests_per_min", description: msg("How many calls you may make in a minute.") },
  {
    name: "cost_units_per_min",
    description: msg("How much actual work you may cause in a minute — see the cost model below."),
  },
  { name: "requests_per_day", description: msg("Sustained daily volume.") },
  { name: "max_concurrency", description: msg("How many requests you may have in flight at once.") },
];

/** Section keys grouped for display, in the page's reading order. */
export function sectionsByCategory(): { category: SectionCategory; sections: ApiSection[] }[] {
  const order: SectionCategory[] = ["Core", "Loot", "Progress", "Feed"];
  return order
    .map((category) => ({
      category,
      sections: SECTIONS.filter((s) => s.category === category).sort((a, b) => a.cost - b.cost),
    }))
    .filter((group) => group.sections.length > 0);
}

/**
 * What a request costs: players x the sum of the requested sections.
 *
 * Mirrors the server so the worked examples on the page cannot drift from the
 * arithmetic they describe.
 */
export function requestCost(sectionKeys: string[], players: number): number {
  const perPlayer = sectionKeys.reduce((total, key) => {
    const section = SECTIONS.find((s) => s.key === key);
    return total + (section?.cost ?? 0);
  }, 0);
  return Math.max(1, perPlayer * Math.max(1, players));
}
