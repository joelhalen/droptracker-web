/** Pure SOTW/BOTW helpers — kind labels, gained/points formatting, bonus-rule
 * wording. Mirrors the backend's services/competition.py display helpers so
 * the wizard preview, the web leaderboard and the Discord messages all say
 * the same thing. Keep logic here, not in components (unit-tested). */
import type {
  CompetitionBonusRule,
  CompetitionEventKind,
  CompetitionFormat,
  CompetitionParty,
  CompetitionPartyMates,
  CompetitionPartyRequire,
  CompetitionRankingMode,
  CompetitionTeamScoring,
  EventCompetition,
  EventCompetitionInput,
  EventKind,
} from "@droptracker/api-types";
import { COMPETITION_EVENT_KINDS } from "@droptracker/api-types";
import { OSRS_SKILLS } from "@/lib/events";
import { msg, type Translator } from "@/lib/i18n";
import { makeTranslator } from "@/lib/i18n/core";
// i18n-area: events

/** English fallback for the helpers below that take an optional translator. */
const EN = makeTranslator("en", null);

export function isCompetitionKind(kind: EventKind | string | null | undefined): kind is CompetitionEventKind {
  return (COMPETITION_EVENT_KINDS as readonly string[]).includes(kind ?? "");
}

/** Whether a competition races the event's teams (vs. individuals). Takes a
 * detail block, an input block, or a board's `competition`. */
export function isTeamRace(
  block: { format?: CompetitionFormat | null } | null | undefined,
): boolean {
  return block?.format === "teams";
}

/** Whether players sign themselves up for this race (so it has a sign-up
 * post), rather than being entered or placed on a team by an admin. */
export function raceTakesSignups(event: {
  formation_mode?: string | null;
  competition?: { format?: CompetitionFormat | null; participation?: string | null } | null;
}): boolean {
  return isTeamRace(event.competition)
    ? event.formation_mode !== "admin_assign"
    : event.competition?.participation === "signup";
}

/** For the banner field: undefined on other events, else whether the boss or
 * skill is known yet. */
export function raceBanner(event: {
  kind: EventKind | string;
  competition?: { metric?: { npcs?: string[] | null; skill?: string | null } | null } | null;
}): { ready: boolean } | undefined {
  if (!isCompetitionKind(event.kind)) return undefined;
  const metric = event.competition?.metric;
  return { ready: Boolean(metric?.skill || metric?.npcs?.length) };
}

/** Players compete for themselves: a free-for-all, or a race without teams. */
export function playersCompete(event: {
  kind: EventKind | string;
  formation_mode?: string | null;
  competition?: { format?: CompetitionFormat | null } | null;
}): boolean {
  return (
    event.formation_mode === "solo" || (isCompetitionKind(event.kind) && !isTeamRace(event.competition))
  );
}

/** An individual race that enters every clan member by itself. */
export function raceIsWholeClan(event: {
  kind: EventKind | string;
  competition?: { format?: CompetitionFormat | null; participation?: string | null } | null;
}): boolean {
  return (
    isCompetitionKind(event.kind) &&
    !isTeamRace(event.competition) &&
    event.competition?.participation === "whole_clan"
  );
}

export const COMPETITION_FORMAT_LABELS: Record<CompetitionFormat, string> = {
  individual: msg("Every player for themselves"),
  teams: msg("Teams"),
};

export const COMPETITION_FORMAT_HELP: Record<CompetitionFormat, string> = {
  individual: msg("One leaderboard of players — the classic Skill/Boss of the Week."),
  teams:
    msg("Players race in teams. Each team scores what its members gain, and the player leaderboard stays alongside it."),
};

export const TEAM_SCORING_LABELS: Record<CompetitionTeamScoring, string> = {
  total: msg("Total of every member"),
  average: msg("Average per member"),
};

export const TEAM_SCORING_HELP: Record<CompetitionTeamScoring, string> = {
  total: msg("A team scores everything its members gain. Best when teams are the same size."),
  average:
    msg("A team scores its total divided by its members — anyone who has been on the team counts, so a quiet member lowers the average. Fairer when team sizes differ."),
};

