/** The Boss of the Week drop bonus: the form's draft and the bonus rule it
 * saves as. Pure, so the round trip (rule -> form -> rule) is testable.
 *
 * Two stored shapes sit behind the six choices. "Every drop" and "Different
 * items only" (and a full set that also pays per item) price each item on its
 * own through the rule's `drops` block. The rest pay the rule's flat points
 * each time the listed criteria are met. */

import type { EventCompetitionInput } from "@droptracker/api-types";
import type { PickerEntry } from "@/components/item-npc-picker";
import {
  emptyPathDraft,
  groupsFromConfig,
  groupsNeed,
  itemNpcsFromEntries,
  pathsFromConfig,
  petItemsFromEntries,
  serializeGroups,
  validateGroupDrafts,
  type GroupDraft,
  type PathDraft,
} from "@/lib/event-item-groups";
import {
  isGoldRingName,
  isVestigeName,
  perDropItemsFromEntries,
  taskConfigItems,
  taskConfigPerDropNames,
  taskConfigPetNames,
  withPerDrop,
} from "@/lib/events";
import { msg, type Translator } from "@/lib/i18n";

export type BonusRuleInput = NonNullable<EventCompetitionInput["bonus_rules"]>[number];

/** In the order the form lists them. `points_goal` is the older "race to a
 * points total" shape: offered only on a bonus that already uses it. */
export const DROP_MODES = ["every", "different", "set", "number", "groups", "any_path"] as const;
export type DropMode = (typeof DROP_MODES)[number] | "points_goal";

export const DROP_MODE_LABELS: Record<DropMode, string> = {
  every: msg("Every drop"),
  different: msg("Different items only"),
  set: msg("Full set"),
  number: msg("A number of items from the list"),
  groups: msg("Combined requirements"),
  any_path: msg("Either-or"),
  points_goal: msg("Points goal"),
};

export const DROP_MODE_HELP: Record<DropMode, string> = {
  every: msg("Each item pays its points every time it drops, repeats included."),
  different: msg("Each item pays its points once per player. A second one adds nothing."),
  set: msg("Pays once a player has every item on the list. You can also pay for each item along the way."),
  number: msg("Pays each time a player gets this many drops from the list, for example any 3 uniques."),
  groups: msg("Several lists that all have to be met, for example both fangs plus any one mutagen."),
  any_path: msg("Two or more ways to earn the same bonus. Meeting any one of them pays."),
  points_goal: msg("Pays when a player's listed drops add up to a points total. Pick another option to replace it."),
};

/** Modes whose items carry their own points. */
export const pricesEachItem = (d: Pick<DropBonusDraft, "mode" | "itemPoints">) =>
  d.mode === "every" || d.mode === "different" || (d.mode === "set" && d.itemPoints);

export type DropBonusDraft = {
  name: string;
  mode: DropMode;
  items: PickerEntry[];
  /** set: also pay each item's points as it lands. */
  itemPoints: boolean;
  /** Flat award: the set bonus, or what each completed requirement pays. */
  points: number;
  /** number: how many drops one award takes; points_goal: the goal. */
  need: number;
  /** number: count each listed item once ("any 3 different"). */
  differentOnly: boolean;
  groups: GroupDraft[];
  paths: PathDraft[];
  /** null = no limit. Drops for the per-item modes, awards otherwise. */
  limit: number | null;
  /** Settings the form doesn't show but must not lose on a re-save. */
  vestigeRings: boolean;
  duplicatePets: boolean | undefined;
};

export const DEFAULT_ITEM_POINTS = 10;
export const MAX_DROP_LIMIT = 100;

export function emptyDropBonus(): DropBonusDraft {
  return {
    name: "",
    mode: "every",
    items: [],
    itemPoints: false,
    points: 25,
    need: 3,
    differentOnly: false,
    groups: [
      { mode: "all_of", need: 1, items: [] },
      { mode: "any_of", need: 1, items: [] },
    ],
    paths: [emptyPathDraft("items", "all_of"), emptyPathDraft("items", "any_of")],
    limit: null,
    vestigeRings: true,
    duplicatePets: undefined,
  };
}

/** Bonuses that can only ever be earned once per player: a completed set or
 * requirement has nothing left to complete. */
export function paysOnce(d: DropBonusDraft): boolean {
  if (d.mode === "set") return !d.itemPoints;
  return d.mode === "groups" || d.mode === "any_path" || (d.mode === "number" && d.differentOnly);
}

