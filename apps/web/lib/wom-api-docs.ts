// The Wise Old Man compatible API, as data for /docs/wom-api. Repo-versioned
// like /docs/api: it documents code, so it changes in the same review.
import raw from "./wom-api-examples.json";
import { msg } from "@/lib/i18n";

// i18n-area: account

export const WOM_BASE = "https://api.wiseoldman.net/v2";
export const OUR_BASE = "https://api.droptracker.io/wom/v2";
export const WOM_DOCS = "https://docs.wiseoldman.net/api";

export interface WomExample {
  id: string;
  title: string;
  path: string;
  status: number;
  note: string;
  body: string;
}

export const WOM_EXAMPLES_CAPTURED_AT: string = raw.captured_at;
export const WOM_EXAMPLE_PLAYER: string = raw.player;
export const WOM_EXAMPLE_GROUP_ID: number = raw.group_id;
export const WOM_EXAMPLES: WomExample[] = raw.examples.map((e) => ({
  id: e.id,
  title: e.title,
  path: e.path,
  status: e.status,
  note: e.note,
  body: JSON.stringify(e.body, null, 2),
}));

export function womCurl(path: string, method: "GET" | "POST" = "GET"): string {
  const verb = method === "POST" ? "-X POST " : "";
  return `curl ${verb}-H "x-api-key: dtk_your_key" \\\n  "${OUR_BASE}${path}"`;
}

/** Requests a key may make. Kept beside the tier table in the API service. */
export const WOM_LIMITS = [
  { name: msg("Wise Old Man, with a key"), perMinute: "100", perDay: "20,000", ours: false },
  { name: "DropTracker Standard", perMinute: "150", perDay: "30,000", ours: true },
  { name: "DropTracker Elevated", perMinute: "600", perDay: "200,000", ours: true },
  { name: "DropTracker Partner", perMinute: "2,400", perDay: "2,000,000", ours: true },
];

export interface WomEndpointGroup {
  title: string;
  docs: string;
  endpoints: { method: "GET" | "POST"; path: string; what: string }[];
}

export const WOM_ENDPOINTS: WomEndpointGroup[] = [
  {
    title: msg("Players"),
    docs: `${WOM_DOCS}/players/player-endpoints`,
    endpoints: [
      { method: "GET", path: "/players/search?username=", what: msg("Find players by the start of a name.") },
      { method: "GET", path: "/players/:username", what: msg("Details and latest snapshot.") },
      { method: "GET", path: "/players/id/:id", what: msg("The same, by Wise Old Man player id.") },
      { method: "POST", path: "/players/:username", what: msg("Update the player from the hiscores now.") },
      { method: "GET", path: "/players/:username/gained", what: msg("Gains over a period or between two dates.") },
      { method: "GET", path: "/players/:username/snapshots", what: msg("Snapshot history.") },
      { method: "GET", path: "/players/:username/snapshots/timeline", what: msg("One metric over time.") },
      { method: "GET", path: "/players/:username/records", what: msg("Best gains per period.") },
      { method: "GET", path: "/players/:username/achievements", what: msg("Achievements held.") },
      { method: "GET", path: "/players/:username/achievements/progress", what: msg("Progress towards every achievement.") },
      { method: "GET", path: "/players/:username/names", what: msg("Name change history.") },
      { method: "GET", path: "/players/:username/groups", what: msg("Clans the player is in.") },
    ],
  },
  {
    title: msg("Groups"),
    docs: `${WOM_DOCS}/groups/group-endpoints`,
    endpoints: [
      { method: "GET", path: "/groups?name=", what: msg("Find clans by name.") },
      { method: "GET", path: "/groups/:id", what: msg("Details, members and roles.") },
      { method: "GET", path: "/groups/:id/hiscores?metric=", what: msg("Members ranked in one metric.") },
      { method: "GET", path: "/groups/:id/bulk-hiscores", what: msg("Every member's full snapshot.") },
      { method: "GET", path: "/groups/:id/gained?metric=", what: msg("Members' gains in one metric.") },
      { method: "GET", path: "/groups/:id/bulk-gained", what: msg("Members' gains in every metric.") },
      { method: "GET", path: "/groups/:id/statistics", what: msg("Averages, maxed counts and metric leaders.") },
      { method: "GET", path: "/groups/:id/achievements", what: msg("Members' recent achievements.") },
      { method: "GET", path: "/groups/:id/records?period=&metric=", what: msg("Members' records.") },
      { method: "GET", path: "/groups/:id/name-changes", what: msg("Members' name changes.") },
      { method: "GET", path: "/groups/:id/activity", what: msg("Who joined, left or changed role.") },
      { method: "GET", path: "/groups/:id/csv", what: msg("The member list as CSV.") },
      { method: "POST", path: "/groups/:id/update-all", what: msg("Update every member who is out of date.") },
    ],
  },
  {
    title: msg("Leaderboards and the rest"),
    docs: `${WOM_DOCS}/records/record-endpoints`,
    endpoints: [
      { method: "GET", path: "/records/leaderboard?period=&metric=", what: msg("Top records.") },
      { method: "GET", path: "/deltas/leaderboard?period=&metric=", what: msg("Top current gains.") },
      { method: "GET", path: "/efficiency/leaderboard?metric=", what: msg("Top EHP, EHB or both.") },
      { method: "GET", path: "/efficiency/rates?type=&metric=", what: msg("The EHP and EHB rate tables.") },
      { method: "GET", path: "/names", what: msg("Recent name changes.") },
    ],
  },
];

export const WOM_DIFFERENCES: { title: string; detail: string }[] = [
  {
    title: msg("Only players and clans DropTracker tracks"),
    detail:
      msg("Anyone else returns 404. We track every player who has used the plugin or is a member of a clan on DropTracker."),
  },
  {
    title: msg("History starts in November 2026"),
    detail:
      msg("That is when we began reading the hiscores ourselves. Snapshots, gains, records and achievement dates only go back that far. An achievement a player already had when we first looked is dated 1970 with an accuracy of -1, the way Wise Old Man marks an unknown date."),
  },
  {
    title: msg("No competitions"),
    detail: msg("DropTracker has its own events. The competition endpoints are not offered."),
  },
  {
    title: msg("Nothing here edits a clan"),
    detail:
      msg("Creating, editing or deleting groups, changing members and submitting name changes stay on Wise Old Man or on DropTracker itself."),
  },
  {
    title: msg("Updating a player is immediate, with limits"),
    detail:
      msg("POST /players/:username reads the player from the official hiscores at once. A player can be updated once a minute, and a key can ask 30 times a minute. Updating a whole clan needs no verification code and can be asked once every 10 minutes."),
  },
  {
    title: msg("Ids are Wise Old Man's"),
    detail: msg("Player ids and group ids are the same numbers Wise Old Man uses, so ids you have stored keep working."),
  },
  {
    title: msg("A few fields are Wise Old Man's own"),
    detail:
      msg("The ranks of EHP and EHB are a player's place among Wise Old Man's players, so they are -1 here. Country is null and patron is false. Dates on a clan membership are the clan's own dates."),
  },
  {
    title: msg("Ranks for ironmen"),
    detail: msg("Skill and boss ranks for an ironman are their ranks on the ironman hiscores."),
  },
  {
    title: msg("The five minute period"),
    detail: msg("It is accepted and always returns nothing. Day, week, month and year work."),
  },
  {
    title: msg("Where an answer came from"),
    detail:
      msg("Every response has an X-Data-Source header. It says droptracker, or wiseoldman for the two cases where we pass on Wise Old Man's own answer for a tracked player: name history, and a player we have never been able to read from the hiscores."),
  },
];