export const COMPETITION_KIND_LABELS: Record<CompetitionEventKind, string> = {
  sotw: msg("Skill of the Week"),
  botw: msg("Boss of the Week"),
};

/** Duration-agnostic subcopy — the name is tradition, the length is yours. */
export const COMPETITION_KIND_HELP: Record<CompetitionEventKind, string> = {
  sotw:
    msg("Race the clan in one skill — most XP gained wins. Runs for any length you choose; “of the Week” is just the tradition."),
  botw:
    msg("Race kills at one boss — most KC gained wins, with optional bonus points for pets and fast kill times. Any length you choose."),
};

/** The skill picker's entries: `key` is what the backend validates
 * (lowercase; wom_skill_metric normalizes), `display` what renders.
 * "Overall" is deliberately absent — v1 races one real skill. */
export const COMPETITION_SKILLS = OSRS_SKILLS.map((display) => ({
  key: display.toLowerCase(),
  display,
}));

/** `2_481_034` → "2.48M XP" / `312` → "312 KC" (backend format_gained). */
export function formatGained(
  value: number,
  metricKind: "skill" | "boss" | null | undefined,
  t: Translator = EN,
): string {
  const v = Math.max(Math.floor(value || 0), 0);
  let num: string;
  if (v >= 1_000_000_000) num = `${trimZeros((v / 1_000_000_000).toFixed(2))}B`;
  else if (v >= 1_000_000) num = `${trimZeros((v / 1_000_000).toFixed(2))}M`;
  else if (v >= 100_000) num = `${trimZeros((v / 1_000).toFixed(1))}K`;
  else num = v.toLocaleString("en-US");
  return metricKind === "skill" ? t("{n} XP", { n: num }) : t("{n} KC", { n: num });
}

function trimZeros(s: string): string {
  return s.replace(/\.?0+$/, "");
}

/** The ranked number, worded for the event's ranking mode. */
export function scoreText(
  value: number,
  rankingMode: CompetitionRankingMode,
  metricKind: "skill" | "boss" | null | undefined,
  t: Translator = EN,
): string {
  if (rankingMode === "points")
    return t("{n} pts", { n: Math.max(Math.floor(value || 0), 0).toLocaleString("en-US") });
  return formatGained(value, metricKind, t);
}

/** An averaged amount: the gained-style abbreviation for big numbers, one
 * decimal for small ones (backend `_format_fraction`). */
function formatFraction(value: number): string {
  const v = Math.max(Number(value) || 0, 0);
  if (v >= 100_000) return formatGained(Math.round(v), "boss").replace(/ KC$/, "");
  if (v >= 100 || Number.isInteger(v)) return Math.round(v).toLocaleString("en-US");
  return trimZeros(v.toFixed(1));
}

/** A team's ranked number, worded — "2.48M XP" / "270 pts" for a summed
 * team, "41.3K XP per member" when the race averages. Mirrors the backend's
 * `team_score_text`; the standings API sends it pre-worded, this covers the
 * live frames and mocks. */
export function teamScoreText(
  value: number,
  competition: Pick<EventCompetition, "ranking" | "metric" | "team_scoring"> & {
    format?: CompetitionFormat | null;
  },
  t: Translator = EN,
): string {
  const metricKind = competition.metric?.kind ?? null;
  if (!(isTeamRace(competition) && competition.team_scoring === "average")) {
    return scoreText(Math.round(Number(value) || 0), competition.ranking.mode, metricKind, t);
  }
  const n = formatFraction(value);
  if (competition.ranking.mode === "points") return t("{n} pts per member", { n });
  return metricKind === "skill" ? t("{n} XP per member", { n }) : t("{n} KC per member", { n });
}

/** `91_800` → "1:31.8" — OSRS kill-time style (tick precision keeps at most
 * one decimal; whole seconds drop it). Mirrors the backend format_time_ms. */
/** Bosses recorded under a name players don't use for them. Mirrors
 * services/competition.py boss_name and routes/npc_source_aliases.py. */
const BOSS_NAMES: Record<string, string> = { "lunar chest": "Moons of Peril" };