function parseConfig(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A saved rule -> the form. Every shape the old builder could store opens in
 * the choice that scores the same way. */
export function draftFromRule(rule: BonusRuleInput): DropBonusDraft {
  const task = { config: rule.task?.config ?? null };
  const config = parseConfig(rule.task?.config);
  const pets = taskConfigPetNames(task);
  const perDrop = taskConfigPerDropNames(task);
  const goal = Math.max(rule.task?.target_value ?? 1, 1);
  // The race's bosses are written into every item's sources on save, so the
  // stored restriction says nothing the form needs to show.
  const items: PickerEntry[] = withPerDrop(
    taskConfigItems(task).map((it) => ({
      name: it.item_name,
      points: Math.max(Math.round(it.points ?? 1), 1),
      ...(pets.has(it.item_name.toLowerCase()) ? { isPet: true as const } : {}),
    })),
    perDrop,
  );
  const base: DropBonusDraft = {
    ...emptyDropBonus(),
    name: rule.label ?? "",
    items,
    points: rule.points,
    need: goal,
    limit: rule.unlimited ? null : (rule.max_awards ?? 1),
    vestigeRings: config.vestige_rings !== false,
    duplicatePets: typeof config.duplicate_pets === "boolean" ? config.duplicate_pets : undefined,
  };
  const markPerDrop = (g: GroupDraft): GroupDraft => ({ ...g, items: withPerDrop(g.items, perDrop) });
  if (rule.drops) {
    const setBonus = rule.drops.set_bonus ?? 0;
    if (rule.drops.mode === "every") return { ...base, mode: "every", points: 25 };
    return setBonus > 0
      ? { ...base, mode: "set", itemPoints: true, points: setBonus }
      : { ...base, mode: "different", points: 25 };
  }
  switch (config.kind) {
    case "groups":
      return { ...base, mode: "groups", items: [], groups: groupsFromConfig(config, pets).map(markPerDrop) };
    case "any_path":
      return {
        ...base,
        mode: "any_path",
        items: [],
        paths: pathsFromConfig(config, pets).map((p) => ({
          ...p,
          items: withPerDrop(p.items, perDrop),
          groups: p.groups.map(markPerDrop),
        })),
      };
    case "all_of":
      return { ...base, mode: "set" };
    case "any_of_distinct":
      return { ...base, mode: "number", differentOnly: true };
    case "point_collection":
      // Goal 1 at 1 point a time is the old spelling of "every drop pays its
      // own points".
      return goal === 1 && rule.points === 1 && rule.unlimited
        ? { ...base, mode: "every", points: 25 }
        : { ...base, mode: "points_goal" };
    case undefined: {
      // One item, no list. The old builder let each unit pay the flat points.
      const name = rule.task?.target;
      if (!name) return base;
      const item = withPerDrop([{ name, points: rule.points }], perDrop);
      return goal === 1
        ? { ...base, mode: "every", items: item, points: 25 }
        : { ...base, mode: "number", items: item };
    }
    default:
      return { ...base, mode: "number" };
  }
}

/** The items the current mode saves. */
export function draftItems(d: DropBonusDraft): PickerEntry[] {
  if (d.mode === "groups") return d.groups.flatMap((g) => g.items);
  if (d.mode === "any_path")
    return d.paths.flatMap((p) => (p.kind === "points" ? p.items : p.groups.flatMap((g) => g.items)));
  return d.items;
}

/** Whether the "Gold rings count as vestiges" switch means anything here. */
export function ringSwitchApplies(d: DropBonusDraft): boolean {
  const names = draftItems(d).map((i) => i.name);
  return names.some(isVestigeName) && !names.some(isGoldRingName);
}

/** The form -> the rule it saves as. */
export function ruleFromDraft(d: DropBonusDraft): BonusRuleInput {
  const picked = draftItems(d);
  const itemNpcs = itemNpcsFromEntries(picked);
  const petItems = petItemsFromEntries(picked);
  const perDrop = perDropItemsFromEntries(picked);
  const extras = {
    ...(Object.keys(itemNpcs).length ? { item_npcs: itemNpcs } : {}),
    ...(petItems.length ? { pet_items: petItems } : {}),
    ...(perDrop.length ? { per_drop_items: perDrop } : {}),
    ...(!d.vestigeRings && ringSwitchApplies(d) ? { vestige_rings: false } : {}),
    ...(d.duplicatePets !== undefined && petItems.length ? { duplicate_pets: d.duplicatePets } : {}),
  };
  const weighted = d.items.map((i) => ({ item_name: i.name, points: Math.max(i.points ?? 1, 1) }));
  const names = d.items.map((i) => i.name);
  const once = paysOnce(d);
  const rule = (
    points: number,
    target_value: number,
    config: Record<string, unknown> | null,
    more: Partial<BonusRuleInput> = {},
    target?: string,
  ): BonusRuleInput => ({
    type: "task",
    points,
    max_awards: once ? 1 : (d.limit ?? 1),
    ...(!once && d.limit == null ? { unlimited: true } : {}),
    ...(d.name.trim() ? { label: d.name.trim() } : {}),
    task: {
      type: "item_collection",
      ...(target ? { target } : {}),
      target_value,
      config: config ? JSON.stringify({ ...config, ...extras }) : null,
    },
    ...more,
  });
  switch (d.mode) {
    case "every":
      return rule(1, 1, { kind: "point_collection", items: weighted }, { drops: { mode: "every" } });
    case "different":
      return rule(1, 1, { kind: "point_collection", items: weighted }, { drops: { mode: "distinct" } });
    case "set":
      return d.itemPoints
        ? rule(
            1,
            1,
            { kind: "point_collection", items: weighted },
            { unlimited: true, max_awards: 1, drops: { mode: "distinct", set_bonus: d.points } },
          )
        : rule(d.points, names.length, { kind: "all_of", items: names });
    case "number":
      if (names.length === 1 && !petItems.length) {
        return rule(d.points, d.need, Object.keys(extras).length ? {} : null, {}, names[0]);
      }
      return rule(d.points, d.need, { kind: d.differentOnly ? "any_of_distinct" : "any_of", items: names });
    case "points_goal":
      return rule(d.points, d.need, { kind: "point_collection", items: weighted });
    case "groups":
      return rule(d.points, groupsNeed(d.groups), { kind: "groups", groups: serializeGroups(d.groups) });
    case "any_path":
      return rule(d.points, 100, {
        kind: "any_path",
        paths: d.paths.map((p) => ({
          ...(p.label.trim() ? { label: p.label.trim() } : {}),
          ...(p.kind === "points"
            ? {
                kind: "points",
                need: p.need,
                items: p.items.map((i) => ({ item_name: i.name, points: i.points ?? 1 })),
              }
            : { groups: serializeGroups(p.groups) }),
        })),
      });
  }
}

/** null = ready to save, otherwise why not. */
export function dropBonusProblem(d: DropBonusDraft, t: Translator): string | null {
  if (d.mode === "groups") return validateGroupDrafts(d.groups, t);
  if (d.mode === "any_path") {
    if (d.paths.length < 2) return t("Add at least two ways to earn it.");
    for (const [i, p] of d.paths.entries()) {
      const n = i + 1;
      if (p.kind === "points") {
        if (!p.items.length) return t("Path {n}: add at least one item to the points list.", { n });
        if (p.need < 1) return t("Path {n}: set a points goal.", { n });
        continue;
      }
      const bad = validateGroupDrafts(p.groups, t, t("Path {n}: ", { n }));
      if (bad) return bad;
    }
    return null;
  }
  if (!d.items.length) return t("Add at least one item.");
  if (d.mode === "set" && d.items.length < 2) return t("A set needs at least two items.");
  if (d.mode === "number" && d.differentOnly && d.need > d.items.length)
    return t("The list has {count} different items. Lower the goal or add items.", {
      count: d.items.length,
    });
  return null;
}

/** Score a run of drops the way the race will (per-item modes and sets). */
export function scoreDrops(d: DropBonusDraft, drops: string[]): number {
  const points = new Map(d.items.map((i) => [i.name, Math.max(i.points ?? 1, 1)]));
  const seen = new Set<string>();
  let total = 0;
  let counted = 0;
  for (const name of drops) {
    if (d.mode !== "every" && seen.has(name)) continue;
    if (d.mode !== "set" && d.limit != null && counted >= d.limit) break;
    seen.add(name);
    counted += 1;
    if (pricesEachItem(d)) total += points.get(name) ?? 0;
  }
  if (d.mode === "set" && seen.size >= points.size) total += d.points;
  return total;
}

/** The worked example under the form, or null while there's nothing to say. */
export function dropBonusExample(d: DropBonusDraft, t: Translator): string | null {
  const n = (v: number) => v.toLocaleString("en-US");
  const [a, b] = d.items;
  if ((d.mode === "every" || d.mode === "different") && a) {
    const drops = b ? [a.name, b.name, a.name] : [a.name, a.name];
    const total = n(scoreDrops(d, drops));
    return b
      ? t("Example: {a}, then {b}, then another {a} = {total} points.", { a: a.name, b: b.name, total })
      : t("Example: {a} twice = {total} points.", { a: a.name, total });
  }
  if (d.mode === "set" && a && b) {
    const all = n(scoreDrops(d, d.items.map((i) => i.name)));
    return d.itemPoints
      ? t("Example: only {a} = {first} points. All {count} items = {total} points.", {
          a: a.name,
          first: n(scoreDrops(d, [a.name])),
          count: d.items.length,
          total: all,
        })
      : t("Example: all {count} items = {total} points. Anything less = 0.", {
          count: d.items.length,
          total: all,
        });
  }
  if (d.mode === "number" && a) {
    const twice = !paysOnce(d) && (d.limit == null || d.limit >= 2);
    return twice
      ? t("Example: {need} drops from the list = {once} points, {double} drops = {twice} points.", {
          need: d.need,
          once: n(d.points),
          double: d.need * 2,
          twice: n(d.points * 2),
        })
      : t("Example: {need} drops from the list = {once} points.", { need: d.need, once: n(d.points) });
  }
  return null;
}
