import type {
  EventCaTask,
  EventDetail,
  EventEffort,
  EventEffortBoss,
  EventEffortSkill,
  EventMember,
  EventMemberLastContribution,
  EventPetCategory,
  EventSummary,
  EventTask,
  EventTaskTabs,
  EventTaskDifficulty,
  EventTeam,
  EventTeamRole,
} from "@droptracker/api-types";
import { EVENT_SOLO_BLOCKED_KINDS, EVENT_TASK_DIFFICULTIES } from "@droptracker/api-types";
import { formatGp } from "@/lib/format";
import { msg, type Translator } from "@/lib/i18n";
import { makeTranslator } from "@/lib/i18n/core";
// i18n-area: events

/** English fallback for the helpers below that take an optional translator. */
const EN = makeTranslator("en", null);

/** Default per-team accent palette, indexed by roster order — the fallback
 * when a team has no admin-assigned `color`. Shared by the bingo board, task
 * progress bars, and team pages so a team keeps one color across every event
 * surface.
 *
 * 16 entries so a large clan-vs-clan field (8–12+ clans) gets a distinct color
 * per team instead of wrapping the old 8. The first 8 are unchanged, so no
 * existing team is recolored; the next 8 fill the gaps (indigo, fuchsia, lime,
 * brown, aqua, cyan, rose, lavender) and are picked so positions 0–11 stay
 * clearly distinguishable from one another.
 *
 * "Roster order" means team id order. The backend mirrors this list as
 * TEAM_PALETTE in droptracker-core services/event_team_discord.py and picks
 * the same entry by id ordinal for the team's Discord role color, channel
 * circle and in-game orb, so edit or reorder the two together (a core unit
 * test compares them when both repos are checked out side by side). */
export const TEAM_COLORS = [
  "#e05c4c", // red
  "#4c8fe0", // blue
  "#4cb96b", // green
  "#e0b34c", // gold
  "#a05ce0", // purple
  "#e07f4c", // orange
  "#4cc9c0", // teal
  "#e05ca8", // pink
  "#6d5ce0", // indigo
  "#e05cd0", // fuchsia
  "#c9d94c", // lime
  "#b07a4c", // brown
  "#4cc9a0", // aqua
  "#4c9fd8", // cyan
  "#e04c72", // rose
  "#9c8fd0", // lavender
];

/** id → accent color for a roster: the team's assigned `color` when set,
 * else the palette entry for its roster index. Pass the UNSORTED roster so
 * fallback colors stay stable across re-ranks. */
export function teamColorMap(
  teams: { id: number; color?: string | null }[],
): Map<number, string> {
  return new Map(
    teams.map((t, i) => [t.id, t.color ?? TEAM_COLORS[i % TEAM_COLORS.length]!]),
  );
}

/**
 * Whether team points mean anything in this event.
 *
 * An organiser can run a standard or bingo event purely as a checklist, with
 * every task worth 0 and no line/blackout bonus. Every team then sits on 0
 * points for the whole event, and a column of zeroes crowds out the figure
 * that does move (EHE). Only standard and bingo are judged: the other kinds
 * score through their own mechanics (coins, sets, territory), so their score
 * is never "unused".
 *
 * Deliberately conservative. Any non-zero team score (a manual award counts)
 * or a hidden task list keeps points on, so this can only hide a column that
 * is provably all zeroes by design.
 */
export function eventUsesPoints(event: {
  kind: string;
  tasks: { points: number }[];
  teams: { score: number }[];
  tasks_hidden?: boolean;
  bonus_line_points?: number;
  bonus_blackout_points?: number;
}): boolean {
  if (event.kind !== "standard" && event.kind !== "bingo") return true;
  if (event.teams.some((t) => t.score !== 0)) return true;
  if (event.tasks_hidden || event.tasks.length === 0) return true;
  if ((event.bonus_line_points ?? 0) > 0 || (event.bonus_blackout_points ?? 0) > 0) return true;
  return event.tasks.some((t) => t.points !== 0);
}

/**
 * Projected partial points on a team row (web169a, suggestion #261).
 *
 * While an event with partial points runs, the backend prices what each team
 * would be paid for its unfinished "points from a list" tasks if the event
 * ended now. Folded (the default), `score` already includes it and the row
 * only needs a tooltip; separate, `score` is the banked figure and the UI
 * shows `+N` beside it. `separate` is how the row tells the two apart:
 * folding always moves `score` off `score_banked`.
 */
export function partialPoints(team: {
  score: number;
  score_banked?: number;
  partial_projected?: number;
}, t: Translator = EN): { projected: number; separate: boolean; title: string } | null {
  const projected = team.partial_projected ?? 0;
  if (projected <= 0) return null;
  const separate = team.score_banked === undefined || team.score === team.score_banked;
  const pts = projected.toLocaleString();
  return {
    projected,
    separate,
    title: separate
      ? t("+{pts} partial points: what unfinished tasks would pay if the event ended now", { pts })
      : t("Includes {pts} partial points: what unfinished tasks would pay if the event ended now", { pts }),
  };
}

/** Formation modes (events-prd.md D4) as shown in the admin settings form. */
export const FORMATION_MODE_LABELS: Record<EventDetail["formation_mode"], string> = {
  self_join: msg("Self sign-up — players pick their team"),
  auto_assign: msg("Self sign-up — auto-assigned to a team"),
  signup_pool: msg("Sign-up pool — admins sort teams later"),
  admin_assign: msg("Admin assign — no self sign-up"),
  solo: msg("Free-for-all — everyone competes on their own"),
};

/** One-line help under the formation-mode picker. */
export const FORMATION_MODE_HELP: Record<EventDetail["formation_mode"], string> = {
  self_join: msg("Players sign up from the event page and choose which team to join."),
  auto_assign: msg("Players sign up and are dropped onto the smallest team automatically."),
  signup_pool:
    msg("Players sign up into a pool with no team. You sort them into teams when ready — by hand or with a Randomize button you can re-roll as often as you like."),
  admin_assign: msg("Only admins place players on teams; there is no self sign-up."),
  solo:
    msg("No teams: every player who signs up is ranked on their own, and placement points and the pot go to the top players. Switching a running event to this splits its teams — each player keeps their own progress."),
};

/** Formation modes that let a player sign themselves up. */
export const SELF_SIGNUP_MODES = ["self_join", "auto_assign", "signup_pool", "solo"] as const;

/** Whether an event of this kind/ownership can run free-for-all (the backend
 * refuses the rest with a 422). */
export function soloAllowed(kind: string | null | undefined, mode: string | null | undefined): boolean {
  if ((mode ?? "standard") === "clan_vs_clan") return false;
  return !(EVENT_SOLO_BLOCKED_KINDS as readonly string[]).includes(kind ?? "standard");
}

/** Event ownership shape labels. */
export const EVENT_MODE_LABELS: Record<EventDetail["mode"], string> = {
  standard: msg("Standard — single clan"),
  clan_vs_clan: msg("Clan vs clan — invite an opponent"),
};

/** Players-per-clan wording for a staff-hosted clan-vs-clan event (web119a):
 * "5 to 10", "at least 5", "up to 10", "exactly 4" — or null for no limit.
 * Mirrors services/event_invites.roster_size_text so the DM and the site agree. */
export function rosterSizeText(
  min: number | null | undefined,
  max: number | null | undefined,
  t: Translator = EN,
): string | null {
  if (min && max) return min === max ? t("exactly {min}", { min }) : t("{min} to {max}", { min, max });
  if (min) return t("at least {min}", { min });
  if (max) return t("up to {max}", { max });
  return null;
}

