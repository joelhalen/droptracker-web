/** Pure draft <-> config helpers for multi-item goals: requirement groups
 * ("Combined requirements") and either-or paths. Shared by the task form and
 * the competition drop-bonus form, so both read and write the same shapes. */

import type { PickerEntry } from "@/components/item-npc-picker";
import { msg, type Translator } from "@/lib/i18n";

/** One sub-requirement of a "Combined requirements" task. */
export type GroupDraft = { mode: "all_of" | "any_of" | "any_of_distinct"; need: number; items: PickerEntry[] };

/** What one "Either-or" path requires: an item checklist, a points race over
 * a weighted item list, a kill count at chosen NPC(s), or a GP total of drops
 * (optionally NPC-scoped). */
export type PathKind = "items" | "points" | "kc" | "loot_value";

export const PATH_KIND_LABELS: Record<PathKind, string> = {
  items: msg("Items"),
  points: msg("Points from a list"),
  kc: msg("Kill count"),
  loot_value: msg("Loot value (GP)"),
};

/** One alternative of an "Either-or" task — its own requirement groups
 * (`items`), a weighted item list raced to a points goal (`points`: items +
 * need), or a metric goal (`kc` / `loot_value`: npcs + need). */
export type PathDraft = {
  label: string;
  kind: PathKind;
  groups: GroupDraft[];
  items: PickerEntry[];
  npcs: PickerEntry[];
  need: number;
};

export const emptyPathDraft = (kind: PathKind, groupMode: "all_of" | "any_of" = "any_of"): PathDraft => ({
  label: "",
  kind,
  groups: kind === "items" ? [{ mode: groupMode, need: 1, items: [] }] : [],
  items: [],
  npcs: [],
  need: 1,
});

/** Lower-cased `{item_name: [npc]}` restriction lookup from a stored config. */
export function itemNpcsLookup(config: Record<string, unknown>): Record<string, string[]> {
  const raw = config.item_npcs;
  const out: Record<string, string[]> = {};
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        const npcs = v.filter((n): n is string => typeof n === "string");
        if (npcs.length) out[k.toLowerCase()] = npcs;
      }
    }
  }
  return out;
}

export function parseGroupDrafts(
  raw: unknown,
  itemNpcs: Record<string, string[]> = {},
  petNames: Set<string> = new Set(),
): GroupDraft[] {
  if (!Array.isArray(raw)) return [];
  return (raw as { mode?: string; need?: number; items?: unknown[] }[]).map((g) => ({
    mode: g.mode === "any_of" || g.mode === "any_of_distinct" ? g.mode : "all_of",
    need: typeof g.need === "number" && g.need >= 1 ? g.need : 1,
    items: (Array.isArray(g.items) ? g.items : []).flatMap((it): PickerEntry[] => {
      const name = typeof it === "string" ? it : (it as { item_name?: string } | null)?.item_name;
      if (!name) return [];
      const npcs = itemNpcs[name.toLowerCase()];
      return [
        {
          name,
          ...(npcs ? { npcs } : {}),
          ...(petNames.has(name.toLowerCase()) ? { isPet: true } : {}),
        },
      ];
    }),
  }));
}

export function groupsFromConfig(config: Record<string, unknown>, petNames: Set<string>): GroupDraft[] {
  return parseGroupDrafts(config.groups, itemNpcsLookup(config), petNames);
}

export function pathsFromConfig(config: Record<string, unknown>, petNames: Set<string>): PathDraft[] {
  if (config.kind !== "any_path" || !Array.isArray(config.paths)) return [];
  const itemNpcs = itemNpcsLookup(config);
  return (
    config.paths as {
      label?: unknown;
      groups?: unknown;
      metric?: unknown;
      npcs?: unknown;
      need?: unknown;
      kind?: unknown;
      items?: unknown;
    }[]
  ).map((p) => {
    const label = typeof p.label === "string" ? p.label : "";
    if (p.metric === "kc" || p.metric === "loot_value") {
      return {
        label,
        kind: p.metric,
        groups: [],
        items: [],
        npcs: (Array.isArray(p.npcs) ? p.npcs : [])
          .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
          .map((name) => ({ name })),
        need: typeof p.need === "number" && p.need >= 1 ? p.need : 1,
      };
    }
    if (p.kind === "points") {
      return {
        label,
        kind: "points" as const,
        groups: [],
        items: (Array.isArray(p.items) ? p.items : []).flatMap((it): PickerEntry[] => {
          const name =
            typeof it === "string" ? it : (it as { item_name?: string } | null)?.item_name;
          if (!name) return [];
          const pts = typeof it === "object" && it ? (it as { points?: number }).points : undefined;
          const npcs = itemNpcs[name.toLowerCase()];
          return [
            {
              name,
              points: typeof pts === "number" && pts >= 1 ? pts : 1,
              ...(npcs ? { npcs } : {}),
              ...(petNames.has(name.toLowerCase()) ? { isPet: true } : {}),
            },
          ];
        }),
        npcs: [],
        need: typeof p.need === "number" && p.need >= 1 ? p.need : 1,
      };
    }
    return {
      label,
      kind: "items" as const,
      groups: parseGroupDrafts(p.groups, itemNpcs, petNames),
      items: [],
      npcs: [],
      need: 1,
    };
  });
}

export function serializeGroups(groups: GroupDraft[]) {
  return groups.map((g) =>
    g.mode === "all_of"
      ? { mode: "all_of", items: g.items.map((i) => i.name) }
      : { mode: g.mode, need: g.need, items: g.items.map((i) => i.name) },
  );
}

export const groupsNeed = (groups: GroupDraft[]) =>
  groups.reduce((n, g) => n + (g.mode === "all_of" ? g.items.length : g.need), 0);

/** Flat `{item_name: [npc]}` source-restriction map from picked entries — only
 * the items that carry a restriction. Used for every multi-item config kind so
 * it survives groups/any_path (whose serialized item lists are bare strings).
 * Pets are skipped: they have no drop source (they ride in `pet_items`). */
export function itemNpcsFromEntries(items: PickerEntry[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const it of items) {
    if (!it.isPet && it.npcs && it.npcs.length) out[it.name] = it.npcs;
  }
  return out;
}

/** Flat `pet_items` list from picked entries — the names flagged as pets
 * (credited from pet submissions). Same flat-map rationale as item_npcs. */
export function petItemsFromEntries(items: PickerEntry[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (it.isPet && !seen.has(it.name.toLowerCase())) {
      seen.add(it.name.toLowerCase());
      out.push(it.name);
    }
  }
  return out;
}

/** null ⇒ valid; the shared group-list checks for groups mode and each path. */
export function validateGroupDrafts(groups: GroupDraft[], t: Translator, where = ""): string | null {
  for (const [i, g] of groups.entries()) {
    if (!g.items.length) return t("{where}Requirement {n}: add at least one item.", { where, n: i + 1 });
    if (g.mode !== "all_of" && g.need < 1)
      return t('{where}Requirement {n}: "how many" must be at least 1.', { where, n: i + 1 });
    if (g.mode === "any_of_distinct" && g.need > g.items.length)
      return t(
        "{where}Requirement {n}: needs {need} different items but only lists {listed}. Each item counts once.",
        { where, n: i + 1, need: g.need, listed: g.items.length },
      );
  }
  const names = groups.flatMap((g) => g.items.map((it) => it.name.toLowerCase()));
  if (new Set(names).size !== names.length)
    return t("{where}An item can only appear in one requirement group.", { where });
  return null;
}