export function bossDisplayName(name: string): string {
  const known = BOSS_NAMES[name.trim().toLowerCase()];
  if (known) return known;
  // A saved race holds its bosses in lower case.
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s(-])([a-z]+)/g, (all, gap: string, word: string) =>
    gap && (word === "of" || word === "the") ? all : gap + word[0]!.toUpperCase() + word.slice(1),
  );
}

/** The name a picked boss is stored under. */
export function bossRecordName(name: string): string {
  const key = name.trim().toLowerCase();
  return key === "moons of peril" ? "Lunar Chest" : name;
}

export function formatTimeMs(ms: number): string {
  const v = Math.max(Math.floor(ms || 0), 0);
  const totalSeconds = Math.floor(v / 1000);
  const remMs = v % 1000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const base = `${minutes}:${String(seconds).padStart(2, "0")}`;
  return remMs ? `${base}.${Math.floor(remMs / 100)}` : base;
}

/** "1:31.8" / "1:31" / "91.8" (seconds) → ms, snapped to nothing (the
 * backend validates the range; ticks are the plugin's concern). Null on
 * garbage. */
export function parseTimeToMs(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const m = /^(?:(\d+):)?(\d{1,2}(?:\.\d)?)$/.exec(v);
  if (!m || m[2] === undefined) return null;
  const minutes = m[1] ? parseInt(m[1], 10) : 0;
  const seconds = parseFloat(m[2]);
  if (!Number.isFinite(seconds) || seconds >= 60) {
    // No minute part means the whole value is seconds ("91.8").
    if (m[1]) return null;
    const asSeconds = parseFloat(v);
    return Number.isFinite(asSeconds) ? Math.round(asSeconds * 1000) : null;
  }
  return Math.round((minutes * 60 + seconds) * 1000);
}

/** The tab-icon for a rule type. A lookup, not a ternary: an unrecognised
 * type from a newer backend must get a neutral glyph, not "fast kill". */
export const BONUS_RULE_ICONS: Record<string, string> = {
  pet: "🐾",
  time_under: "⏱️",
  task: "🎯",
  milestone: "📈",
  party: "👥",
  learner: "🎓",
};

export function bonusRuleIcon(type: string): string {
  return BONUS_RULE_ICONS[type] ?? "✨";
}

type BonusRuleSentenceInput = {
  id?: number;
  custom_label?: string | null;
  type: CompetitionBonusRule["type"];
  points: number;
  max_awards?: number | null;
  unlimited?: boolean | null;
  pets?: string[] | null;
  duplicate_pets?: boolean | null;
  npc?: string | null;
  threshold_ms?: number | null;
  step?: number | null;
  label?: string | null;
  scope_line?: string | null;
  task_kind?: CompetitionBonusRule["task_kind"];
  progress_kind?: CompetitionBonusRule["progress_kind"];
  need?: number | null;
  items_preview?: string[] | null;
  item_count?: number | null;
  scaling?: CompetitionBonusRule["scaling"] | null;
  bonus_pct?: number | null;
  max_kc?: number | null;
  drops?: { mode: string; set_bonus?: number } | null;
  points_range?: number[] | null;
  item_points?: { name: string; points: number }[] | null;
  /** The wizard's own copy of the criteria: the read-only projection above is
   * derived from it while a rule is still unsaved. */
  task?: { type?: string; target?: string | null; target_value?: number | null; config?: string | null } | null;
};

/** "clanmate" / "teammate": who a `party` rule counts, from the race's
 * group-content setting. */
export function mateWord(mates: CompetitionPartyMates | null | undefined, t: Translator = EN): string {
  return mates === "team" ? t("teammate") : t("clanmate");
}

/** `400` (percent extra) → "5×", `50` → "1.5×": what a kill ends up worth. */
export function killMultiplier(bonusPct: number | null | undefined): string {
  const total = (100 + Math.max(bonusPct ?? 0, 0)) / 100;
  return `${trimZeros(total.toFixed(2))}×`;
}

/** What a `task` rule asks for, without its points or cap — "all 3 listed
 * drops", "500 pts of listed loot". Mirrors the backend's task_rule_label so
 * Discord and the web say the same thing. */