/** Team leadership (web48a): the teams after `playerId` takes `role` on
 * `teamId`, or loses their role (role null). A team has one holder per role,
 * so an appointment also demotes the previous holder, as the Web API's
 * set_team_role does. Other teams come back as the same objects. */
export function withTeamRole(
  teams: EventTeam[],
  teamId: number,
  playerId: number,
  role: EventTeamRole | null,
): EventTeam[] {
  return teams.map((t) => {
    if (t.id !== teamId) return t;
    const members = (t.members ?? []).map((m) =>
      m.player_id === playerId
        ? { ...m, role }
        : role && m.role === role
          ? { ...m, role: null }
          : m,
    );
    return { ...t, members };
  });
}

/** Whether anyone holds a team's authority. A co-leader alone counts, since
 * the Web API accepts either role for the team's turn actions. */
export function teamHasLeadership(members: readonly Pick<EventMember, "role">[]): boolean {
  return members.some((m) => m.role != null);
}

/** Submission policies as shown in the admin settings form. */
export const SUBMISSION_POLICY_LABELS: Record<EventDetail["submission_policy"], string> = {
  all: msg("All submissions count"),
  confirm_non_api: msg("Non-plugin submissions need review"),
  api_only: msg("Plugin submissions only"),
};

/** What each submission policy does to incoming submissions (settings help). */
export const SUBMISSION_POLICY_HELP: Record<EventDetail["submission_policy"], string> = {
  all: msg("Every submission counts toward tasks, no matter how it was sent."),
  confirm_non_api:
    msg("Submissions from the RuneLite plugin count immediately; anything else queues in Review as a pending completion until an admin confirms it."),
  api_only: msg("Only submissions sent by the RuneLite plugin count. Everything else is ignored."),
};

export const TASK_TYPE_LABELS: Record<EventTask["type"], string> = {
  item_collection: msg("Item collection"),
  kc_target: msg("Kill count"),
  xp_target: msg("XP target"),
  ehp_target: msg("EHP (manual)"),
  ehb_target: msg("EHB (manual)"),
  pb_target: msg("Personal best"),
  skill_target: msg("Skill level"),
  loot_value: msg("Loot value"),
  pet_collection: msg("Pet"),
  ca_target: msg("Combat achievement"),
  slayer_target: msg("Slayer tasks"),
  loot_sweep: msg("Loot Sweep set"),
  competition: msg("Competition race"),
  custom: msg("Custom (manual)"),
};

/** What each task type means / how the engine completes it (task-form help). */
export const TASK_TYPE_HELP: Record<EventTask["type"], string> = {
  item_collection:
    msg("Collect a specific item — or any / all / points-worth from a list. Credited from drops and collection log entries. Lists can also include pets (use the Pets search tab) — those are credited from pet submissions."),
  kc_target:
    msg("Kill an NPC a number of times — list several NPCs and a kill of any of them counts. Kills are counted from tracked drops."),
  xp_target: msg("Gain an amount of XP in a skill during the event."),
  ehp_target: msg("Reach an efficient-hours-played goal. Completed manually via an admin award."),
  ehb_target: msg("Reach an efficient-hours-bossed goal. Completed manually via an admin award."),
  pb_target: msg("Beat a boss within a time limit. Completed by a tracked personal best."),
  skill_target: msg("Reach a skill level during the event."),
  loot_value: msg("Earn a GP amount from drops — optionally only from specific NPCs."),
  pet_collection:
    msg("Obtain a pet — a specific one, any pet from a category (boss / skilling / raids), or any pet at all. Credited from pet submissions."),
  ca_target:
    msg("Complete combat achievements. Pick them by name, or pick bosses and tiers and every achievement there counts."),
  slayer_target:
    msg("Complete slayer tasks. Turael, Aya and Spria don't count unless you say so — they reset the streak and are how players skip tasks — or name exactly which masters count, pin specific assignments, or keep it to boss tasks. Credited from the plugin's slayer task completions."),
  loot_sweep:
    msg("One boss/“set” worth of items (Loot Sweep events only). Each item scores points that decay on every repeat receipt (capped per item); collecting the whole set awards a bonus. Never “completes” — it accrues points until the event ends."),
  competition:
    msg("The Skill/Boss of the Week race itself (competition events only). Managed from the event's Competition settings — not editable here."),
  custom: msg("Anything else. Completed manually via an admin award."),
};

/** Difficulty-tier display names. The stored values are the legacy
 * board-game rune elements (air easiest → fire hardest) — kept for DB/API
 * compat — but every dropdown/badge shows the plain difficulty instead. */
export const TASK_DIFFICULTY_LABELS: Record<EventTaskDifficulty, string> = {
  air: msg("Easy"),
  water: msg("Medium"),
  earth: msg("Hard"),
  fire: msg("Elite"),
};

/** Where a task sits on the participant task list's difficulty filter: its
 * tier, or "none" when the organisers never gave it one. Difficulty is
 * optional, so plenty of tasks (and whole events) have none. */
export type TaskDifficultyBucket = EventTaskDifficulty | "none";

/** Filter/section order: easiest first, untiered last. */
export const TASK_DIFFICULTY_BUCKETS: readonly TaskDifficultyBucket[] = [
  ...EVENT_TASK_DIFFICULTIES,
  "none",
];

export const TASK_DIFFICULTY_BUCKET_LABELS: Record<TaskDifficultyBucket, string> = {
  ...TASK_DIFFICULTY_LABELS,
  none: msg("No difficulty"),
};

export function taskDifficultyBucket(task: Pick<EventTask, "difficulty">): TaskDifficultyBucket {
  return task.difficulty ?? "none";
}

export type TaskDifficultySection<T> = { difficulty: TaskDifficultyBucket; tasks: T[] };

/** Split a task list into difficulty sections in `TASK_DIFFICULTY_BUCKETS`
 * order. Tasks keep the event's own order within a section, and a tier with
 * no tasks gets no section. */
export function groupTasksByDifficulty<T extends Pick<EventTask, "difficulty">>(
  tasks: readonly T[],
): TaskDifficultySection<T>[] {
  const byBucket = new Map<TaskDifficultyBucket, T[]>();
  for (const task of tasks) {
    const bucket = taskDifficultyBucket(task);
    const list = byBucket.get(bucket);
    if (list) list.push(task);
    else byBucket.set(bucket, [task]);
  }
  return TASK_DIFFICULTY_BUCKETS.flatMap((difficulty) => {
    const list = byBucket.get(difficulty);
    return list ? [{ difficulty, tasks: list }] : [];
  });
}

/** One tab of an event's task list (web187a): an organiser's tab, or the
 * "Other" catch-all (key null) for tasks with no tab or a removed one. */
export type TaskTabSection<T> = { key: string | null; label: string; tasks: T[] };

/** The tabs the event page shows, when the organisers switched them on:
 * their tabs in their order, then "Other" if any task is outside them.
 * A tab with no tasks is left out, so visitors never open an empty one.
 * Null when tabs are off or would split nothing (every task in one tab). */
export function groupTasksByTab<T extends { tab?: string | null }>(
  tasks: readonly T[],
  config: EventTaskTabs | null | undefined,
  otherLabel: string,
): TaskTabSection<T>[] | null {
  if (!config?.enabled || config.tabs.length === 0) return null;
  const byKey = new Map<string, T[]>(config.tabs.map((tab) => [tab.key, []]));
  const other: T[] = [];
  for (const task of tasks) {
    const list = task.tab ? byKey.get(task.tab) : undefined;
    if (list) list.push(task);
    else other.push(task);
  }
  const sections: TaskTabSection<T>[] = config.tabs
    .map((tab) => ({ key: tab.key as string | null, label: tab.label, tasks: byKey.get(tab.key) ?? [] }))
    .filter((section) => section.tasks.length > 0);
  if (other.length) sections.push({ key: null, label: otherLabel, tasks: other });
  return sections.length > 1 ? sections : null;
}