function taskRuleGoal(input: BonusRuleSentenceInput, t: Translator): string {
  const rule = withTaskProjection(input);
  const need = Math.max(rule.need ?? 1, 1);
  const n = need.toLocaleString("en-US");
  switch (rule.task_kind) {
    case "loot_value":
      return t("{gp} GP of loot", { gp: formatGained(need, "boss").replace(" KC", "") });
    case "pb_target":
      return need <= 1 ? t("a fast kill") : t("{n} fast kills", { n });
    case "ca_target":
      return need <= 1
        ? t("a combat achievement")
        : t("{n} combat achievements", { n });
    case "pet_collection":
      return petGoal(rule, t);
    case "skill_target":
      return t("the level goal");
    default:
      break;
  }
  switch (rule.progress_kind) {
    case "distinct":
      return t("all {n} listed drops", { n });
    case "groups":
      return t("the listed sets");
    case "any_path":
      return t("any one of the listed goals");
    case "points":
      return t("{n} pts of listed loot", { n });
    default:
      return need <= 1 ? t("a listed drop") : t("{n} listed drops", { n });
  }
}

/** Fill the server's display projection in from the criteria themselves, for a
 * rule the wizard hasn't saved yet. A saved rule already carries it. */
function withTaskProjection(rule: BonusRuleSentenceInput): BonusRuleSentenceInput {
  if (rule.task_kind || !rule.task?.type) return rule;
  let config: { kind?: string } = {};
  try {
    config = (JSON.parse(rule.task.config ?? "{}") as { kind?: string }) ?? {};
  } catch {
    // An unreadable config still gets the plain wording.
  }
  const kinds: Record<string, string> = {
    all_of: "distinct",
    any_of_distinct: "distinct",
    groups: "groups",
    any_path: "any_path",
    point_collection: "points",
  };
  return {
    ...rule,
    task_kind: rule.task.type as CompetitionBonusRule["task_kind"],
    progress_kind: (kinds[config.kind ?? ""] ?? "count") as CompetitionBonusRule["progress_kind"],
    // A kill-time goal's number is the time, not a count.
    need: rule.task.type === "pb_target" ? 1 : (rule.task.target_value ?? 1),
  };
}

/** The items a per-item drop rule pays for, from either shape. */
export function pricedItems(rule: BonusRuleSentenceInput): { name: string; points: number }[] {
  if (rule.item_points?.length) return rule.item_points;
  try {
    const cfg = JSON.parse(rule.task?.config ?? "{}") as {
      items?: { item_name?: string; points?: number }[];
    };
    return (cfg.items ?? []).flatMap((i) =>
      i?.item_name ? [{ name: i.item_name, points: Math.max(Math.round(i.points ?? 1), 1) }] : [],
    );
  } catch {
    return [];
  }
}

/** "+20 pts for every Jar of swamp, no limit per player". */
function dropRuleSentence(rule: BonusRuleSentenceInput, t: Translator): string {
  const items = pricedItems(rule);
  const prices = rule.points_range?.length ? rule.points_range : items.map((i) => i.points);
  const lo = Math.min(...(prices.length ? prices : [1]));
  const hi = Math.max(...(prices.length ? prices : [1]));
  const f = (v: number) => v.toLocaleString("en-US");
  const pts = lo === hi ? t("+{n} pts", { n: f(lo) }) : t("+{lo} to {hi} pts", { lo: f(lo), hi: f(hi) });
  const only = items.length === 1 && (rule.item_count ?? 1) <= 1 ? items[0]!.name : null;
  // A saved rule sends the organiser's wording apart from the derived `label`;
  // a rule still in the wizard only ever has their own.
  const name = (rule.id != null ? rule.custom_label : rule.label)?.trim();
  const every = rule.drops?.mode !== "distinct";
  const head = every
    ? only
      ? t("{pts} for every {item}", { pts, item: only })
      : t("{pts} for every listed drop", { pts })
    : only
      ? t("{pts} for a player's first {item}", { pts, item: only })
      : t("{pts} for each different listed drop", { pts });
  const set = rule.drops?.set_bonus
    ? t(", plus {n} for the full set", { n: f(rule.drops.set_bonus) })
    : "";
  const cap = rule.unlimited
    ? every
      ? t(", no limit per player")
      : ""
    : t(", up to {n} drops per player", { n: rule.max_awards ?? 1 });
  const where = rule.scope_line ? ` (${rule.scope_line})` : "";
  return `${name ? `${name}: ` : ""}${head}${where}${set}${cap}`;
}

/** "a Vorki" / "a pet", or "a new ..." when the rule switched duplicates of an
 * owned pet off (`duplicate_pets: false`). */
function petGoal(rule: BonusRuleSentenceInput, t: Translator): string {
  const pets = rule.pets ?? [];
  if (pets.length === 1) {
    return rule.duplicate_pets !== false ? t("a {pet}", { pet: pets[0] }) : t("a new {pet}", { pet: pets[0] });
  }
  return rule.duplicate_pets !== false ? t("a pet") : t("a new pet");
}

/** One rule as a sentence — the wizard's live preview, the "How points work"
 * card and the Discord award line all render exactly this shape. `mates`
 * names who a `party` rule counts (the race's group-content setting). */
export function bonusRuleSentence(
  rule: BonusRuleSentenceInput,
  opts: { mates?: CompetitionPartyMates | null } = {},
  t: Translator = EN,
): string {
  if (rule.drops) return dropRuleSentence(rule, t);
  const pts = t("+{n} pts", { n: rule.points.toLocaleString("en-US") });
  const cap = rule.unlimited
    ? t(", no limit per player")
    : rule.max_awards && rule.max_awards > 1
      ? t(", up to {n}× per player", { n: rule.max_awards })
      : "";
  const where = rule.scope_line ? ` (${rule.scope_line})` : "";
  if (rule.type === "pet") {
    return t("{pts} for {goal}", { pts, goal: petGoal(rule, t) }) + cap;
  }
  if (rule.type === "milestone") {
    const step = Math.max(rule.step ?? 1, 1).toLocaleString("en-US");
    return t("{pts} for every {step} gained", { pts, step }) + cap;
  }
  if (rule.type === "task") {
    // An admin-written label replaces the derived goal, never the points.
    const goal = rule.label?.trim() ? rule.label.trim() : taskRuleGoal(rule, t);
    return t("{pts} for {goal}", { pts, goal: `${goal}${where}` }) + cap;
  }
  if (rule.type === "time_under") {
    const time = formatTimeMs(rule.threshold_ms ?? 0);
    return (
      (rule.npc
        ? t("{pts} for a {npc} kill under {time}", { pts, npc: bossDisplayName(rule.npc), time })
        : t("{pts} for a kill under {time}", { pts, time })) + cap
    );
  }
  if (rule.type === "party") {
    const who = mateWord(opts.mates, t);
    if (rule.scaling === "multiply") {
      return (
        t("+{pct}% of a kill's points per {who} in it", {
          pct: (rule.bonus_pct ?? 0).toLocaleString("en-US"),
          who,
        }) + cap
      );
    }
    return t("{pts} per {who} in a kill", { pts, who }) + cap;
  }
  if (rule.type === "learner") {
    const kc = Math.max(rule.max_kc ?? 100, 1).toLocaleString("en-US");
    if (rule.scaling === "multiply") {
      return (
        t("A kill with a learner (under {kc} KC) is worth {multiplier}", {
          kc,
          multiplier: killMultiplier(rule.bonus_pct),
        }) + cap
      );
    }
    return t("{pts} for a kill with a learner (under {kc} KC)", { pts, kc }) + cap;
  }
  // A rule type this build doesn't know: say what it is worth, not what it is.
  return (rule.label?.trim() ? t("{pts} for {goal}", { pts, goal: rule.label.trim() }) : pts) + cap;
}

/** "**Boss** Zulrah — most kills gained wins" without the markdown (web copy);
 * a team race says the team wins (and "per member" when it averages). A
 * points-ranked race says points win — bonus rules can outscore raw kills, so
 * "most kills" would name the wrong winner (ticket #581). */