/** Pet categories the engine can gate on (utils/osrs_pets.py). `misc` is
 * opt-in — a bare "any pet" task excludes those trivial/stackable pets. */
export const PET_CATEGORY_LABELS: Record<string, string> = {
  boss: msg("Boss pets"),
  skilling: msg("Skilling pets"),
  raids: msg("Raids pets"),
  clue: msg("Clue pets"),
  minigame: msg("Minigame pets"),
  misc: msg("Misc pets (stackable / trivial)"),
};

/** Category keys offered in the pet task builder, in display order. */
export const PET_CATEGORY_KEYS = [
  "boss",
  "skilling",
  "raids",
  "clue",
  "minigame",
  "misc",
] as const;

/** Canonical OSRS skills as RuneLite reports them (xp/skill task targets). */
export const OSRS_SKILLS = [
  "Attack", "Strength", "Defence", "Ranged", "Prayer", "Magic",
  "Runecraft", "Hitpoints", "Crafting", "Mining", "Smithing", "Fishing",
  "Cooking", "Firemaking", "Woodcutting", "Agility", "Herblore",
  "Thieving", "Fletching", "Slayer", "Farming", "Construction", "Hunter",
  "Sailing",
] as const;

/** "2:30" ⇒ 150 seconds; also accepts "h:mm:ss" and plain seconds. */
export function parseTimeToSeconds(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  if (/^\d+$/.test(v)) return parseInt(v, 10);
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/.exec(v);
  if (!m || m[2] === undefined || m[3] === undefined) return null;
  return (m[1] ? parseInt(m[1], 10) * 3600 : 0) + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

export function formatSeconds(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

/** Parsed task config, {} on any failure (mirrors the engine's parser). */
export function taskConfig(task: Pick<EventTask, "config">): Record<string, unknown> {
  if (!task.config) return {};
  try {
    const parsed: unknown = JSON.parse(task.config);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Per-item partial points on "each item counts once" list tasks
 * (config.partial_item_points). With the event's partial points on, a team
 * that ends without the full set gets this much per different item instead
 * of a share of the task points. Mirrors the backend's utils/partial_points.py.
 */
export const PARTIAL_ITEM_POINTS_MIN = 1;
export const PARTIAL_ITEM_POINTS_MAX = 100_000;
export const PARTIAL_ITEM_MODES: readonly string[] = ["all_of", "any_of_distinct"];

// ── Repeatable tasks (mirrors the backend's utils/task_repeat.py) ──────────
// A repeatable task keeps a running total: every whole multiple of its goal is
// another completion that pays the task's points again, up to an optional cap
// (`config.max_completions`; absent = no limit). Standard events only.

export const REPEAT_MAX_MIN = 2;
export const REPEAT_MAX_MAX = 10_000;

const REPEATABLE_TASK_TYPES: ReadonlySet<string> = new Set([
  "item_collection",
  "kc_target",
  "xp_target",
  "loot_value",
  "pet_collection",
  "ca_target",
  "slayer_target",
  "pb_target",
  "custom",
  "ehp_target",
  "ehb_target",
]);

/** Whether a task of this shape CAN repeat: tasks that count up (quantities,
 * kills, XP, GP, pets, CAs, slayer tasks, kills under a time). Sets, groups,
 * either-or tasks, levels and unique-player goals finish once. */
export function repeatEligible({
  type,
  itemMode,
  pbMode,
}: {
  type: string;
  /** item_collection's config kind, or "single" for a plain item. */
  itemMode?: string | null;
  pbMode?: string | null;
}): boolean {
  if (!REPEATABLE_TASK_TYPES.has(type)) return false;
  if (type === "item_collection") {
    const mode = itemMode ?? "single";
    return mode === "single" || mode === "any_of" || mode === "point_collection";
  }
  if (type === "pb_target") return (pbMode ?? "times") === "times";
  return true;
}

/** Combat achievements matching what was typed: every word must appear in the
 * name, boss or tier. Names that match come first. `chosen` is left out. */
export function searchCaTasks(
  tasks: EventCaTask[],
  query: string,
  chosen: string[],
  limit = 30,
): EventCaTask[] {
  const fold = (s: string) => s.toLowerCase().replace(/[’'‘]/g, "");
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const taken = new Set(chosen.map((n) => n.toLowerCase()));
  const byName: EventCaTask[] = [];
  const rest: EventCaTask[] = [];
  for (const task of tasks) {
    if (taken.has(task.name.toLowerCase())) continue;
    const name = fold(task.name);
    if (words.every((w) => name.includes(w))) byName.push(task);
    else {
      const all = `${name} ${fold(task.monster)} ${fold(task.tier)}`;
      if (words.every((w) => all.includes(w))) rest.push(task);
    }
  }
  return [...byName, ...rest].slice(0, limit);
}

/** The achievements a combat achievement task names: its one target, or a
 * list picked by name. Empty when it was built from bosses and tiers. */
export function namedCaTasks(target: string | null | undefined, config: Record<string, unknown>) {
  if (target) return [target];
  if (Array.isArray(config.monsters) && config.monsters.length) return [];
  return Array.isArray(config.task_names) ? (config.task_names as string[]) : [];
}

/** The goal after the picked list changes. It follows the list while it asks
 * for every achievement on it, and never asks for more than are listed. */
export function caGoalAfterChange(goal: number, before: number, after: number): number {
  return goal === before || goal > after ? Math.max(1, after) : goal;
}

/** Whether "each one counts once per team" (`config.once_each`) means anything
 * on a task of this shape: it must accept several different pets or items.
 * Mirrors the backend's `once_each_eligible`. */
export function onceEachEligible({
  type,
  itemMode,
  petMode,
}: {
  type: string;
  itemMode?: string | null;
  /** pet_collection's picker mode; "specific" names one pet. */
  petMode?: string | null;
}): boolean {
  if (type === "pet_collection") return petMode !== "specific";
  return type === "item_collection" && itemMode === "any_of";
}

/** A task's repeat setting as the engine applies it on an event of
 * `eventKind`: `null` when it finishes once, else `{ max }` (`max: null` =
 * no limit). */
export function taskRepeat(
  task: Pick<EventTask, "type" | "config">,
  eventKind?: string | null,
): { max: number | null } | null {
  if ((eventKind ?? "standard") !== "standard") return null;
  const cfg = taskConfig(task);
  if (cfg.repeatable !== true) return null;
  const itemMode = typeof cfg.kind === "string" ? cfg.kind : "single";
  const pbMode = typeof cfg.mode === "string" ? cfg.mode : "times";
  if (!repeatEligible({ type: task.type, itemMode, pbMode })) return null;
  const max = cfg.max_completions;
  return { max: typeof max === "number" && max >= 1 ? max : null };
}

/** Short badge text for a repeatable task: "Repeatable" / "Up to 5×". */
export function repeatBadge(repeat: { max: number | null }, t: Translator = EN): string {
  return repeat.max != null ? t("Repeatable, up to {max}×", { max: repeat.max }) : t("Repeatable");
}

/** One sub-requirement of a `kind: "groups"` config (or of an either-or
 * path). `any_of_distinct` needs `need` DIFFERENT items, each counting once. */
export type TaskConfigGroup = {
  mode: "all_of" | "any_of" | "any_of_distinct";
  need: number;
  items: string[];
};

/** Short "all 3" / "any 2 of 5" / "any 10 different of 24" part of a summary. */
export function groupSummary(g: {
  mode: TaskConfigGroup["mode"];
  need: number;
  items: readonly unknown[];
}, t: Translator = EN): string {
  // Also used point-free (`.map(groupSummary)`), where the second argument is an index.
  if (typeof t !== "function") t = EN;
  const total = g.items.length;
  if (g.mode === "all_of") return t("all {total}", { total });
  if (g.mode === "any_of_distinct") return t("any {need} different of {total}", { need: g.need, total });
  return t("any {need} of {total}", { need: g.need, total });
}

function parseConfigGroups(raw: unknown): TaskConfigGroup[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { mode?: string; need?: number; items?: unknown[] }[]).map((g) => {
    const items = (Array.isArray(g.items) ? g.items : []).flatMap((it) => {
      if (typeof it === "string") return [it];
      const name = (it as { item_name?: string } | null)?.item_name;
      return name ? [name] : [];
    });
    const mode =
      g.mode === "any_of" || g.mode === "any_of_distinct" ? g.mode : ("all_of" as const);
    return {
      mode,
      need: mode !== "all_of" && typeof g.need === "number" && g.need >= 1 ? g.need : items.length,
      items,
    };
  });
}

/** Structured groups of a combined-requirements config, [] otherwise. */
export function taskConfigGroups(task: Pick<EventTask, "config">): TaskConfigGroup[] {
  const cfg = taskConfig(task);
  if (cfg.kind !== "groups") return [];
  return parseConfigGroups(cfg.groups);
}

/** Metric alternatives an either-or path may be instead of an item list
 * ("boss pet OR 5,000 GWD kills"): kill count, or GP of drops. */
export type PathMetric = "kc" | "loot_value";

/** One alternative of a `kind: "any_path"` (either-or) config. Item paths
 * carry `groups`; metric paths carry `metric` + `need` (+ optional `npcs`);
 * points paths carry `kind: "points"` + a weighted `items` list + `need`. */
export type TaskConfigPath = {
  label: string | null;
  groups: TaskConfigGroup[];
  metric?: PathMetric;
  need?: number;
  npcs?: string[];
  kind?: "points";
  items?: { item_name: string; points: number }[];
};

/** Structured paths of an either-or config, [] otherwise. Completing ANY
 * path completes the task ("dryness protection", suggestion #52). */
export function taskConfigPaths(task: Pick<EventTask, "config">): TaskConfigPath[] {
  const cfg = taskConfig(task);
  if (cfg.kind !== "any_path" || !Array.isArray(cfg.paths)) return [];
  return (
    cfg.paths as {
      label?: unknown;
      groups?: unknown;
      metric?: unknown;
      need?: unknown;
      npcs?: unknown;
      kind?: unknown;
      items?: unknown;
    }[]
  ).map((p) => {
    const label = typeof p.label === "string" && p.label.trim() ? p.label : null;
    if (p.metric === "kc" || p.metric === "loot_value") {
      return {
        label,
        groups: [],
        metric: p.metric,
        need: typeof p.need === "number" && p.need >= 1 ? p.need : 1,
        npcs: Array.isArray(p.npcs)
          ? p.npcs.filter((n): n is string => typeof n === "string" && n.trim().length > 0)
          : [],
      };
    }
    if (p.kind === "points") {
      return {
        label,
        kind: "points" as const,
        groups: [],
        need: typeof p.need === "number" && p.need >= 1 ? p.need : 1,
        items: (Array.isArray(p.items) ? p.items : []).flatMap((it) => {
          const name =
            typeof it === "string" ? it : (it as { item_name?: string } | null)?.item_name;
          if (!name) return [];
          const pts = typeof it === "object" && it ? (it as { points?: number }).points : undefined;
          return [{ item_name: name, points: typeof pts === "number" && pts >= 1 ? pts : 1 }];
        }),
      };
    }
    return { label, groups: parseConfigGroups(p.groups) };
  });
}

/** Optional per-item source-NPC restriction (`config.item_npcs`, a flat
 * `{item_name: [npc, ...]}` map used by multi-item tasks so it reaches groups /
 * any_path whose stored item lists are bare name strings). Keys keep their
 * stored (canonical) casing. */
function parseItemNpcs(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      const npcs = v.filter((n): n is string => typeof n === "string" && n.trim().length > 0);
      if (npcs.length) out[k] = npcs;
    }
  }
  return out;
}

/** Per-item source restriction for a multi-item task (`{item_name: [npc]}`). */
export function taskItemNpcs(task: Pick<EventTask, "config">): Record<string, string[]> {
  return parseItemNpcs(taskConfig(task).item_npcs);
}

/** Lower-cased names in an item-list config flagged as PETS
 * (`config.pet_items`): credited from pet submissions, not drops/clogs. */
export function taskConfigPetNames(task: Pick<EventTask, "config">): Set<string> {
  const raw = taskConfig(task).pet_items;
  return new Set(
    Array.isArray(raw)
      ? raw
          .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
          .map((n) => n.toLowerCase())
      : [],
  );
}

/** Lower-cased names an item task counts once per drop, whatever the stack
 * size (`config.per_drop_items`): 3 Hueycoatl hides in one drop count as 1. */
export function taskConfigPerDropNames(task: Pick<EventTask, "config">): Set<string> {
  const raw = taskConfig(task).per_drop_items;
  return new Set(
    Array.isArray(raw)
      ? raw
          .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
          .map((n) => n.toLowerCase())
      : [],
  );
}

/** Mark the entries whose names are in `names` (lower-cased) as per-drop. */
export function withPerDrop<T extends { name: string }>(
  entries: T[],
  names: Set<string>,
): (T & { perDrop?: boolean })[] {
  if (!names.size) return entries;
  return entries.map((e) => (names.has(e.name.toLowerCase()) ? { ...e, perDrop: true } : e));
}

/** The `per_drop_items` list to save: flagged, non-pet names, each once. */
export function perDropItemsFromEntries(
  entries: { name: string; perDrop?: boolean; isPet?: boolean }[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const e of entries) {
    const key = e.name.toLowerCase();
    if (e.perDrop && !e.isPet && !seen.has(key)) {
      seen.add(key);
      out.push(e.name);
    }
  }
  return out;
}

/** Task-level source restriction for a single-item task (`config.source_npcs`). */
export function taskSourceNpcs(task: Pick<EventTask, "config">): string[] {
  const raw = taskConfig(task).source_npcs;
  return Array.isArray(raw) ? raw.filter((n): n is string => typeof n === "string") : [];
}

/** The four DT2 vestiges. Each one's boss drops a Gold ring, then two, on the
 * rolls before the vestige itself (backend: utils/vestige_rings.py). */
export const DT2_VESTIGES = [
  "Ultor vestige",
  "Magus vestige",
  "Venator vestige",
  "Bellator vestige",
] as const;

/** Item id of the Gold ring, for its icon. */
export const GOLD_RING_ITEM_ID = 1635;

const itemKey = (name: string) => name.trim().toLowerCase().split(/\s+/).join(" ");
const VESTIGE_KEYS = new Set<string>(DT2_VESTIGES.map(itemKey));

/** Whether an item name is one of the DT2 vestiges (case and spacing ignored,
 * like the engine's name match). */
export function isVestigeName(name: string): boolean {
  return VESTIGE_KEYS.has(itemKey(name));
}

/** Whether an item name is the Gold ring. A list that names it counts a ring
 * as a ring, so the "Gold rings count as vestiges" switch has no effect there. */
export function isGoldRingName(name: string): boolean {
  return itemKey(name) === "gold ring";
}

/** Whether a Gold ring from a vestige's boss counts as that vestige on this
 * task (`config.vestige_rings`). On unless explicitly switched off, which is
 * also how every task built before the switch existed behaves. */
export function vestigeRingsCount(task: Pick<EventTask, "config">): boolean {
  return taskConfig(task).vestige_rings !== false;
}

/** Whether a duplicate pet counts on a task of this type when its config
 * doesn't say (`config.duplicate_pets`; backend: utils/duplicate_pets.py).
 * They count on every task a pet can score on; only `false` is ever stored. */
export function duplicatePetsDefault(type: string): boolean {
  return type === "item_collection" || type === "pet_collection" || type === "loot_sweep";
}

/** Whether a duplicate of a pet the player already owns counts toward this
 * task (`config.duplicate_pets`). Only a real boolean overrides the default. */
export function duplicatePetsCount(task: Pick<EventTask, "type" | "config">): boolean {
  const value = taskConfig(task).duplicate_pets;
  return typeof value === "boolean" ? value : duplicatePetsDefault(task.type);
}

/** Whether an item_collection task names `item` itself, as its single target
 * or anywhere in its item list (case and spacing ignored). */
export function taskListsItem(
  task: Pick<EventTask, "type" | "target" | "config">,
  item: string,
): boolean {
  if (task.type !== "item_collection") return false;
  const key = itemKey(item);
  if (task.target && itemKey(task.target) === key) return true;
  return taskConfigItems(task).some((it) => itemKey(it.item_name) === key);
}

/** pb_target completion requirement (config `{mode, need}`): beat the time N
 * times / N unique players each beat it / every rostered team member beats
 * it. Config-less tasks are the legacy `times` ×1 (complete on first beat). */
export type PbRequirementMode = "times" | "unique_players" | "whole_team";

export function pbRequirement(
  task: Pick<EventTask, "config">,
): { mode: PbRequirementMode; need: number } {
  const cfg = taskConfig(task);
  const mode =
    cfg.mode === "unique_players" || cfg.mode === "whole_team" || cfg.mode === "times"
      ? (cfg.mode as PbRequirementMode)
      : "times";
  const need = typeof cfg.need === "number" && cfg.need >= 1 ? Math.floor(cfg.need) : 1;
  return { mode, need };
}

/** Mirrors `RESET_MASTER_IDS` / the names in the backend's
 * `utils/slayer_masters.py`: Turael (whose slot Aya shares) is 1, Spria is 9.
 * Used only to RECOGNISE a stored default (so the form shows "the default"
 * rather than two ticked boxes) and to label it before the catalog has
 * loaded; what a task saves comes from the server. */
export const SLAYER_RESET_MASTER_IDS: readonly number[] = [1, 9];
export const SLAYER_RESET_MASTER_NAMES: Record<number, string> = { 1: "Turael/Aya", 9: "Spria" };

export type SlayerRequirement = {
  /** Allow-list of master ids, or null when the task is a deny-list. */
  masters: number[] | null;
  /** Deny-list of master ids; empty means every master counts. Ignored when
   * `masters` is set. */
  excludeMasters: number[];
  /** Assignment names the task is pinned to; empty means any. */
  tasks: string[];
  bossOnly: boolean;
};

function masterIdList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const v of raw) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isInteger(n) && n > 0 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** A slayer_target's stored criteria. A config with no master key at all is
 * the server's default (the reset masters excluded), which is what a task
 * saved through the form without touching the masters looks like. */
export function slayerRequirement(task: Pick<EventTask, "config">): SlayerRequirement {
  const cfg = taskConfig(task);
  const masters = masterIdList(cfg.masters);
  const exclude =
    "exclude_masters" in cfg ? masterIdList(cfg.exclude_masters) : [...SLAYER_RESET_MASTER_IDS];
  return {
    masters: masters.length ? masters : null,
    excludeMasters: masters.length ? [] : exclude,
    tasks: Array.isArray(cfg.tasks)
      ? cfg.tasks.filter((t): t is string => typeof t === "string" && t.trim() !== "")
      : [],
    bossOnly: cfg.boss_only === true,
  };
}

/** True when a deny-list is exactly the server's default exclusion. */
export function isDefaultSlayerExclusion(ids: readonly number[]): boolean {
  if (ids.length !== SLAYER_RESET_MASTER_IDS.length) return false;
  const sorted = [...ids].sort((a, b) => a - b);
  return sorted.every((v, i) => v === SLAYER_RESET_MASTER_IDS[i]);
}

/** One line for a slayer_target — "25 slayer tasks — any master except
 * Turael/Aya, Spria — boss tasks only". `names` is the catalog's id → name
 * map; an id nobody knows prints as "#id" rather than vanishing. */
export function slayerRequirementSummary(
  req: SlayerRequirement,
  count: number,
  names: Record<number, string> = {},
  t: Translator = EN,
): string {
  const name = (id: number) => names[id] ?? SLAYER_RESET_MASTER_NAMES[id] ?? `#${id}`;
  const parts = [t.plural(count, "{count} slayer task", "{count} slayer tasks")];
  if (req.masters) parts.push(t("from {masters}", { masters: req.masters.map(name).join(" / ") }));
  else if (req.excludeMasters.length === 0) parts.push(t("any master"));
  else parts.push(t("any master except {masters}", { masters: req.excludeMasters.map(name).join(", ") }));
  if (req.tasks.length)
    parts.push(
      req.tasks.length <= 3
        ? req.tasks.join(" / ")
        : t.plural(req.tasks.length, "{count} assignment", "{count} assignments"),
    );
  if (req.bossOnly) parts.push(t("boss tasks only"));
  return parts.join(" — ");
}

/** Items in an item-list config, for display chips (groups and either-or
 * paths are flattened; paths may share items, so names are de-duplicated).
 * `npcs` carries the item's source restriction, if any. */
export function taskConfigItems(
  task: Pick<EventTask, "config">,
): { item_name: string; points?: number; npcs?: string[] }[] {
  const cfg = taskConfig(task);
  const itemNpcs = parseItemNpcs(cfg.item_npcs);
  const npcByLower: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(itemNpcs)) npcByLower[k.toLowerCase()] = v;
  const items = Array.isArray(cfg.items)
    ? cfg.items
    : Array.isArray(cfg.any_of) // legacy bare any_of list (backend still accepts it)
      ? cfg.any_of
      : cfg.kind === "any_path"
        ? taskConfigPaths(task).flatMap((p) => [
            ...p.groups.flatMap((g) => g.items),
            ...(p.items ?? []),
          ])
        : taskConfigGroups(task).flatMap((g) => g.items);
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  return items.flatMap((it) => {
    const name = typeof it === "string" ? it : (it as { item_name?: string } | null)?.item_name;
    if (!name) return [];
    const key = name.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    const points = typeof it === "object" && it ? (it as { points?: number }).points : undefined;
    const npcs = npcByLower[key];
    return [
      {
        item_name: name,
        ...(points !== undefined ? { points } : {}),
        ...(npcs ? { npcs } : {}),
      },
    ];
  });
}

/** The pets a manual award on a pet task can name, or `null` while the pet
 * catalog it needs hasn't loaded. Empty for a task about one pet (nothing to
 * choose) and for other task types. Mirrors the backend's `pet_task_accepts`. */
export function petAwardNames(
  task: Pick<EventTask, "type" | "target" | "config">,
  catalog: EventPetCategory[] | null,
): string[] | null {
  if (task.type !== "pet_collection" || task.target) return [];
  const cfg = taskConfig(task);
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];
  let names = strings(cfg.pets);
  if (!names.length) {
    if (!catalog) return null;
    const keys = strings(cfg.categories);
    names = catalog
      .filter((c) => (keys.length ? keys.includes(c.key) : c.key !== "misc"))
      .flatMap((c) => c.pets.map((p) => p.name));
  }
  // The raids pets sit under bosses too.
  const byKey = new Map(names.map((n) => [n.toLowerCase(), n]));
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** A Loot Sweep task's groups for the manual-award picker: label, bosses and
 * items in config order (indices line up with the server's groups/items). */
export function sweepAwardGroups(
  task: Pick<EventTask, "config">,
): { label: string | null; npcs: string[]; items: { item_name: string; points?: number }[] }[] {
  const cfg = taskConfig(task);
  const groups = Array.isArray(cfg.groups) ? cfg.groups : [];
  return groups.flatMap((g: unknown) => {
    if (!g || typeof g !== "object") return [];
    const raw = g as { label?: unknown; npcs?: unknown; items?: unknown };
    const npcs = Array.isArray(raw.npcs)
      ? raw.npcs.filter((n): n is string => typeof n === "string")
      : [];
    const items = (Array.isArray(raw.items) ? raw.items : []).flatMap((it: unknown) => {
      const name =
        typeof it === "string" ? it : (it as { item_name?: unknown } | null)?.item_name;
      if (typeof name !== "string" || !name) return [];
      const points =
        it && typeof it === "object" ? (it as { points?: unknown }).points : undefined;
      return [{ item_name: name, ...(typeof points === "number" ? { points } : {}) }];
    });
    const label = typeof raw.label === "string" && raw.label ? raw.label : (npcs[0] ?? null);
    return [{ label, npcs, items }];
  });
}

/** Resolve a `sweep:<group>:<item>` award choice to the item name and the
 * boss to store with it (the group's first NPC). The boss only matters when
 * the item sits in several groups; the server ignores it otherwise. */
export function sweepAwardPart(
  task: Pick<EventTask, "config">,
  part: string,
): { item_name: string; npc?: string } | null {
  const m = /^sweep:(\d+):(\d+)$/.exec(part);
  if (!m) return null;
  const g = sweepAwardGroups(task)[Number(m[1])];
  const it = g?.items[Number(m[2])];
  if (!g || !it) return null;
  return { item_name: it.item_name, ...(g.npcs[0] ? { npc: g.npcs[0] } : {}) };
}

/** Short human summary of one either-or path, e.g. "all 3 items",
 * "5,000 KC at Kree'arra", or its authored label. */
export function pathSummary(p: TaskConfigPath, t: Translator = EN): string {
  if (p.label) return p.label;
  if (p.metric) {
    const amount = (p.need ?? 1).toLocaleString();
    const unit = p.metric === "kc" ? "KC" : "GP";
    if (p.npcs && p.npcs.length) return t("{amount} {unit} at {npcs}", { amount, unit, npcs: p.npcs.join(" / ") });
    return `${amount} ${unit}`;
  }
  const parts = p.groups.map((g) => groupSummary(g, t));
  return t("{parts} items", { parts: parts.join(" + ") });
}

/** Display label for a task type that reached us as a loose string — ledger
 * rows and per-member rollups carry the type as text, not the task union.
 * Unknown values pass through so a new backend type still reads sensibly. */
export function taskTypeLabel(type: string | null | undefined, t: Translator = EN): string {
  if (!type) return "";
  const label = TASK_TYPE_LABELS[type as EventTask["type"]];
  return label ? t(label) : type;
}

/** Task types whose progress is a rising metric (xp / kills / GP / a level)
 * rather than discrete acquisitions. Mirrors `METRIC_TASK_TYPES` in the
 * backend's `web_api/event_players.py`: repeated updates on one of these count
 * as a SINGLE contribution, which is what the roster's counter reports. */
export const METRIC_TASK_TYPES = new Set<string>([
  "xp_target",
  "kc_target",
  "skill_target",
  "loot_value",
  "ehp_target",
  "ehb_target",
]);

/**
 * What a single credited action WAS, in a few words — the roster's "last
 * contribution" line and the per-task breakdown both read from this.
 *
 * The item name wins when there is one ("Twisted bow", "Bones ×24"); otherwise
 * the quantity is read the way its task type means it ("14 kills", "1.20M xp").
 */
export function contributionSummary(c: EventMemberLastContribution, t: Translator = EN): string {
  const qty = c.quantity ?? 1;
  if (c.matched_target) {
    return qty > 1 ? `${c.matched_target} ×${qty.toLocaleString()}` : c.matched_target;
  }
  switch (c.task_type) {
    case "kc_target":
      return t.plural(qty, "{count} kill", "{count} kills", { count: qty.toLocaleString() });
    case "xp_target":
      return `${formatGp(qty)} xp`;
    case "loot_value":
      return `${formatGp(qty)} gp`;
    case "pb_target":
      return t("personal best");
    case "skill_target":
      return t("level reached");
    default:
      break;
  }
  if (c.source_type === "manual") return t("admin award");
  if (c.source_type === "bonus") return t("bonus");
  if (c.source_type === "lightning") return t("lightning round");
  return qty > 1 ? `×${qty.toLocaleString()}` : t("credited");
}

/**
 * EHE (Efficient Hours towards Event) as a short label — "12.4h", "45m", "—".
 *
 * Sub-hour effort reads better in minutes: "0.4h" at a boss is a real session
 * and rounding it to "0h" would say the opposite. Zero renders as an em dash
 * because 0 EHE genuinely means "nothing we can price", not "did nothing" —
 * a boss with no published rate still shows its kills separately.
 *
 * `estimated` prefixes a tilde ("~12h"): some or all of the figure was priced
 * with DropTracker-derived rates rather than WOM's published ones (bosses WOM
 * doesn't price — exactly the new content bingos concentrate on). The server
 * flags it via `ehb_estimated_hours` / per-boss `estimated`; the tilde is the
 * promised label that keeps an estimate from posing as the standard number.
 */
export function formatEheHours(
  hours: number | null | undefined,
  estimated = false,
  t: Translator = EN,
): string {
  const h = Number(hours ?? 0);
  if (!Number.isFinite(h) || h <= 0) return "—";
  const label =
    h < 1
      ? t("{n}m", { n: Math.max(Math.round(h * 60), 1) })
      : t("{n}h", { n: h < 10 ? h.toFixed(1) : Math.round(h).toLocaleString() });
  return estimated ? `~${label}` : label;
}

/**
 * "520 kills at 2 bosses" — the plain-English gloss under an EHE figure, so a
 * reader who doesn't know what EHE is still learns what the player did.
 */
export function effortSummary(effort: EventEffort | null | undefined, t: Translator = EN): string {
  const xp = effortXp(effort);
  if (!xp) return killSummary(effort, t);
  const gained = t("{xp} XP", { xp: xp.toLocaleString() });
  return (effort?.kills ?? 0) > 0 ? `${killSummary(effort, t)} · ${gained}` : gained;
}

/** XP gained toward the event's skill tasks, all skills together. */
export function effortXp(effort: Pick<EventEffort, "skills"> | null | undefined): number {
  return (effort?.skills ?? []).reduce((sum, s) => sum + s.xp, 0);
}

/** Whether a player has any tracked effort: kills, or XP for a skill task. */
export function hasEffort(effort: EventEffort | null | undefined): boolean {
  return (effort?.kills ?? 0) > 0 || effortXp(effort) > 0;
}

/** Why a skill counts for fewer hours than its XP is worth, or undefined. */
export function effortSkillNote(skill: EventEffortSkill, t: Translator = EN): string | undefined {
  if (skill.full_hours - skill.hours < 0.05) return undefined;
  return t("This XP is worth {hours} on its own. Time already counted for kills or other skills is left out.", {
    hours: formatEheHours(skill.full_hours, false, t),
  });
}

function killSummary(effort: EventEffort | null | undefined, t: Translator): string {
  const kills = effort?.kills ?? 0;
  if (!kills) return t("No tracked kills yet");
  const bosses = effort?.boss_count ?? effort?.bosses.length ?? 0;
  if (bosses <= 1) return t.plural(kills, "{count} kill", "{count} kills", { count: kills.toLocaleString() });
  return t.plural(kills, "{count} kill at {bosses} bosses", "{count} kills at {bosses} bosses", {
    count: kills.toLocaleString(),
    bosses,
  });
}

/** Whether an effort row is a clue tier, where "kills" are caskets opened and
 * only the ones paired with a scroll rolled in-window were priced. `paired` is
 * null for every other NPC, which is what distinguishes them. */
export function isClueEffort(
  boss: Pick<EventEffortBoss, "paired"> | null | undefined,
): boolean {
  return boss?.paired != null;
}

/**
 * The count beside a boss on an effort list — "412 kills", or "25 caskets" for
 * a clue tier, where calling a casket a kill is what makes the hours beside it
 * look wrong.
 */
export function effortKillLabel(boss: EventEffortBoss, t: Translator = EN): string {
  const n = boss.kills ?? 0;
  const count = n.toLocaleString();
  return isClueEffort(boss)
    ? t.plural(n, "{count} casket", "{count} caskets", { count })
    : t.plural(n, "{count} kill", "{count} kills", { count });
}

/**
 * Why a clue tier's hours are lower than its openings suggest — the tooltip
 * that answers "I opened 60 elites, where are my hours?". Returns undefined
 * for anything that is not a clue tier.
 */
export function effortPairNote(boss: EventEffortBoss, t: Translator = EN): string | undefined {
  if (!isClueEffort(boss)) return undefined;
  const paired = boss.paired ?? 0;
  const rolled = boss.rolled ?? 0;
  const opened = boss.kills ?? 0;
  if (paired <= 0) {
    return t.plural(
      rolled,
      "No hours: {count} clue of this tier were rolled during the event, so none of these {opened} openings could be paired. Clues banked before the event don't count.",
      "No hours: {count} clues of this tier were rolled during the event, so none of these {opened} openings could be paired. Clues banked before the event don't count.",
      { count: rolled.toLocaleString(), opened: opened.toLocaleString() },
    );
  }
  return t(
    "{paired} of {opened} openings paired with a clue rolled during the event ({rolled} rolled). Only paired clues earn hours.",
    { paired: paired.toLocaleString(), opened: opened.toLocaleString(), rolled: rolled.toLocaleString() },
  );
}

/**
 * How much one player has put into a task, with its unit — "14 kills",
 * "4.25M xp", "×24". Returns "" for tasks whose quantity carries no meaning
 * (a personal best or a level is reached, not accumulated).
 */
export function taskQuantityLabel(
  type: string | null | undefined,
  quantity: number,
  t: Translator = EN,
): string {
  switch (type) {
    case "kc_target":
      return t.plural(quantity, "{count} kill", "{count} kills", { count: quantity.toLocaleString() });
    case "xp_target":
      return `${formatGp(quantity)} xp`;
    case "loot_value":
      return `${formatGp(quantity)} gp`;
    case "pb_target":
    case "skill_target":
    case "ehp_target":
    case "ehb_target":
      return "";
    default:
      return `×${quantity.toLocaleString()}`;
  }
}

/** Human-readable goal for a task, e.g. "Vorkath · 50 KC" or "Zulrah · sub 1:10".
 * Takes the goal fields only, so task-library presets qualify too. */
export function taskGoal(
  task: Pick<EventTask, "type" | "target" | "target_value" | "config">,
  t: Translator = EN,
): string {
  const target = task.target ?? "";
  const tv = task.target_value;
  switch (task.type) {
    case "kc_target": {
      // Multi-NPC tasks (config.npcs, "either counts") show every NPC.
      const npcs = taskConfig(task).npcs;
      const who =
        Array.isArray(npcs) && npcs.length > 1 ? (npcs as string[]).join(" / ") : target;
      return tv != null ? t("{who} · {n} KC", { who, n: tv.toLocaleString() }) : who;
    }
    case "pb_target": {
      const base = tv != null ? t("{target} · sub {time}", { target, time: formatSeconds(tv) }) : target;
      const { mode, need } = pbRequirement(task);
      if (mode === "whole_team") return t("{base} · whole team", { base });
      if (mode === "unique_players")
        return t.plural(need, "{base} · {count} unique player", "{base} · {count} unique players", { base });
      if (need > 1) return `${base} ×${need}`;
      return base;
    }
    case "xp_target":
      return tv != null ? t("{target} · {n} XP", { target, n: tv.toLocaleString() }) : target;
    case "skill_target":
      return tv != null ? t("{target} · level {level}", { target, level: tv }) : target;
    case "loot_value": {
      const sources = taskConfig(task).source_npcs;
      if (tv == null) return "";
      const gp = tv.toLocaleString();
      return Array.isArray(sources) && sources.length
        ? t("{gp} GP from {npcs}", { gp, npcs: (sources as string[]).join(", ") })
        : t("{gp} GP", { gp });
    }
    case "item_collection": {
      // Per-item source restriction (multi-item tasks) shows as a count suffix.
      const lockedCount = Object.keys(taskItemNpcs(task)).length;
      const lockSuffix = lockedCount ? ` · ${t("{count} source-locked", { count: lockedCount })}` : "";
      const paths = taskConfigPaths(task);
      if (paths.length) {
        // e.g. "Full set OR Any 5 pieces" (dryness protection).
        return paths.map((p) => pathSummary(p, t)).join(` ${t("OR")} `) + lockSuffix;
      }
      const groups = taskConfigGroups(task);
      if (groups.length) {
        // e.g. "all 3 + any 1 of 4 items" (godsword: shards + any hilt).
        const parts = groups.map((g) => groupSummary(g, t));
        return t("{parts} items", { parts: parts.join(" + ") }) + lockSuffix;
      }
      const items = taskConfigItems(task);
      if (items.length) {
        const rawKind = taskConfig(task).kind;
        // any_of_distinct counts each item once ("any 4 DIFFERENT of 8");
        // naming it keeps it apart from any_of, where repeats count.
        const kind =
          rawKind === "any_of_distinct"
            ? t("any different")
            : rawKind === "any_of" || rawKind == null
              ? t("any of")
              : rawKind === "all_of"
                ? t("all of")
                : String(rawKind).replace("_", " ");
        const need =
          (rawKind === "any_of" || rawKind === "any_of_distinct") && tv != null && tv > 1
            ? ` · ${t("{n} needed", { n: tv.toLocaleString() })}`
            : "";
        return t("{kind} · {count} items", { kind, count: items.length }) + need + lockSuffix;
      }
      if (target) {
        // Single item — mirror the loot_value " from <NPC>" idiom.
        const sources = taskSourceNpcs(task);
        const qty = tv != null && tv > 1 ? ` · ${tv.toLocaleString()}×` : "";
        return sources.length
          ? t("{target}{qty} from {npcs}", { target, qty, npcs: sources.join(", ") })
          : `${target}${qty}`;
      }
      return "";
    }
    case "pet_collection": {
      const count = tv != null && tv > 1 ? ` · ${tv.toLocaleString()}×` : "";
      // Specific pet by name.
      if (target) return `${target}${count}`;
      // Explicit allow list (customized category preset) — name the pets when
      // short, else just the count of eligible ones.
      const pets = taskConfig(task).pets;
      if (Array.isArray(pets) && pets.length) {
        if (pets.length <= 3) return t("Any of {pets}", { pets: (pets as string[]).join(" / ") }) + count;
        return t("Any of {n} listed pets", { n: pets.length }) + count;
      }
      // Category gate, else "any pet".
      const cats = taskConfig(task).categories;
      if (Array.isArray(cats) && cats.length) {
        const names = (cats as string[]).map((c) => {
          const label = PET_CATEGORY_LABELS[c];
          return label ? t(label) : c;
        });
        return t("Any {categories}", { categories: names.join(" / ").toLowerCase() }) + count;
      }
      return t("Any pet") + count;
    }
    default: {
      const parts: string[] = [];
      if (target) parts.push(target);
      if (tv != null) parts.push(tv.toLocaleString());
      return parts.join(" · ");
    }
  }
}

/** Ledger statuses whose credit is still standing — the set the backend's
 * revoke endpoint accepts (`APPLIED_STATUSES` in web_api/routes/event_admin.py).
 * `pending` is decided in Review (confirm/reject), and `rejected`/`revoked`
 * never counted or already stopped counting. */
export const APPLIED_COMPLETION_STATUSES = ["auto", "confirmed", "manual"] as const;

/** Whether an audit-log row points at a completion whose points can still be
 * taken back. Both the ledger and audit sources report the completion's
 * *current* status, so a confirmation that was already revoked reads as
 * `revoked` here and offers no second revoke.
 *
 * Structurally typed rather than importing `AuditEntry` from `@/lib/api` —
 * that module is the whole BFF client, and this file is imported by leaf
 * components. */
export function isRevocableCompletion(entry: {
  completion_id: number | null;
  status: string | null;
}): boolean {
  return (
    entry.completion_id != null &&
    entry.status != null &&
    (APPLIED_COMPLETION_STATUSES as readonly string[]).includes(entry.status)
  );
}

/** Whether a ledger row still belongs in the Review list once its status
 * changes — the review queue applies confirm/reject/revoke optimistically, so
 * a row that no longer matches the active status filter leaves the list before
 * the server answers. `"all"` is the filter that keeps everything.
 *
 * Structurally typed (a bare status string) for the same reason as
 * `isRevocableCompletion` above. */
export function completionMatchesFilter(rowStatus: string, filter: string): boolean {
  return filter === "all" || rowStatus === filter;
}

/** Undo an optimistic patch/removal: put `row` back at index `at`, the
 * position it held before the action that failed. Any stale copy of the row is
 * dropped first (the optimistic update may have left a patched one in place),
 * and an index that no longer exists — the list was refetched underneath —
 * appends instead of throwing the row away. */
export function restoreOptimisticRow<T extends { id: number }>(rows: T[], row: T, at: number): T[] {
  const without = rows.filter((r) => r.id !== row.id);
  const idx = at < 0 || at > without.length ? without.length : at;
  return [...without.slice(0, idx), row, ...without.slice(idx)];
}

/** Pick which of the viewer's clan events (GET /events?mine=true) appear in
 * the "Your events" section on /events: live ones first (soonest end), then
 * upcoming drafts (soonest start). Null timestamps sort last in their bucket;
 * past events never show. */
export function pickYourEvents(events: EventSummary[]): EventSummary[] {
  return sortEventsChronologically(events.filter((e) => e.status !== "past"));
}

const PHASE_ORDER: Record<EventSummary["status"], number> = { active: 0, draft: 1, past: 2 };

/** Chronological order for an event list. The backend lists newest-created
 * first, which reads as random once a group has a few events, so each list
 * sorts by the date that matters for its phase: live events by soonest end,
 * upcoming (draft) events by soonest start, past events by most recent end.
 * A mixed list keeps live, then upcoming, then past. A missing timestamp sorts
 * last in its phase, and ties fall back to newest-created. Returns a copy. */
export function sortEventsChronologically<T extends EventSummary>(events: T[]): T[] {
  const key = (e: EventSummary): number => {
    if (e.status === "draft") return e.starts_at ?? Infinity;
    if (e.status === "past") return e.ends_at != null ? -e.ends_at : Infinity;
    return e.ends_at ?? Infinity;
  };
  return [...events].sort((a, b) => {
    const phase = (PHASE_ORDER[a.status] ?? 3) - (PHASE_ORDER[b.status] ?? 3);
    if (phase) return phase;
    const ka = key(a);
    const kb = key(b);
    if (ka !== kb) return ka === Infinity ? 1 : kb === Infinity ? -1 : ka - kb;
    return b.id - a.id;
  });
}

/** How a draft will go live. The events worker activates EVERY draft whose
 * `starts_at` has passed (services/event_lifecycle.sweep_due, no opt-in), and
 * keeps retrying one that is blocked until its setup is finished. So a start
 * date on a draft is a live timer, and lists must say so:
 *  - "manual": no start date, it only goes live when someone launches it
 *  - "scheduled": starts automatically at `starts_at`
 *  - "overdue": the start time passed but it isn't live yet (blocked), so it
 *    goes live the moment the blocker is fixed
 * Null for events that aren't drafts. */
export type DraftStartState = "manual" | "scheduled" | "overdue";

export function draftStartState(
  e: Pick<EventSummary, "status" | "starts_at">,
  nowSec: number,
): DraftStartState | null {
  if (e.status !== "draft") return null;
  if (e.starts_at == null) return "manual";
  return e.starts_at > nowSec ? "scheduled" : "overdue";
}

// --- Staff events overview (/admin/events) -----------------------------------

/** Where an event sits on the staff overview. Drafts split three ways because
 * each needs something different from staff: "upcoming" starts on its own,
 * "attention" is past its start date but blocked (it goes live the moment the
 * blocker is fixed), and "draft" has no start date and waits for a launch. */
export type AdminEventBucket = "live" | "upcoming" | "attention" | "draft" | "past";

export const ADMIN_EVENT_BUCKETS: readonly AdminEventBucket[] = [
  "live",
  "upcoming",
  "attention",
  "draft",
  "past",
];

export function adminEventBucket(
  e: Pick<EventSummary, "status" | "starts_at">,
  nowSec: number,
): AdminEventBucket {
  if (e.status === "active") return "live";
  if (e.status === "past") return "past";
  const state = draftStartState(e, nowSec);
  return state === "scheduled" ? "upcoming" : state === "overdue" ? "attention" : "draft";
}

export type AdminEventScope = "all" | "global" | "group";

export type AdminEventFilters = {
  bucket: AdminEventBucket | "all";
  scope: AdminEventScope;
  kind: EventSummary["kind"] | "all";
  query: string;
};

/** Filter + order the staff overview. Live by soonest end, upcoming by
 * soonest start, past by most recent end (sortEventsChronologically), and
 * drafts newest first, since a draft with no date has nothing else to sort on. */
export function filterAdminEvents<T extends EventSummary>(
  events: T[],
  f: AdminEventFilters,
  nowSec: number,
): T[] {
  const q = f.query.trim().toLowerCase();
  const kept = events.filter((e) => {
    if (f.bucket !== "all" && adminEventBucket(e, nowSec) !== f.bucket) return false;
    if (f.scope === "global" && e.group_id != null) return false;
    if (f.scope === "group" && e.group_id == null) return false;
    if (f.kind !== "all" && e.kind !== f.kind) return false;
    if (
      q &&
      !e.name.toLowerCase().includes(q) &&
      !(e.group_name ?? "").toLowerCase().includes(q) &&
      String(e.id) !== q
    ) {
      return false;
    }
    return true;
  });
  if (f.bucket === "draft") return [...kept].sort((a, b) => b.id - a.id);
  return sortEventsChronologically(kept);
}

/** Per-bucket counts for the overview's tabs. */
export function countAdminEvents(
  events: Pick<EventSummary, "status" | "starts_at">[],
  nowSec: number,
): Record<AdminEventBucket, number> {
  const out: Record<AdminEventBucket, number> = {
    live: 0,
    upcoming: 0,
    attention: 0,
    draft: 0,
    past: 0,
  };
  for (const e of events) out[adminEventBucket(e, nowSec)] += 1;
  return out;
}