export function metricSummary(
  competition:
    | (Pick<EventCompetition, "metric"> &
        Partial<Pick<EventCompetition, "format" | "team_scoring" | "ranking">>)
    | null
    | undefined,
  t: Translator = EN,
): string | null {
  const metric = competition?.metric;
  if (!metric) return null;
  const teams = isTeamRace(competition);
  const average = teams && competition?.team_scoring === "average";
  if (competition?.ranking?.mode === "points") {
    const name = raceName(metric, t);
    if (!name) return null;
    if (!teams) return t("{name}: most points wins", { name });
    return average
      ? t("{name}: the team with the most points per member wins", { name })
      : t("{name}: the team with the most points wins", { name });
  }
  if (metric.kind === "skill" && metric.skill) {
    const name = titleCase(metric.skill);
    if (!teams) return t("{name}: most XP gained wins", { name });
    return average
      ? t("{name}: the team with the most XP gained per member wins", { name })
      : t("{name}: the team with the most XP gained wins", { name });
  }
  if (metric.kind === "boss") {
    const npcs = metric.npcs ?? [];
    if (!npcs.length) return null;
    const extra = npcs.length > 3 ? t(" (+{n} more)", { n: npcs.length - 3 }) : "";
    const name = `${npcs.slice(0, 3).map(titleCase).join(", ")}${extra}`;
    if (!teams) return t("{name}: most kills gained wins", { name });
    return average
      ? t("{name}: the team with the most kills gained per member wins", { name })
      : t("{name}: the team with the most kills gained wins", { name });
  }
  return null;
}

/** The raced skill or bosses as a title ("Mining", "Zulrah, Vorkath (+2 more)"). */
function raceName(metric: EventCompetition["metric"], t: Translator): string | null {
  if (metric.kind === "skill") return metric.skill ? titleCase(metric.skill) : null;
  if (metric.kind !== "boss") return null;
  const npcs = metric.npcs ?? [];
  if (!npcs.length) return null;
  const extra = npcs.length > 3 ? t(" (+{n} more)", { n: npcs.length - 3 }) : "";
  return `${npcs.slice(0, 3).map(titleCase).join(", ")}${extra}`;
}

function titleCase(s: string): string {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export const PARTY_REQUIRE_LABELS: Record<CompetitionPartyRequire, string> = {
  off: msg("Every kill counts"),
  any: msg("Kills need clanmates"),
  all: msg("Every player must be a clanmate"),
};

/** One line for the race card and the wizard: what a kill needs to count. */
export function partySummary(
  party: CompetitionParty | null | undefined,
  t: Translator = EN,
): string | null {
  if (!party || party.require === "off") return null;
  const n = Math.max(party.min_mates ?? 1, 1);
  const team = party.mates === "team";
  if (party.require === "all") {
    return team
      ? t("Only raids where every player is a teammate count.")
      : t("Only raids where every player is a clanmate count.");
  }
  if (team) {
    return n === 1
      ? t("Only kills with at least one teammate count.")
      : t("Only kills with at least {n} teammates count.", { n });
  }
  return n === 1
    ? t("Only kills with at least one clanmate count.")
    : t("Only kills with at least {n} clanmates count.", { n });
}

/** Points-mode conversion preview: "Every 10,000 XP = 1 pt". */
export function rateSentence(
  gainedPerPoint: number | undefined,
  metricKind: "skill" | "boss" | null | undefined,
  t: Translator = EN,
): string {
  const per = Math.max(gainedPerPoint ?? (metricKind === "boss" ? 1 : 10_000), 1);
  const n = per.toLocaleString("en-US");
  if (metricKind === "skill") return t("Every {n} XP = 1 pt", { n });
  return per === 1 ? t("Every {n} kill = 1 pt", { n }) : t("Every {n} kills = 1 pt", { n });
}

/** Keys the backend SERIALIZES for display but does not accept back — they
 * are derived from the rule, so echoing them is noise at best. Everything
 * else on a rule round-trips untouched. */
const BONUS_RULE_READONLY_KEYS: readonly string[] = [
  "id",
  // `label` is the SHOWN sentence, derived when the admin didn't name the
  // rule — echoing it back would freeze that derived text into the config.
  // `custom_label` carries their own wording and is restored below.
  "label",
  "scope_line",
  "task_kind",
  "progress_kind",
  "need",
  "npcs",
  "items_preview",
  "item_count",
  "tiers",
  "points_range",
  "item_points",
];

type BonusRuleInputShape = NonNullable<EventCompetitionInput["bonus_rules"]>[number];

/** One serialized bonus rule → the shape the wizard PATCHes back. */
export function bonusRuleToInput(rule: CompetitionBonusRule): BonusRuleInputShape {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rule)) {
    if (BONUS_RULE_READONLY_KEYS.includes(key)) continue;
    if (value === null || value === undefined) continue;
    if (Array.isArray(value) && value.length === 0) continue;
    out[key] = value;
  }
  // The admin's own wording survives under its input name; a rule they never
  // named keeps none, so the server re-derives the sentence each time.
  delete out.custom_label;
  if (rule.custom_label) out.label = rule.custom_label;
  return out as BonusRuleInputShape;
}

/** The detail payload's competition block → the PATCH input shape (what the
 * wizard/manager edit). Absent block = fresh defaults. */
export function competitionBlockToInput(
  block: EventCompetition | null | undefined,
): EventCompetitionInput {
  if (!block) return { participation: "whole_clan", ranking: { mode: "gained" } };
  return {
    ...(block.metric.kind === "skill" && block.metric.skill
      ? { metric: { key: block.metric.skill } }
      : {}),
    ...(block.metric.kind === "boss" && block.metric.npcs?.length
      ? { npcs: block.metric.npcs }
      : {}),
    ranking: {
      mode: block.ranking.mode,
      ...(block.ranking.gained_per_point != null
        ? { gained_per_point: block.ranking.gained_per_point }
        : {}),
    },
    // A field-by-field copy silently ERASES anything not listed, and this
    // runs on every manager load → edit → save cycle. Sanitized by dropping
    // the read-only projection keys instead of naming the ones to keep, so a
    // new rule field survives a round trip without an edit here.
    bonus_rules: block.bonus_rules.map(bonusRuleToInput),
    // Always sent: a save that left the format out would turn a team race
    // back into an individual one.
    format: block.format ?? "individual",
    team_scoring: block.team_scoring ?? "total",
    // Group content rides every save too: the PATCH rebuilds the whole
    // config, so leaving it out would switch clan-only tracking off.
    ...(block.party ? { party: block.party } : {}),
    // Who competes is an individual-race setting; a team race's teams follow
    // the event's formation mode.
    ...(isTeamRace(block) ? {} : { participation: block.participation ?? "whole_clan" }),
  };
}

/** Human copy for the link validator's machine problems. */
export const WOM_LINK_PROBLEM_COPY: Record<string, string> = {
  not_found: msg("No WiseOldMan competition found for that link."),
  team_competition:
    msg("That's a team competition — switch this race to Teams to mirror it, or pick an individual one."),
  classic_competition:
    msg("That's an individual competition — a team race mirrors a WiseOldMan team competition."),
  multi_metric:
    msg("That competition tracks several skills. A Skill of the Week races one skill, so pick a single-skill competition."),
  weighted_metrics:
    msg("That competition gives its bosses different weights. A DropTracker race counts every kill the same, so the standings wouldn't match."),
  unsupported_metric: msg("That competition's metric isn't a skill or boss KC race."),
  metric_kind_mismatch: msg("That competition tracks a different kind of metric — switch the event format or pick another competition."),
  finished: msg("That competition already ended — pick one that's upcoming or still running."),
  already_linked: msg("That competition is already linked to another DropTracker event."),
};

/** Raids give the plugin the whole party list; "every player must be a
 * clanmate" is only offered when every raced boss is one (the backend
 * enforces the same list). */
const FULL_ROSTER_SOURCES = ["theatre of blood", "tombs of amascut", "chambers of xeric"];

export function allRaids(npcs: readonly string[] | null | undefined): boolean {
  const list = npcs ?? [];
  return (
    list.length > 0 &&
    list.every((n) => FULL_ROSTER_SOURCES.some((src) => n.toLowerCase().includes(src)))
  );
}
