"use client";

/**
 * Type-aware event task create/edit form (parity with the XenForo addon's
 * tasks_create form): picking a type swaps in the fields that type actually
 * needs, and item/NPC selection runs through the drag-and-drop search picker
 * (ItemNpcPicker) against the game databases — exact names required, the
 * engine matches by name. The numeric goal is labelled per type (KC, XP,
 * level, sub-time, GP…).
 *
 * Create mode POSTs a full EventTaskInput. Edit mode PATCHes label / goal /
 * points / review flag / visibility AND the item-list config (the API
 * revalidates the whole goal), so lists are edited in place — only the task
 * type itself is fixed after creation.
 *
 * Draft mode (`onDraftSubmit`) skips the API entirely and hands the built
 * EventTaskInput to the caller — the bingo cell editor embeds the form this
 * way so inline cell tasks get every option (item pickers, admin review,
 * source restrictions…) while staying deferred until the board PUT.
 */

import { useEffect, useRef, useState, useTransition } from "react";
import {
  EVENT_TASK_DIFFICULTIES,
  EVENT_TASK_TYPES,
  type EventMetaEntry,
  type EventCaCatalog,
  type EventPetCategory,
  type EventSlayerCatalog,
  type EventTask,
  type EventTaskInput,
  type EventTaskTab,
} from "@droptracker/api-types";
import {
  GOLD_RING_ITEM_ID,
  OSRS_SKILLS,
  PET_CATEGORY_KEYS,
  PET_CATEGORY_LABELS,
  SLAYER_RESET_MASTER_IDS,
  TASK_DIFFICULTY_LABELS,
  TASK_TYPE_HELP,
  TASK_TYPE_LABELS,
  formatSeconds,
  parseTimeToSeconds,
  duplicatePetsCount,
  duplicatePetsDefault,
  isDefaultSlayerExclusion,
  isGoldRingName,
  isVestigeName,
  pbRequirement,
  REPEAT_MAX_MAX,
  PARTIAL_ITEM_MODES,
  PARTIAL_ITEM_POINTS_MAX,
  PARTIAL_ITEM_POINTS_MIN,
  REPEAT_MAX_MIN,
  repeatEligible,
  slayerRequirement,
  slayerRequirementSummary,
  groupSummary,
  taskConfig,
  taskConfigItems,
  taskConfigPetNames,
  taskConfigPerDropNames,
  withPerDrop,
  perDropItemsFromEntries,
  taskListsItem,
  taskSourceNpcs,
  vestigeRingsCount,
  type PbRequirementMode,
  type SlayerRequirement,
} from "@/lib/events";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Button } from "@/components/ui";
import { msg, rich, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import {
  ItemNpcPicker,
  type BossImportApi,
  type PickerEntry,
} from "@/components/item-npc-picker";
import { ItemDbIcon } from "@/components/item-db-icon";
import { ItemSourceRestriction } from "@/components/item-source-restriction";
import {
  LootSweepEditor,
  type LootSweepDraft,
  emptyLootSweepDraft,
  lootSweepFromConfig,
  lootSweepToConfig,
} from "@/components/loot-sweep-editor";
import { GpInput } from "@/components/gp-input";
import { QuantityInput } from "@/components/quantity-input";
import { isForwardOnlyTask, taskScoringDirty } from "@/lib/event-live-edit";
import {
  addEventTask,
  fetchEventCaCatalog,
  fetchEventPetCategories,
  fetchEventSlayerCatalog,
  fetchItemSources,
  fetchNpcDropItems,
  resolveEventMetaNames,
  searchEventItems,
  searchEventNpcs,
  searchEventPets,
  updateEventTask,
  uploadLootSweepImage,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";

const field =
  "bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-osrs-gold/60";

type ItemMode =
  | "single"
  | "any_of"
  | "any_of_distinct"
  | "all_of"
  | "point_collection"
  | "groups"
  | "any_path";

// Key order is the dropdown order: the two "any N" modes sit together so the
// difference between them (do repeats count?) is visible at the choice.
const ITEM_MODE_LABELS: Record<ItemMode, string> = {
  single: msg("Single item"),
  any_of: msg("Any item(s) from a list"),
  any_of_distinct: msg("Different items from a list"),
  all_of: msg("All items from a list"),
  point_collection: msg("Points from a list"),
  groups: msg("Combined requirements"),
  any_path: msg("Either-or (alternative paths)"),
};

const ITEM_MODE_HELP: Record<ItemMode, string> = {
  single: msg("One specific item (optionally more than once)."),
  any_of:
    msg("Any items from the list count, including repeats of the same item. Set how many are needed (e.g. any 2 boaters)."),
  any_of_distinct:
    msg("Each item on the list counts once, so a repeat of an item the team already has adds nothing. Set how many different items are needed (e.g. any 4 of 8 hilts)."),
  all_of: msg("The team must collect every item on the list."),
  point_collection:
    msg("Each item is worth points and the team races to the points goal. Weight rare drops higher. To pay teams that fall short their share when the event ends, turn on partial points in the General tab."),
  groups:
    msg("Combine lists: every group must be satisfied — e.g. ALL three godsword shards plus ANY one hilt."),
  any_path:
    msg("Completing ANY one path finishes the task. Paths can be item lists (the full Justiciar set OR any 5 Justiciar items), a weighted points race, or metric goals — e.g. a Godwars boss pet OR 5,000 kills at Godwars bosses OR 500 points of listed drops."),
};

/** How a pet_collection task is scoped. */
type PetMode = "specific" | "category" | "custom" | "any";
/** Which slayer masters a slayer_target counts. "default" is the server's own
 * exclusion (the streak-reset masters) and sends no master keys at all. */
type SlayerMasterMode = "default" | "only" | "exclude" | "all";

const PET_MODE_LABELS: Record<PetMode, string> = {
  specific: msg("A specific pet"),
  category: msg("Any pet from a category"),
  custom: msg("A custom list of pets"),
  any: msg("Any pet"),
};

const PET_MODE_HELP: Record<PetMode, string> = {
  specific: msg("One named pet (e.g. Baby mole). Credited from that pet's submission."),
  category: msg("Any pet in the chosen categories counts (boss / skilling / raids / misc)."),
  custom:
    msg("Only pets on the list count. Start from a category preset, then remove or add individual pets."),
  any: msg("Any pet at all — but trivial/stackable 'misc' pets are excluded. Pick the category mode and add 'Misc pets' to include them."),
};

/** One sub-requirement of a "Combined requirements" task. */
type GroupDraft = { mode: "all_of" | "any_of" | "any_of_distinct"; need: number; items: PickerEntry[] };

/** How a pb task completes: once (legacy), a kill count of qualifying beats,
 * N unique players, or every rostered member of the team. */
type PbChoice = "once" | PbRequirementMode;

const PB_CHOICE_LABELS: Record<PbChoice, string> = {
  once: msg("Beaten once"),
  times: msg("Beaten a number of times"),
  unique_players: msg("Beaten by N unique players"),
  whole_team: msg("Beaten by every team member"),
};

const PB_CHOICE_HELP: Record<PbChoice, string> = {
  once: msg("The first qualifying kill completes the task."),
  times: msg("Every kill under the time counts — teammates on one kill each count, and one player may repeat."),
  unique_players: msg("That many different players must each record a qualifying time."),
  whole_team: msg("Every player rostered on the team must record a qualifying time — the target scales to each team's size."),
};

/** What one "Either-or" path requires: an item checklist, a points race over
 * a weighted item list, a kill count at chosen NPC(s), or a GP total of drops
 * (optionally NPC-scoped). */
type PathKind = "items" | "points" | "kc" | "loot_value";

const PATH_KIND_LABELS: Record<PathKind, string> = {
  items: msg("Items"),
  points: msg("Points from a list"),
  kc: msg("Kill count"),
  loot_value: msg("Loot value (GP)"),
};

// Mirrors MAX_CONFIG_PATHS in the backend's event_task_validation.py.
const MAX_PATHS = 20;

/** One alternative of an "Either-or" task — its own requirement groups
 * (`items`), a weighted item list raced to a points goal (`points`: items +
 * need), or a metric goal (`kc` / `loot_value`: npcs + need). */
type PathDraft = {
  label: string;
  kind: PathKind;
  groups: GroupDraft[];
  items: PickerEntry[];
  npcs: PickerEntry[];
  need: number;
};

const emptyPathDraft = (kind: PathKind, groupMode: "all_of" | "any_of" = "any_of"): PathDraft => ({
  label: "",
  kind,
  groups: kind === "items" ? [{ mode: groupMode, need: 1, items: [] }] : [],
  items: [],
  npcs: [],
  need: 1,
});

/** Lower-cased `{item_name: [npc]}` restriction lookup from a stored config. */
function itemNpcsLookup(config: Record<string, unknown>): Record<string, string[]> {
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

function parseGroupDrafts(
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

function groupsFromConfig(config: Record<string, unknown>, petNames: Set<string>): GroupDraft[] {
  return parseGroupDrafts(config.groups, itemNpcsLookup(config), petNames);
}

function pathsFromConfig(config: Record<string, unknown>, petNames: Set<string>): PathDraft[] {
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

function serializeGroups(groups: GroupDraft[]) {
  return groups.map((g) =>
    g.mode === "all_of"
      ? { mode: "all_of", items: g.items.map((i) => i.name) }
      : { mode: g.mode, need: g.need, items: g.items.map((i) => i.name) },
  );
}

const groupsNeed = (groups: GroupDraft[]) =>
  groups.reduce((n, g) => n + (g.mode === "all_of" ? g.items.length : g.need), 0);

/** Flat `{item_name: [npc]}` source-restriction map from picked entries — only
 * the items that carry a restriction. Used for every multi-item config kind so
 * it survives groups/any_path (whose serialized item lists are bare strings).
 * Pets are skipped: they have no drop source (they ride in `pet_items`). */
function itemNpcsFromEntries(items: PickerEntry[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const it of items) {
    if (!it.isPet && it.npcs && it.npcs.length) out[it.name] = it.npcs;
  }
  return out;
}

/** Flat `pet_items` list from picked entries — the names flagged as pets
 * (credited from pet submissions). Same flat-map rationale as item_npcs. */
function petItemsFromEntries(items: PickerEntry[]): string[] {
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
function validateGroupDrafts(groups: GroupDraft[], t: Translator, where = ""): string | null {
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

/** Editable list of all-of / any-of / different-items requirement groups
 * (shared between the "Combined requirements" mode and each path of an
 * "Either-or" task). */
function GroupListEditor({
  groups,
  onChange,
  search,
  resolve,
  renderEntryExtra,
  bossImport,
  searchPets,
}: {
  groups: GroupDraft[];
  onChange: (groups: GroupDraft[]) => void;
  search: (q: string) => Promise<EventMetaEntry[]>;
  resolve: (names: string[]) => Promise<EventMetaEntry[]>;
  renderEntryExtra?: (entry: PickerEntry, setNpcs: (npcs: string[]) => void) => React.ReactNode;
  bossImport?: BossImportApi;
  searchPets?: (q: string) => Promise<EventMetaEntry[]>;
}) {
  const t = useT();
  const patch = (gi: number, p: Partial<GroupDraft>) =>
    onChange(groups.map((g, i) => (i === gi ? { ...g, ...p } : g)));
  return (
    <div className="grid gap-3">
      {groups.map((g, gi) => (
        <div key={gi} className="border-osrs-bronze/25 grid gap-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-end gap-2">
            <span className="text-osrs-gold-bright/80 self-center text-xs font-semibold uppercase">
              {t("Requirement {n}", { n: gi + 1 })}
            </span>
            <span className="grow" />
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/70 text-xs">{t("Mode")}</span>
              <select
                value={g.mode}
                onChange={(e) => patch(gi, { mode: e.target.value as GroupDraft["mode"] })}
                className={field}
              >
                <option value="all_of">{t("All of these")}</option>
                <option value="any_of">{t("Any of these (repeats count)")}</option>
                <option value="any_of_distinct">{t("Different items (each counts once)")}</option>
              </select>
            </label>
            {g.mode !== "all_of" && (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/70 text-xs">
                  {g.mode === "any_of_distinct" ? t("How many different") : t("How many")}
                </span>
                <QuantityInput
                  min={1}
                  value={g.need}
                  onChange={(need) => patch(gi, { need })}
                  className={`${field} w-24`}
                />
              </label>
            )}
            {groups.length > 1 && (
              <button
                type="button"
                onClick={() => onChange(groups.filter((_, i) => i !== gi))}
                className="border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-red hover:text-osrs-red rounded border px-2 py-2 text-xs"
              >
                {t("Remove")}
              </button>
            )}
          </div>
          <ItemNpcPicker
            kind="item"
            mode="list"
            perDropToggle
            selected={g.items}
            onChange={(items) => patch(gi, { items })}
            search={search}
            resolve={resolve}
            renderEntryExtra={renderEntryExtra}
            bossImport={bossImport}
            searchPets={searchPets}
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...groups, { mode: "any_of", need: 1, items: [] }])}
        className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright justify-self-start rounded border px-3 py-1.5 text-xs"
      >
        {t("+ Add requirement group")}
      </button>
    </div>
  );
}

/** Debounced name autocomplete against the item/NPC databases.
 * (Legacy single-input variant — the task form now uses ItemNpcPicker, but
 * the points manager still builds on this.) */
export function NameSearch({
  placeholder,
  search,
  iconBase,
  onPick,
  disabled,
}: {
  placeholder: string;
  search: (q: string) => Promise<EventMetaEntry[]>;
  /** droptracker.io image dir for row icons (itemdb | npcdb), if any. */
  iconBase?: "itemdb" | "npcdb";
  onPick: (entry: EventMetaEntry) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<EventMetaEntry[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const rows = await search(q);
        if (seq.current === mine) {
          setResults(rows);
          setOpen(true);
        }
      } catch {
        if (seq.current === mine) setResults([]);
      } finally {
        if (seq.current === mine) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div className="relative">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onFocus={() => results.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        disabled={disabled}
        className={`${field} w-full`}
      />
      {open && (results.length > 0 || searching) && (
        <ul className="bg-osrs-brown-dark border-osrs-bronze/40 absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded border shadow-lg">
          {searching && !results.length && (
            <li className="text-osrs-parchment-dark/60 px-3 py-2 text-sm">{t("Searching…")}</li>
          )}
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(r);
                  setQuery("");
                  setResults([]);
                  setOpen(false);
                }}
                className="text-osrs-parchment hover:bg-osrs-bronze/20 flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm"
              >
                {iconBase && (
                  <img
                    src={`https://www.droptracker.io/img/${iconBase}/${r.id}.png`}
                    alt=""
                    className="size-5 object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.visibility = "hidden";
                    }}
                  />
                )}
                {r.name}
                {r.tracked === false && (
                  <span
                    className="ml-auto shrink-0 text-xs text-amber-500/80"
                    title={t("Never seen in tracked drops")}
                  >
                    {t("⚠ never dropped")}
                  </span>
                )}
              </button>
            </li>
          ))}
          {!searching && query.trim().length >= 2 && !results.length && (
            <li className="text-osrs-parchment-dark/60 px-3 py-2 text-sm">
              {t("No exact matches — in-game names required.")}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export function EventTaskForm({
  groupId,
  eventId,
  initial: editTask,
  prefill,
  onSaved,
  onCancel,
  onDraftSubmit,
  omitTypes,
  hideDifficulty,
  submitLabel,
  liveEvent,
  eventTasks,
  repeatAllowed,
  taskTabs,
}: {
  groupId: number | null;
  eventId: number;
  /** Present ⇒ edit mode (the task type is fixed; everything else edits).
   * In draft mode it only pre-fills the form — the type stays editable. */
  initial?: EventTask;
  /** Pre-fills a NEW task (e.g. an AI-generated draft) without entering edit
   * mode: it is not a saved task, so there is no id to update. */
  prefill?: EventTask;
  onSaved?: (task: EventTask) => void;
  onCancel?: () => void;
  /** Draft mode: submit hands the built input to the caller instead of
   * calling the API (nothing is persisted here). */
  onDraftSubmit?: (input: EventTaskInput) => void;
  /** Task types to leave out of the type picker (e.g. loot_sweep makes no
   * sense on a bingo cell — it never completes). */
  omitTypes?: EventTask["type"][];
  /** Hide the board-game difficulty tier (meaningless outside dice boards). */
  hideDifficulty?: boolean;
  /** Override the submit button text. */
  submitLabel?: string;
  /** web68a: the event is ACTIVE — a scoring-affecting edit asks the editor
   * whether to re-score recorded progress ("recompute") or apply the change
   * going forward ("keep") before saving. */
  liveEvent?: boolean;
  /** The event's tasks, when the caller has them. Only read to point out a
   * Gold ring task that a vestige task would also credit on the same ring. */
  eventTasks?: EventTask[];
  /** Offer the "Repeatable" switch — standard events only. Bingo tiles, board
   * turns and Conquest tiles finish once; sweeps and races already score
   * every receipt (the server ignores the flag on those kinds too). */
  repeatAllowed?: boolean;
  /** The event's task tabs (web187a); a "Tab" picker shows when any exist. */
  taskTabs?: EventTaskTab[];
}) {
  const t = useT();
  const draftMode = onDraftSubmit != null;
  const editing = !draftMode && editTask != null;
  const initial = editTask ?? prefill;
  const initialPetNames = initial ? taskConfigPetNames(initial) : new Set<string>();
  // Items counted once per drop, whatever the stack (config.per_drop_items).
  const initialPerDrop = initial ? taskConfigPerDropNames(initial) : new Set<string>();
  const initialItems: PickerEntry[] = initial
    ? withPerDrop(
        taskConfigItems(initial).map((it) => ({
          name: it.item_name,
          points: it.points,
          ...(it.npcs ? { npcs: it.npcs } : {}),
          ...(initialPetNames.has(it.item_name.toLowerCase()) ? { isPet: true } : {}),
        })),
        initialPerDrop,
      )
    : [];
  const initialConfig = initial ? taskConfig(initial) : {};

  const [type, setType] = useState<EventTask["type"]>(initial?.type ?? "item_collection");
  const [label, setLabel] = useState(initial?.label ?? "");
  const [points, setPoints] = useState(initial?.points ?? 0);
  const [requiresReview, setRequiresReview] = useState(initial?.requires_confirmation ?? false);
  const [taskTab, setTaskTab] = useState<string | null>(initial?.tab ?? null);
  const [difficulty, setDifficulty] = useState<"air" | "water" | "earth" | "fire" | null>(
    initial?.difficulty ?? null,
  );
  // Private by default (audit): defaulting to Public quietly shipped every
  // clan's in-jokes and event-specific labels into the shared cross-group
  // library — sharing should be a deliberate choice.
  const [visibility, setVisibility] = useState<"public" | "private">(
    initial?.visibility ?? "private",
  );
  // Per-task progress-notification override (config.progress_notify): replaces
  // the event/team progress verbosity for this one task, on Discord AND the
  // in-game plugin — a 15k-collection tile can announce at 25/50/75% while a
  // gear-set tile announces every piece. "" = inherit the event setting.
  const [progressNotify, setProgressNotify] = useState<"" | "off" | "milestones" | "all">(
    initialConfig.progress_notify === "off" ||
      initialConfig.progress_notify === "milestones" ||
      initialConfig.progress_notify === "all"
      ? initialConfig.progress_notify
      : "",
  );
  // DT2 vestiges (config.vestige_rings): a Gold ring from a vestige's boss
  // counts as that vestige unless the task switches it off. Only `false` is
  // ever stored, and only while the list holds a vestige.
  const initialVestigeRings = initial ? vestigeRingsCount(initial) : true;
  const [vestigeRings, setVestigeRings] = useState(initialVestigeRings);
  // Duplicate pets (config.duplicate_pets): whether a duplicate of a pet the
  // player already owns counts. The default depends on the task type (item
  // lists yes, pet tasks and sweeps no), so an untouched switch (null) follows
  // whichever type is picked, and only a value unlike that default is stored.
  // Repeatable task (config.repeatable / config.max_completions): every whole
  // multiple of the goal is another completion worth the task's points.
  // Empty max = no limit.
  const [repeatable, setRepeatable] = useState(initialConfig.repeatable === true);
  const [repeatMax, setRepeatMax] = useState<number | null>(
    typeof initialConfig.max_completions === "number" ? initialConfig.max_completions : null,
  );
  // Per-item partial points (config.partial_item_points): on an "all items" /
  // "different items" list, what each different item pays a team that ends
  // the event without finishing, when the event's partial points are on.
  // Empty = the default share of the task's points.
  const [partialItemPoints, setPartialItemPoints] = useState<number | null>(
    typeof initialConfig.partial_item_points === "number" ? initialConfig.partial_item_points : null,
  );
  const initialDuplicatePets = initial ? duplicatePetsCount(initial) : null;
  const [duplicatePetsChoice, setDuplicatePetsChoice] = useState<boolean | null>(
    typeof initialConfig.duplicate_pets === "boolean" ? initialConfig.duplicate_pets : null,
  );

  // item_collection
  const initialGroups = groupsFromConfig(initialConfig, initialPetNames).map((g) => ({
    ...g,
    items: withPerDrop(g.items, initialPerDrop),
  }));
  const initialPaths = pathsFromConfig(initialConfig, initialPetNames).map((p) => ({
    ...p,
    items: withPerDrop(p.items, initialPerDrop),
    groups: p.groups.map((g) => ({ ...g, items: withPerDrop(g.items, initialPerDrop) })),
  }));
  const [itemMode, setItemMode] = useState<ItemMode>(
    initialPaths.length
      ? "any_path"
      : initialGroups.length
        ? "groups"
        : initialItems.length
          ? ((initialConfig.kind as ItemMode) ?? "any_of")
          : "single",
  );
  const [singleItem, setSingleItem] = useState<PickerEntry[]>(
    initial?.type === "item_collection" && initial.target
      ? withPerDrop(
          [
            {
              name: initial.target,
              ...(taskSourceNpcs(initial).length ? { npcs: taskSourceNpcs(initial) } : {}),
            },
          ],
          initialPerDrop,
        )
      : [],
  );
  const [quantity, setQuantity] = useState(
    initial?.type === "item_collection" ? (initial.target_value ?? 1) : 1,
  );
  const [listItems, setListItems] = useState<PickerEntry[]>(initialItems);
  const [pointsGoal, setPointsGoal] = useState(
    initial?.type === "item_collection" && initialItems.length ? (initial.target_value ?? 0) : 0,
  );
  // any_of: how many qualifying drops complete the task ("any 2 boaters").
  // any_of_distinct shares it: how many DIFFERENT items ("any 4 of 8 hilts").
  const [anyOfQty, setAnyOfQty] = useState(
    initial?.type === "item_collection" &&
      (initialConfig.kind === "any_of" || initialConfig.kind === "any_of_distinct")
      ? (initial.target_value ?? 1)
      : 1,
  );
  // A name listed twice is still one item: the goal is bounded by this.
  const distinctListCount = new Set(listItems.map((i) => i.name.trim().toLowerCase())).size;
  // Starter shape mirrors the classic use case: one all-of set + one any-of pick.
  const [groups, setGroups] = useState<GroupDraft[]>(
    initialGroups.length
      ? initialGroups
      : [
          { mode: "all_of", need: 1, items: [] },
          { mode: "any_of", need: 1, items: [] },
        ],
  );
  // Either-or starter mirrors the dryness-protection use case: a full set
  // OR any N pieces (the same items usually fill both paths). Paths can also
  // be metric goals — "boss pet OR 5,000 KC" — via the per-path type picker.
  const [paths, setPaths] = useState<PathDraft[]>(
    initialPaths.length
      ? initialPaths
      : [emptyPathDraft("items", "all_of"), emptyPathDraft("items", "any_of")],
  );
  const patchPath = (pi: number, patch: Partial<PathDraft>) =>
    setPaths((prev) => prev.map((p, i) => (i === pi ? { ...p, ...patch } : p)));

  /** Item entries the current collection mode would save. */
  const pickedItems = (): PickerEntry[] => {
    switch (itemMode) {
      case "single":
        return singleItem;
      case "groups":
        return groups.flatMap((g) => g.items);
      case "any_path":
        return paths.flatMap((p) =>
          p.kind === "items"
            ? p.groups.flatMap((g) => g.items)
            : p.kind === "points"
              ? p.items
              : [],
        );
      default:
        return listItems;
    }
  };
  const picked = type === "item_collection" ? pickedItems() : [];
  // The Gold ring switch only means something while a vestige is listed, and
  // not when the list names Gold ring itself: a listed ring counts as a ring.
  const pickedNames = picked.map((i) => i.name);
  const listsVestige = pickedNames.some(isVestigeName);
  const listsGoldRing = pickedNames.some(isGoldRingName);
  const ringSwitchApplies = listsVestige && !listsGoldRing;
  // Another task already scoring Gold rings is exactly the clash the switch
  // exists for: with it on, one ring from a DT2 boss credits both tasks.
  const goldRingTaskElsewhere = (eventTasks ?? []).some(
    (t) => t.id !== initial?.id && taskListsItem(t, "Gold ring"),
  );

  // kc / pb / xp / skill / loot / ehp / ehb
  // kc_target may carry several NPCs (config.npcs) — a kill of ANY of them
  // counts; pb_target stays single-NPC.
  const [npcSel, setNpcSel] = useState<PickerEntry[]>(
    initial?.type === "kc_target" && Array.isArray(initialConfig.npcs)
      ? (initialConfig.npcs as string[]).map((name) => ({ name }))
      : initial && ["kc_target", "pb_target"].includes(initial.type) && initial.target
        ? [{ name: initial.target }]
        : [],
  );
  const [numericGoal, setNumericGoal] = useState<number>(
    initial && !["pb_target", "item_collection"].includes(initial.type)
      ? (initial.target_value ?? 0)
      : 0,
  );
  const [timeText, setTimeText] = useState(
    initial?.type === "pb_target" && initial.target_value != null
      ? formatSeconds(initial.target_value)
      : "",
  );
  // pb completion requirement: once (legacy) / N times / N unique players /
  // every rostered team member.
  const initialPbReq =
    initial?.type === "pb_target" ? pbRequirement(initial) : { mode: "times" as const, need: 1 };
  const [pbChoice, setPbChoice] = useState<PbChoice>(
    initialPbReq.mode === "times" && initialPbReq.need <= 1 ? "once" : initialPbReq.mode,
  );
  const [pbNeed, setPbNeed] = useState(Math.max(initialPbReq.need, 1));
  const [skill, setSkill] = useState(
    initial && ["xp_target", "skill_target"].includes(initial.type)
      ? (initial.target ?? "Attack")
      : "Attack",
  );
  const [sourceNpcs, setSourceNpcs] = useState<PickerEntry[]>(
    ((initialConfig.source_npcs as string[] | undefined) ?? []).map((name) => ({ name })),
  );
  // loot_value review floor: drops worth less still count toward the GP total,
  // they just skip the review queue (0 = unset — everything follows the normal
  // review policy, which is what every task did before this existed).
  const [minDropValue, setMinDropValue] = useState<number>(
    typeof initialConfig.min_value === "number" ? initialConfig.min_value : 0,
  );
  const [minDropStrict, setMinDropStrict] = useState(Boolean(initialConfig.min_value_strict));
  const [customTarget, setCustomTarget] = useState(
    initial?.type === "custom" ? (initial.target ?? "") : "",
  );

  // pet_collection
  const initialPetCategories =
    initial?.type === "pet_collection" && Array.isArray(initialConfig.categories)
      ? (initialConfig.categories as string[])
      : [];
  const initialPetList =
    initial?.type === "pet_collection" && Array.isArray(initialConfig.pets)
      ? (initialConfig.pets as unknown[]).filter((n): n is string => typeof n === "string")
      : [];
  const [petMode, setPetMode] = useState<PetMode>(
    initial?.type === "pet_collection"
      ? initial.target
        ? "specific"
        : initialPetList.length
          ? "custom"
          : initialPetCategories.length
            ? "category"
            : "any"
      : "specific",
  );
  const [petItem, setPetItem] = useState<PickerEntry[]>(
    initial?.type === "pet_collection" && initial.target ? [{ name: initial.target }] : [],
  );
  const [petCategories, setPetCategories] = useState<string[]>(initialPetCategories);

  // ---- slayer_target ------------------------------------------------------
  // The task stores master IDS — an allow-list or a deny-list — and the
  // names come from the catalog, so a registry correction on the server
  // never invalidates a saved task. Leaving the masters alone sends NO master
  // keys: the server writes its own default exclusion.
  const initialSlayer = slayerRequirement({
    config: initial?.type === "slayer_target" ? (initial.config ?? null) : null,
  });
  const [slayerCount, setSlayerCount] = useState<number>(
    initial?.type === "slayer_target" ? (initial.target_value ?? 1) : 1,
  );
  const [slayerMasterMode, setSlayerMasterMode] = useState<SlayerMasterMode>(() => {
    if (initial?.type !== "slayer_target") return "default";
    if (initialSlayer.masters) return "only";
    if (initialSlayer.excludeMasters.length === 0) return "all";
    return isDefaultSlayerExclusion(initialSlayer.excludeMasters) ? "default" : "exclude";
  });
  const [slayerMasters, setSlayerMasters] = useState<number[]>(
    initialSlayer.masters ?? initialSlayer.excludeMasters,
  );
  const [slayerTasks, setSlayerTasks] = useState<string[]>(initialSlayer.tasks);
  const [slayerBossOnly, setSlayerBossOnly] = useState<boolean>(initialSlayer.bossOnly);
  const [slayerCatalog, setSlayerCatalog] = useState<EventSlayerCatalog>({
    masters: [],
    default_excluded: [],
    tasks: [],
  });
  const [slayerTaskQuery, setSlayerTaskQuery] = useState("");
  useEffect(() => {
    if (type !== "slayer_target") return;
    let cancelled = false;
    fetchEventSlayerCatalog(groupId)
      .then((c) => !cancelled && setSlayerCatalog(c))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [type, groupId]);
  const slayerMasterNames = (): Record<number, string> =>
    Object.fromEntries(
      slayerCatalog.masters.map((m) => [
        m.id,
        m.aliases.length ? `${m.name}/${m.aliases[0]}` : m.name,
      ]),
    );
  /** The criteria as the summary line reads them (mirrors what is saved). */
  const slayerDraft = (): SlayerRequirement => ({
    masters: slayerMasterMode === "only" ? slayerMasters : null,
    excludeMasters:
      slayerMasterMode === "exclude"
        ? slayerMasters
        : slayerMasterMode === "default"
          ? slayerCatalog.default_excluded.length
            ? slayerCatalog.default_excluded
            : [...SLAYER_RESET_MASTER_IDS]
          : [],
    tasks: slayerTasks,
    bossOnly: slayerBossOnly,
  });
  /** What the API stores. "default" sends no master keys — the server writes
   * its own exclusion, so the client never needs to know those ids. */
  const slayerConfig = (): Record<string, unknown> => {
    const cfg: Record<string, unknown> = {};
    if (slayerMasterMode === "only") cfg.masters = slayerMasters;
    else if (slayerMasterMode === "exclude") cfg.exclude_masters = slayerMasters;
    else if (slayerMasterMode === "all") cfg.exclude_masters = [];
    if (slayerTasks.length) cfg.tasks = slayerTasks;
    if (slayerBossOnly) cfg.boss_only = true;
    return cfg;
  };

  // ---- ca_target ----------------------------------------------------------
  // The task stores a resolved allow-list of achievement NAMES (the CA
  // envelope carries no NPC, so scoping is only possible by resolving up
  // front). The form edits the INPUTS to that resolution — bosses and tiers —
  // and the server does the resolving, so the two can never disagree.
  const [caMonsters, setCaMonsters] = useState<string[]>(
    initial?.type === "ca_target" && Array.isArray(initialConfig.monsters)
      ? (initialConfig.monsters as string[])
      : [],
  );
  const [caTiers, setCaTiers] = useState<string[]>(
    initial?.type === "ca_target" && Array.isArray(initialConfig.tiers)
      ? (initialConfig.tiers as string[])
      : [],
  );
  const [caCount, setCaCount] = useState<number>(
    initial?.type === "ca_target" ? (initial.target_value ?? 1) : 1,
  );
  const [caCatalog, setCaCatalog] = useState<EventCaCatalog>({ tiers: [], monsters: [] });
  const [caQuery, setCaQuery] = useState("");
  useEffect(() => {
    if (type !== "ca_target") return;
    let cancelled = false;
    fetchEventCaCatalog(groupId)
      .then((c) => !cancelled && setCaCatalog(c))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [type, groupId]);

  /** How many achievements the current boss/tier selection actually covers —
   * the number that makes "Master tier at Zulrah" legible before saving. */
  const caMatchCount = caMonsters.reduce((sum, name) => {
    const entry = caCatalog.monsters.find((m) => m.name === name);
    if (!entry) return sum;
    if (!caTiers.length) return sum + entry.total;
    return sum + caTiers.reduce((t, tier) => t + (entry.tiers[tier] ?? 0), 0);
  }, 0);
  const [petList, setPetList] = useState<PickerEntry[]>(
    initialPetList.map((name) => ({ name })),
  );
  const [petCount, setPetCount] = useState(
    initial?.type === "pet_collection" ? (initial.target_value ?? 1) : 1,
  );
  const petName = petItem[0]?.name ?? "";
  const togglePetCategory = (key: string) =>
    setPetCategories((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key],
    );

  // Category → member-pets catalog, fetched once the first time a mode that
  // uses the presets is shown (seeds and previews the customizable list).
  const [petCatalog, setPetCatalog] = useState<EventPetCategory[] | null>(null);
  const petCatalogWanted =
    type === "pet_collection" && (petMode === "category" || petMode === "custom");
  useEffect(() => {
    if (!petCatalogWanted || petCatalog !== null) return;
    let cancelled = false;
    fetchEventPetCategories(groupId)
      .then((rows) => {
        if (!cancelled) setPetCatalog(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [petCatalogWanted, petCatalog, groupId]);

  /** Deduped picker entries for the pets in the given categories (raids
   * overlaps boss — Olmlet & co. appear once). */
  const petsForCategories = (keys: string[]): PickerEntry[] => {
    const out: PickerEntry[] = [];
    const seen = new Set<string>();
    for (const cat of petCatalog ?? []) {
      if (!keys.includes(cat.key)) continue;
      for (const p of cat.pets) {
        const k = p.name.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ name: p.name, id: p.id });
        }
      }
    }
    return out;
  };

  /** "+ Boss pets" preset: merge that category's pets into the custom list. */
  const addPetPreset = (key: string) =>
    setPetList((prev) => {
      const seen = new Set(prev.map((p) => p.name.toLowerCase()));
      const added = petsForCategories([key]).filter((p) => !seen.has(p.name.toLowerCase()));
      return added.length ? [...prev, ...added] : prev;
    });

  /** Category mode → custom list, seeded with the chosen categories' pets so
   * individual ones can be removed (or extras added). */
  const customizePetList = () => {
    setPetList(petsForCategories(petCategories));
    setPetMode("custom");
  };

  // loot_sweep (one boss "set")
  const [lootSweep, setLootSweep] = useState<LootSweepDraft>(
    initial?.type === "loot_sweep" ? lootSweepFromConfig(initialConfig) : emptyLootSweepDraft(),
  );

  // The duplicate-pets switch shows wherever a pet can score: every pet task,
  // an item list with a pet in it (single-item mode saves no pets), and a
  // loot sweep with a pet entry.
  const duplicatePets = duplicatePetsChoice ?? duplicatePetsDefault(type);
  const duplicateSwitchApplies =
    type === "pet_collection" ||
    (type === "item_collection" && itemMode !== "single" && picked.some((i) => i.isPet)) ||
    (type === "loot_sweep" &&
      lootSweep.groups.some((g) => g.items.some((i) => i.source === "pet")));

  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const searchItems = (q: string) => searchEventItems(groupId, q);
  const searchNpcs = (q: string) => searchEventNpcs(groupId, q);
  const searchPets = (q: string) => searchEventPets(groupId, q);
  const resolveItems = (names: string[]) => resolveEventMetaNames(groupId, "item", names);
  const resolveNpcs = (names: string[]) => resolveEventMetaNames(groupId, "npc", names);
  const fetchSources = (name: string) =>
    fetchItemSources(groupId, [name]).then((rows) => rows[0]?.npcs ?? []);
  // "Type a boss, add its drops" helper for every item-list picker.
  const bossImport: BossImportApi = {
    searchNpcs,
    fetchDrops: (npcId) => fetchNpcDropItems(groupId, npcId),
  };
  // Per-item "restrict to specific NPC sources" control, reused by every item
  // picker (single, flat list, groups, either-or paths).
  const renderSourceRestriction = (entry: PickerEntry, setNpcs: (npcs: string[]) => void) => (
    <ItemSourceRestriction
      itemName={entry.name}
      npcs={entry.npcs ?? []}
      onChange={setNpcs}
      fetchSources={fetchSources}
      disabled={pending}
    />
  );

  const itemName = singleItem[0]?.name ?? "";
  const npcName = npcSel[0]?.name ?? "";

  const partialItemApplies = type === "item_collection" && PARTIAL_ITEM_MODES.includes(itemMode);
  /** null ⇒ valid; otherwise the reason the submit button is disabled. */
  const validate = (): string | null => {
    if (
      repeatApplies &&
      repeatable &&
      repeatMax != null &&
      (repeatMax < REPEAT_MAX_MIN || repeatMax > REPEAT_MAX_MAX)
    ) {
      return t("The most times per team must be {min} to {max}, or empty for no limit.", {
        min: REPEAT_MAX_MIN,
        max: REPEAT_MAX_MAX.toLocaleString(),
      });
    }
    if (
      partialItemApplies &&
      partialItemPoints != null &&
      (partialItemPoints < PARTIAL_ITEM_POINTS_MIN || partialItemPoints > PARTIAL_ITEM_POINTS_MAX)
    ) {
      return t("Points per item must be {min} to {max}, or empty.", {
        min: PARTIAL_ITEM_POINTS_MIN,
        max: PARTIAL_ITEM_POINTS_MAX.toLocaleString(),
      });
    }
    switch (type) {
      case "item_collection":
        if (itemMode === "single") {
          if (!itemName) return t("Pick an item.");
          if (quantity < 1) return t("Quantity must be at least 1.");
        } else if (itemMode === "point_collection") {
          // point_collection is a points race — a single weighted item is a
          // valid config (e.g. 500 points of Zulrah's scales at 1pt each).
          if (listItems.length < 1) return t("Add at least one item to the list.");
          if (pointsGoal < 1) return t("Set a points goal.");
        } else if (itemMode === "groups") {
          const bad = validateGroupDrafts(groups, t);
          if (bad) return bad;
        } else if (itemMode === "any_path") {
          if (paths.length < 2) return t("Add at least two paths — either-or needs alternatives.");
          for (const [pi, p] of paths.entries()) {
            if (p.kind === "kc") {
              if (!p.npcs.length) return t("Path {n}: pick at least one NPC to count kills at.", { n: pi + 1 });
              if (p.need < 1) return t("Path {n}: set a kill count.", { n: pi + 1 });
            } else if (p.kind === "loot_value") {
              if (p.need < 1) return t("Path {n}: set a GP goal.", { n: pi + 1 });
            } else if (p.kind === "points") {
              if (p.items.length < 1) return t("Path {n}: add at least one item to the points list.", { n: pi + 1 });
              if (p.need < 1) return t("Path {n}: set a points goal.", { n: pi + 1 });
            } else {
              const bad = validateGroupDrafts(p.groups, t, t("Path {n}: ", { n: pi + 1 }));
              if (bad) return bad;
            }
          }
        } else {
          if (listItems.length < 2) return t("Add at least two items to the list.");
          if (itemMode === "any_of" && anyOfQty < 1)
            return t("Set how many from the list are needed.");
          if (itemMode === "any_of_distinct") {
            if (anyOfQty < 1) return t("Set how many different items are needed.");
            if (anyOfQty > distinctListCount)
              return t("The list has {count} different items. Lower the goal or add items.", { count: distinctListCount });
          }
        }
        break;
      case "kc_target":
        if (!npcSel.length) return t("Pick at least one NPC.");
        if (numericGoal < 1) return t("Set a kill count.");
        break;
      case "pb_target":
        if (!npcName) return t("Pick an NPC.");
        if (parseTimeToSeconds(timeText) == null || parseTimeToSeconds(timeText)! < 1)
          return t("Enter the time limit as mm:ss (or h:mm:ss).");
        if ((pbChoice === "times" || pbChoice === "unique_players") && pbNeed < 1)
          return pbChoice === "unique_players"
            ? t("Set how many unique players must beat it.")
            : t("Set how many times it must be beaten.");
        break;
      case "xp_target":
        if (numericGoal < 1) return t("Set an XP goal.");
        break;
      case "skill_target":
        if (numericGoal < 2 || numericGoal > 99) return t("Target level must be 2–99.");
        break;
      case "loot_value":
        if (numericGoal < 1) return t("Set a GP goal.");
        break;
      case "ehp_target":
      case "ehb_target":
        if (numericGoal < 1) return t("Set a target amount.");
        break;
      case "pet_collection":
        if (petMode === "specific" && !petName) return t("Pick a pet.");
        if (petMode === "category" && petCategories.length === 0)
          return t("Choose at least one pet category.");
        if (petMode === "custom" && petList.length === 0)
          return t("Add at least one pet to the list.");
        if (petMode !== "specific" && petCount < 1) return t("Number of pets must be at least 1.");
        break;
      case "ca_target":
        if (!caMonsters.length) return t("Pick at least one boss.");
        if (caMatchCount < 1)
          return t("No achievements match that boss and tier combination.");
        if (caCount < 1) return t("Number of achievements must be at least 1.");
        if (caCount > caMatchCount)
          return t.plural(
            caMatchCount,
            "Only {count} achievement matches — lower the goal or widen the tiers.",
            "Only {count} achievements match — lower the goal or widen the tiers.",
          );
        break;
      case "slayer_target":
        if (slayerCount < 1) return t("Number of tasks must be at least 1.");
        if (slayerMasterMode === "only" && slayerMasters.length === 0)
          return t("Pick at least one slayer master.");
        if (slayerMasterMode === "exclude" && slayerMasters.length === 0)
          return t("Pick the masters that shouldn't count, or choose another option.");
        break;
      case "loot_sweep":
        if (lootSweep.groups.length < 1) return t("Add at least one group.");
        for (const g of lootSweep.groups) {
          // NPCs are strongly recommended (items only count from their NPC), but
          // a few "section" sets legitimately span many sources — allow empty.
          if (g.items.length < 1) return t("Every group needs at least one item.");
          if (g.items.some((i) => i.points < 1)) return t("Every item needs at least 1 point.");
        }
        break;
      case "custom":
        break;
    }
    return null;
  };

  const suggestedLabel = (): string => {
    switch (type) {
      case "item_collection":
        if (itemMode === "single") return quantity > 1 ? `${quantity}× ${itemName}` : itemName;
        if (itemMode === "any_of")
          return anyOfQty > 1
            ? `Any ${anyOfQty} of ${listItems.length} items`
            : `Any of ${listItems.length} items`;
        if (itemMode === "any_of_distinct")
          return anyOfQty > 1
            ? `Any ${anyOfQty} different of ${listItems.length} items`
            : `Any of ${listItems.length} items`;
        if (itemMode === "all_of") return `Collect all ${listItems.length} items`;
        if (itemMode === "groups")
          return `Collect ${groups
            .map((g) => groupSummary(g))
            .join(" + ")}`;
        if (itemMode === "any_path")
          return paths
            .map((p, pi) => {
              if (p.label.trim()) return p.label.trim();
              if (p.kind === "kc")
                return `${p.need.toLocaleString()} KC${p.npcs.length ? ` at ${p.npcs.map((n) => n.name).join(" / ")}` : ""}`;
              if (p.kind === "loot_value")
                return `${p.need.toLocaleString()} GP${p.npcs.length ? ` from ${p.npcs.map((n) => n.name).join(" / ")}` : ""}`;
              if (p.kind === "points") return `${p.need.toLocaleString()} pts`;
              return (
                p.groups
                  .map((g) => groupSummary(g))
                  .join(" + ") || `path ${pi + 1}`
              );
            })
            .join(" OR ");
        return `${pointsGoal.toLocaleString()} collection points`;
      case "kc_target":
        return `${numericGoal}× ${npcSel.map((n) => n.name).join(" / ")}`;
      case "pb_target": {
        const base = `${npcName} in ${timeText}`;
        if (pbChoice === "whole_team") return `${base} — whole team`;
        if (pbChoice === "unique_players") return `${base} — ${pbNeed} unique players`;
        return pbChoice === "times" && pbNeed > 1 ? `${base} ×${pbNeed}` : base;
      }
      case "xp_target":
        return `${numericGoal.toLocaleString()} ${skill} XP`;
      case "skill_target":
        return `Level ${numericGoal} ${skill}`;
      case "loot_value":
        return `${numericGoal.toLocaleString()} GP${sourceNpcs.length ? ` from ${sourceNpcs.map((n) => n.name).join(", ")}` : ""}`;
      case "pet_collection": {
        const n = petCount > 1 ? `${petCount}× ` : "";
        if (petMode === "specific") return `${n}${petName}`;
        if (petMode === "category")
          return `${n}Any ${petCategories.map((c) => PET_CATEGORY_LABELS[c] ?? c).join(" / ").toLowerCase()}`;
        if (petMode === "custom")
          return petList.length <= 3
            ? `${n}Any of ${petList.map((p) => p.name).join(" / ")}`
            : `${n}Any of ${petList.length} pets`;
        return petCount > 1 ? `Any ${petCount} pets` : "Any pet";
      }
      case "slayer_target":
        return slayerRequirementSummary(slayerDraft(), slayerCount, slayerMasterNames());
      case "loot_sweep": {
        const items = lootSweep.groups.reduce((n, g) => n + g.items.length, 0);
        if (lootSweep.groups.length === 1 && lootSweep.groups[0]?.label.trim())
          return lootSweep.groups[0].label.trim();
        return items ? `${items}-item Loot Sweep set` : "Loot Sweep set";
      }
      default:
        return "";
    }
  };

  const buildInput = (): EventTaskInput => {
    const base: EventTaskInput = {
      type,
      label: label.trim() || suggestedLabel() || "Task",
      points,
      requires_confirmation: requiresReview,
      visibility,
      difficulty,
      // Only sent when the event has tabs, so an untabbed form never
      // touches the field.
      ...(taskTabs?.length ? { tab: taskTab } : {}),
    };
    switch (type) {
      case "item_collection":
        if (itemMode === "single") {
          // Single-item source restriction rides in config.source_npcs.
          const src = singleItem[0]?.npcs ?? [];
          const perDrop = perDropItemsFromEntries(singleItem);
          return {
            ...base,
            target: itemName,
            target_value: quantity,
            config:
              src.length || perDrop.length
                ? JSON.stringify({
                    ...(src.length ? { source_npcs: src } : {}),
                    ...(perDrop.length ? { per_drop_items: perDrop } : {}),
                  })
                : undefined,
          };
        }
        if (itemMode === "groups") {
          const groupItems = groups.flatMap((g) => g.items);
          const itemNpcs = itemNpcsFromEntries(groupItems);
          const petItems = petItemsFromEntries(groupItems);
          const perDrop = perDropItemsFromEntries(groupItems);
          return {
            ...base,
            // Display value; the API recomputes the threshold from the groups.
            target_value: groupsNeed(groups),
            config: JSON.stringify({
              kind: "groups",
              groups: serializeGroups(groups),
              ...(Object.keys(itemNpcs).length ? { item_npcs: itemNpcs } : {}),
              ...(petItems.length ? { pet_items: petItems } : {}),
              ...(perDrop.length ? { per_drop_items: perDrop } : {}),
            }),
          };
        }
        if (itemMode === "any_path") {
          const pathItems = paths.flatMap((p) =>
            p.kind === "items"
              ? p.groups.flatMap((g) => g.items)
              : p.kind === "points"
                ? p.items
                : [],
          );
          const itemNpcs = itemNpcsFromEntries(pathItems);
          const petItems = petItemsFromEntries(pathItems);
          const perDrop = perDropItemsFromEntries(pathItems);
          return {
            ...base,
            // Either-or progress is a percentage of the closest path; the
            // API pins the threshold to 100 either way.
            target_value: 100,
            config: JSON.stringify({
              kind: "any_path",
              paths: paths.map((p) => {
                const label = p.label.trim() ? { label: p.label.trim() } : {};
                if (p.kind === "kc" || p.kind === "loot_value") {
                  return {
                    ...label,
                    metric: p.kind,
                    need: p.need,
                    ...(p.npcs.length ? { npcs: p.npcs.map((n) => n.name) } : {}),
                  };
                }
                if (p.kind === "points") {
                  return {
                    ...label,
                    kind: "points",
                    need: p.need,
                    items: p.items.map((i) => ({ item_name: i.name, points: i.points ?? 1 })),
                  };
                }
                return { ...label, groups: serializeGroups(p.groups) };
              }),
              ...(Object.keys(itemNpcs).length ? { item_npcs: itemNpcs } : {}),
              ...(petItems.length ? { pet_items: petItems } : {}),
              ...(perDrop.length ? { per_drop_items: perDrop } : {}),
            }),
          };
        }
        {
          const itemNpcs = itemNpcsFromEntries(listItems);
          const petItems = petItemsFromEntries(listItems);
          const perDrop = perDropItemsFromEntries(listItems);
          return {
            ...base,
            target_value:
              itemMode === "point_collection"
                ? pointsGoal
                : itemMode === "any_of" || itemMode === "any_of_distinct"
                  ? anyOfQty
                  : listItems.length,
            config: JSON.stringify({
              kind: itemMode,
              items:
                itemMode === "point_collection"
                  ? listItems.map((i) => ({ item_name: i.name, points: i.points ?? 1 }))
                  : listItems.map((i) => i.name),
              ...(Object.keys(itemNpcs).length ? { item_npcs: itemNpcs } : {}),
              ...(petItems.length ? { pet_items: petItems } : {}),
              ...(perDrop.length ? { per_drop_items: perDrop } : {}),
            }),
          };
        }
      case "kc_target": {
        // Several NPCs ride in config.npcs ("either counts"); a single NPC
        // keeps plain target semantics (the API collapses a 1-list anyway).
        const npcs = npcSel.map((n) => n.name);
        return {
          ...base,
          target: npcs[0],
          target_value: numericGoal,
          config: npcs.length > 1 ? JSON.stringify({ npcs }) : undefined,
        };
      }
      case "pb_target": {
        // Completion requirement rides in config; "beat it once" stays the
        // legacy config-free shape (the API collapses times ×1 anyway).
        const pbConfig =
          pbChoice === "whole_team"
            ? { mode: "whole_team" }
            : pbChoice === "unique_players"
              ? { mode: "unique_players", need: pbNeed }
              : pbChoice === "times" && pbNeed > 1
                ? { mode: "times", need: pbNeed }
                : null;
        return {
          ...base,
          target: npcName,
          target_value: parseTimeToSeconds(timeText) ?? 0,
          config: pbConfig ? JSON.stringify(pbConfig) : undefined,
        };
      }
      case "xp_target":
      case "skill_target":
        return { ...base, target: skill, target_value: numericGoal };
      case "loot_value": {
        const lootConfig = {
          ...(sourceNpcs.length ? { source_npcs: sourceNpcs.map((n) => n.name) } : {}),
          ...(minDropValue > 0
            ? { min_value: minDropValue, ...(minDropStrict ? { min_value_strict: true } : {}) }
            : {}),
        };
        return {
          ...base,
          target_value: numericGoal,
          config: Object.keys(lootConfig).length ? JSON.stringify(lootConfig) : undefined,
        };
      }
      case "ehp_target":
      case "ehb_target":
        return { ...base, target_value: numericGoal };
      case "pet_collection":
        if (petMode === "specific")
          return { ...base, target: petName, target_value: petCount };
        if (petMode === "category")
          return {
            ...base,
            target_value: petCount,
            config: JSON.stringify({ categories: petCategories }),
          };
        if (petMode === "custom")
          return {
            ...base,
            target_value: petCount,
            config: JSON.stringify({ pets: petList.map((p) => p.name) }),
          };
        return { ...base, target_value: petCount }; // any pet (misc excluded)
      case "ca_target":
        return {
          ...base,
          target_value: caCount,
          config: JSON.stringify({
            monsters: caMonsters,
            ...(caTiers.length ? { tiers: caTiers } : {}),
          }),
        };
      case "slayer_target": {
        const cfg = slayerConfig();
        return {
          ...base,
          target_value: slayerCount,
          ...(Object.keys(cfg).length ? { config: JSON.stringify(cfg) } : {}),
        };
      }
      case "loot_sweep":
        // One task = one boss "set"; params + items live in config. The task
        // never "completes", so target/target_value are unused.
        return { ...base, config: lootSweepToConfig(lootSweep) };
      default:
        return { ...base, target: customTarget.trim() || undefined };
    }
  };

  /** Fold the per-task progress-notification override into whatever config
   * the type branch built (loot_sweep excluded — it has its own sweep
   * messages and never emits task progress). */
  const withProgressNotify = (input: EventTaskInput): EventTaskInput => {
    if (!progressNotify || type === "loot_sweep") return input;
    let cfg: Record<string, unknown> = {};
    if (input.config) {
      try {
        cfg = JSON.parse(input.config) as Record<string, unknown>;
      } catch {
        return input;
      }
    }
    return { ...input, config: JSON.stringify({ ...cfg, progress_notify: progressNotify }) };
  };

  /** Fold the "Gold rings count as vestiges" switch into the built config.
   * Only the off state is stored (on is the default), and only while the
   * switch applies (a vestige listed, Gold ring not), so a single-item task
   * gains a config just for this. */
  const withVestigeRings = (input: EventTaskInput): EventTaskInput => {
    if (!ringSwitchApplies || vestigeRings) return input;
    let cfg: Record<string, unknown> = {};
    if (input.config) {
      try {
        cfg = JSON.parse(input.config) as Record<string, unknown>;
      } catch {
        return input;
      }
    }
    return { ...input, config: JSON.stringify({ ...cfg, vestige_rings: false }) };
  };

  /** Fold the "Duplicate pets count" switch into the built config, only while
   * a pet can score on the task and only when it differs from the type's
   * default (the server drops it otherwise too). */
  const withDuplicatePets = (input: EventTaskInput): EventTaskInput => {
    if (!duplicateSwitchApplies || duplicatePets === duplicatePetsDefault(type)) return input;
    let cfg: Record<string, unknown> = {};
    if (input.config) {
      try {
        cfg = JSON.parse(input.config) as Record<string, unknown>;
      } catch {
        return input;
      }
    }
    return { ...input, config: JSON.stringify({ ...cfg, duplicate_pets: duplicatePets }) };
  };

  /** Fold the "Repeatable" switch into the built config, only where the
   * event and the task shape allow it (the server rejects it elsewhere). */
  const repeatApplies =
    repeatAllowed === true &&
    repeatEligible({
      type,
      itemMode,
      pbMode: pbChoice === "once" ? "times" : pbChoice,
    });
  /** Fold the per-item partial value into the built config, only on the list
   * modes that read it (the server drops it elsewhere too). */
  const withPartialItemPoints = (input: EventTaskInput): EventTaskInput => {
    if (!partialItemApplies || partialItemPoints == null) return input;
    let cfg: Record<string, unknown> = {};
    if (input.config) {
      try {
        cfg = JSON.parse(input.config) as Record<string, unknown>;
      } catch {
        return input;
      }
    }
    return { ...input, config: JSON.stringify({ ...cfg, partial_item_points: partialItemPoints }) };
  };
  const withRepeat = (input: EventTaskInput): EventTaskInput => {
    if (!repeatApplies || !repeatable) return input;
    let cfg: Record<string, unknown> = {};
    if (input.config) {
      try {
        cfg = JSON.parse(input.config) as Record<string, unknown>;
      } catch {
        return input;
      }
    }
    return {
      ...input,
      config: JSON.stringify({
        ...cfg,
        repeatable: true,
        ...(repeatMax != null ? { max_completions: repeatMax } : {}),
      }),
    };
  };

  const duplicatePetsSwitch = duplicateSwitchApplies && (
    <div className="border-osrs-gold/30 bg-osrs-gold/5 grid gap-1.5 rounded-lg border p-3">
      <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={duplicatePets}
          onChange={(e) => setDuplicatePetsChoice(e.target.checked)}
          disabled={pending}
        />
        <span className="text-osrs-parchment">{t("Duplicate pets count")}</span>
      </label>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {duplicatePets
          ? t("Any pet drop counts, including a duplicate of a pet the player already owns.")
          : t('Only a pet the player didn\'t already own counts. A duplicate (the "funny feeling" message) doesn\'t.')}
      </p>
    </div>
  );

  /** web68a: a pending scoring-affecting edit awaiting the editor's
   * retroactivity choice (shown as an inline prompt over the actions row). */
  const [retroPrompt, setRetroPrompt] = useState<EventTaskInput | null>(null);

  const saveEdit = (input: EventTaskInput, retro?: "recompute" | "keep") => {
    if (!initial) return;
    setRetroPrompt(null);
    startTransition(async () => {
      try {
        const res = await updateEventTask(groupId, eventId, initial.id, {
          label: input.label,
          target: input.target ?? null,
          target_value: input.target_value ?? null,
          points: input.points,
          requires_confirmation: input.requires_confirmation,
          visibility: input.visibility,
          difficulty: input.difficulty ?? null,
          ...(input.tab !== undefined ? { tab: input.tab } : {}),
          // Explicit null clears a list config (e.g. back to single item);
          // the API revalidates the whole goal either way.
          config: input.config ?? null,
          ...(retro ? { retro } : {}),
        });
        if (!res.ok) {
          // Backstop: the server compares post-normalization, so it can
          // demand a choice our textual dirty-check missed.
          if (res.code === "retro_required") {
            setRetroPrompt(input);
            return;
          }
          setError(res.error);
          return;
        }
        onSaved?.({ ...initial, ...input, config: input.config ?? null });
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the task. Please try again.")));
      }
    });
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    const input = withPartialItemPoints(
      withRepeat(withDuplicatePets(withVestigeRings(withProgressNotify(buildInput())))),
    );
    if (onDraftSubmit) {
      onDraftSubmit(input);
      return;
    }
    if (editing) {
      // Live scoring edit → the editor chooses what happens to recorded
      // progress before anything is saved (web68a).
      if (
        liveEvent &&
        !isForwardOnlyTask(type) &&
        taskScoringDirty(
          {
            target: input.target ?? null,
            target_value: input.target_value ?? null,
            points: input.points ?? 0,
            config: input.config ?? null,
          },
          {
            target: initial?.target ?? null,
            target_value: initial?.target_value ?? null,
            points: initial?.points ?? 0,
            config: initial?.config ?? null,
          },
        )
      ) {
        setRetroPrompt(input);
        return;
      }
      saveEdit(input);
      return;
    }
    startTransition(async () => {
      try {
        const res = await addEventTask(groupId, eventId, input);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onSaved?.({
          ...input,
          id: res.id,
          points: input.points ?? 0,
          requires_confirmation: input.requires_confirmation ?? false,
          // The API may demote a public save to private when its
          // requirements duplicate an existing public preset.
          visibility: res.visibility ?? input.visibility ?? "private",
        });
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the task. Please try again.")));
      }
    });
  };

  // `unit` marks the goals measured in millions — gp and xp — which take
  // shorthand ("25m") and show the resolved number back.
  const goalField = (
    labelText: string,
    placeholder: string,
    min = 1,
    max?: number,
    unit?: "gp" | "xp",
  ) => (
    <label className="grid gap-1 text-sm">
      <span className="text-osrs-parchment-dark/80">{labelText}</span>
      {unit ? (
        <GpInput
          min={min}
          max={max}
          emptyAs={0}
          unit={unit}
          value={numericGoal}
          onChange={setNumericGoal}
          placeholder={placeholder}
          className={field}
        />
      ) : (
        <QuantityInput
          min={min}
          max={max}
          emptyAs={0}
          value={numericGoal}
          onChange={setNumericGoal}
          placeholder={placeholder}
          className={field}
        />
      )}
    </label>
  );

  return (
    <form
      onSubmit={onSubmit}
      className="border-osrs-bronze/25 bg-osrs-brown-dark/30 grid gap-3 rounded-lg border p-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-osrs-parchment-dark/80">{t("Task type")}</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as EventTask["type"])}
            disabled={editing}
            className={field}
          >
            {EVENT_TASK_TYPES.filter((tt) => !omitTypes?.includes(tt)).map((tt) => (
              <option key={tt} value={tt}>
                {t(TASK_TYPE_LABELS[tt])}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-osrs-parchment-dark/80">{t("Label (shown to players)")}</span>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={suggestedLabel() || t("e.g. Slay the Wyrm")}
            className={field}
          />
        </label>
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">{t(TASK_TYPE_HELP[type])}</p>

      {/* ── per-type goal fields ─────────────────────────────────────────── */}
      {type === "item_collection" && (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Collection mode")}</span>
              <select
                value={itemMode}
                onChange={(e) => setItemMode(e.target.value as ItemMode)}
                className={field}
              >
                {(Object.keys(ITEM_MODE_LABELS) as ItemMode[]).map((m) => (
                  <option key={m} value={m}>
                    {t(ITEM_MODE_LABELS[m])}
                  </option>
                ))}
              </select>
            </label>
            {itemMode === "single" ? (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("Quantity")}</span>
                <QuantityInput min={1} value={quantity} onChange={setQuantity} className={field} />
              </label>
            ) : itemMode === "point_collection" ? (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("Points goal")}</span>
                <QuantityInput
                  min={1}
                  emptyAs={0}
                  value={pointsGoal}
                  onChange={setPointsGoal}
                  className={field}
                />
              </label>
            ) : itemMode === "any_of" ? (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("How many from the list")}</span>
                <QuantityInput
                  min={1}
                  value={anyOfQty}
                  onChange={setAnyOfQty}
                  className={field}
                  title={t("Total qualifying drops needed — duplicates count (any 2 boaters).")}
                />
              </label>
            ) : itemMode === "any_of_distinct" ? (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("How many different items")}</span>
                <QuantityInput
                  min={1}
                  max={distinctListCount || null}
                  value={anyOfQty}
                  onChange={setAnyOfQty}
                  className={field}
                  title={t("Each item counts once. A repeat of an item the team already has doesn't count.")}
                />
              </label>
            ) : null}
          </div>
          <p className="text-osrs-parchment-dark/50 text-xs">{t(ITEM_MODE_HELP[itemMode])}</p>
          {partialItemApplies && (
            <div className="grid gap-1">
              <label className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("Partial points per item")}</span>
                <input
                  type="number"
                  min={PARTIAL_ITEM_POINTS_MIN}
                  max={PARTIAL_ITEM_POINTS_MAX}
                  step={1}
                  value={partialItemPoints ?? ""}
                  placeholder={t("Share of task points")}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (!raw) {
                      setPartialItemPoints(null);
                      return;
                    }
                    const n = Math.floor(Number(raw));
                    if (Number.isFinite(n)) setPartialItemPoints(n);
                  }}
                  disabled={pending}
                  className={`${field} w-40`}
                />
              </label>
              <p className="text-osrs-parchment-dark/50 text-xs">
                {t("Used when partial points is on in the General tab. A team that doesn't finish gets this many points for each different item it collected, up to the task's points. For a point per item plus a bonus for the full set, set the task's points to the number of items plus the bonus. Leave empty to pay a share of the task's points instead.")}
              </p>
            </div>
          )}
          {itemMode === "groups" ? (
            <GroupListEditor
              groups={groups}
              onChange={setGroups}
              search={searchItems}
              resolve={resolveItems}
              renderEntryExtra={renderSourceRestriction}
              bossImport={bossImport}
              searchPets={searchPets}
            />
          ) : itemMode === "any_path" ? (
            <div className="grid gap-2">
              {paths.map((p, pi) => (
                <div key={pi} className="grid gap-2">
                  {pi > 0 && (
                    <div className="flex items-center gap-3">
                      <span className="bg-osrs-bronze/25 h-px flex-1" />
                      <span className="text-osrs-gold-bright text-xs font-bold uppercase">{t("or")}</span>
                      <span className="bg-osrs-bronze/25 h-px flex-1" />
                    </div>
                  )}
                  <div className="border-osrs-gold/25 bg-osrs-brown-dark/20 grid gap-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <span className="text-osrs-gold-bright/80 self-center text-xs font-semibold uppercase">
                        {t("Path {n}", { n: pi + 1 })}
                      </span>
                      <label className="grid gap-1 text-sm">
                        <span className="text-osrs-parchment-dark/70 text-xs">{t("Counts")}</span>
                        <select
                          value={p.kind}
                          onChange={(e) => {
                            const kind = e.target.value as PathKind;
                            patchPath(pi, {
                              ...emptyPathDraft(kind),
                              label: p.label,
                              // Keep whatever the admin already built in case
                              // they toggle back.
                              ...(kind === "items" && p.groups.length
                                ? { groups: p.groups }
                                : {}),
                              ...(kind === "points" && p.items.length
                                ? { items: p.items }
                                : {}),
                            });
                          }}
                          className={field}
                          disabled={pending}
                        >
                          {(Object.keys(PATH_KIND_LABELS) as PathKind[]).map((k) => (
                            <option key={k} value={k}>
                              {t(PATH_KIND_LABELS[k])}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid grow gap-1 text-sm">
                        <span className="text-osrs-parchment-dark/70 text-xs">
                          {t("Path name (optional, shown to players)")}
                        </span>
                        <input
                          value={p.label}
                          onChange={(e) => patchPath(pi, { label: e.target.value })}
                          placeholder={pi === 0 ? t("e.g. Full set") : t("e.g. 5,000 kills")}
                          maxLength={80}
                          className={field}
                        />
                      </label>
                      {paths.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setPaths((prev) => prev.filter((_, i) => i !== pi))}
                          className="border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-red hover:text-osrs-red rounded border px-2 py-2 text-xs"
                        >
                          {t("Remove path")}
                        </button>
                      )}
                    </div>
                    {p.kind === "items" ? (
                      <GroupListEditor
                        groups={p.groups}
                        onChange={(gs) => patchPath(pi, { groups: gs })}
                        search={searchItems}
                        resolve={resolveItems}
                        renderEntryExtra={renderSourceRestriction}
                        bossImport={bossImport}
                        searchPets={searchPets}
                      />
                    ) : p.kind === "points" ? (
                      <div className="grid gap-2">
                        <label className="grid gap-1 text-sm sm:max-w-56">
                          <span className="text-osrs-parchment-dark/80">{t("Points goal")}</span>
                          <QuantityInput
                            min={1}
                            emptyAs={0}
                            value={p.need}
                            onChange={(need) => patchPath(pi, { need })}
                            className={field}
                            title={t("Weighted point total the team must reach to finish this path.")}
                          />
                        </label>
                        <p className="text-osrs-parchment-dark/50 text-xs">
                          {t("Each item is worth points — the team races to the goal. Weight rare drops higher.")}
                        </p>
                        <ItemNpcPicker
                          kind="item"
                          mode="list"
                          withPoints
                          perDropToggle
                          selected={p.items}
                          onChange={(items) => patchPath(pi, { items })}
                          search={searchItems}
                          resolve={resolveItems}
                          renderEntryExtra={renderSourceRestriction}
                          bossImport={bossImport}
                          searchPets={searchPets}
                        />
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        <label className="grid gap-1 text-sm sm:max-w-56">
                          <span className="text-osrs-parchment-dark/80">
                            {p.kind === "kc" ? t("Kill count") : t("GP goal")}
                          </span>
                          {p.kind === "kc" ? (
                            <QuantityInput
                              value={p.need}
                              onChange={(need) => patchPath(pi, { need })}
                              className={field}
                              title={t("Kills of the listed NPC(s) that complete this path.")}
                            />
                          ) : (
                            <GpInput
                              min={1}
                              value={p.need}
                              onChange={(need) => patchPath(pi, { need })}
                              className={field}
                              title={t("Total GP of qualifying drops that completes this path.")}
                            />
                          )}
                        </label>
                        <ItemNpcPicker
                          kind="npc"
                          mode="list"
                          selected={p.npcs}
                          onChange={(npcs) => patchPath(pi, { npcs })}
                          search={searchNpcs}
                          resolve={resolveNpcs}
                          selectionTitle={p.kind === "kc" ? t("Count kills at") : t("Only drops from")}
                          emptyHint={
                            p.kind === "kc"
                              ? t("Add one or more NPCs — a kill of any of them counts.")
                              : t("Optional — leave empty to count drops from any source.")
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {paths.length < MAX_PATHS && (
                <button
                  type="button"
                  onClick={() => setPaths((prev) => [...prev, emptyPathDraft("items")])}
                  className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright justify-self-start rounded border px-3 py-1.5 text-xs"
                >
                  {t("+ Add path")}
                </button>
              )}
            </div>
          ) : (
            <ItemNpcPicker
              kind="item"
              mode={itemMode === "single" ? "single" : "list"}
              withPoints={itemMode === "point_collection"}
              // Distinct-item modes count each item once already.
              perDropToggle={!["all_of", "assembly", "any_of_distinct"].includes(itemMode)}
              selected={itemMode === "single" ? singleItem : listItems}
              onChange={itemMode === "single" ? setSingleItem : setListItems}
              search={searchItems}
              resolve={resolveItems}
              renderEntryExtra={renderSourceRestriction}
              bossImport={bossImport}
              searchPets={searchPets}
            />
          )}
          {listsVestige && listsGoldRing && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("Gold ring is on this list, so a ring from a DT2 boss counts as a Gold ring here, not as a vestige.")}
            </p>
          )}
          {ringSwitchApplies && (
            <div className="border-osrs-gold/30 bg-osrs-gold/5 grid gap-1.5 rounded-lg border p-3">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={vestigeRings}
                  onChange={(e) => setVestigeRings(e.target.checked)}
                  disabled={pending}
                />
                <ItemDbIcon itemId={GOLD_RING_ITEM_ID} size={18} />
                <span className="text-osrs-parchment">{t("Gold rings count as vestiges")}</span>
              </label>
              <p className="text-osrs-parchment-dark/60 text-xs">
                {t("DT2 bosses drop a Gold ring, then two, on the rolls before a vestige.")}{" "}
                {vestigeRings
                  ? t("While this is on, a ring from the vestige's boss counts as the vestige. A player's rings and the vestige they lead to count once.")
                  : t("Only the vestige itself counts here. Rings can still score in a task of their own.")}
              </p>
              {vestigeRings && goldRingTaskElsewhere && (
                <p className="text-osrs-gold-bright text-xs">
                  {t(
                    "Another task in this event scores Gold rings, so one ring from these bosses currently counts for both. Turn this off if the ring should only count there.",
                  )}
                </p>
              )}
            </div>
          )}
          {duplicatePetsSwitch}
        </div>
      )}

      {(type === "kc_target" || type === "pb_target") && (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {type === "kc_target" ? (
              goalField(t("Kill count"), t("e.g. 50"))
            ) : (
              <>
                <label className="grid gap-1 text-sm">
                  <span className="text-osrs-parchment-dark/80">{t("Time limit (mm:ss or h:mm:ss)")}</span>
                  <input
                    value={timeText}
                    onChange={(e) => setTimeText(e.target.value)}
                    placeholder={t("e.g. 1:10")}
                    className={field}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-osrs-parchment-dark/80">{t("The time must be…")}</span>
                  <select
                    value={pbChoice}
                    onChange={(e) => setPbChoice(e.target.value as PbChoice)}
                    className={field}
                    disabled={pending}
                  >
                    {(Object.keys(PB_CHOICE_LABELS) as PbChoice[]).map((c) => (
                      <option key={c} value={c}>
                        {t(PB_CHOICE_LABELS[c])}
                      </option>
                    ))}
                  </select>
                </label>
                {(pbChoice === "times" || pbChoice === "unique_players") && (
                  <label className="grid gap-1 text-sm">
                    <span className="text-osrs-parchment-dark/80">
                      {pbChoice === "times" ? t("Times to beat it") : t("Unique players needed")}
                    </span>
                    <QuantityInput
                      value={pbNeed}
                      onChange={setPbNeed}
                      className={field}
                      title={t(PB_CHOICE_HELP[pbChoice])}
                    />
                  </label>
                )}
              </>
            )}
          </div>
          {type === "pb_target" && (
            <p className="text-osrs-parchment-dark/50 text-xs">{t(PB_CHOICE_HELP[pbChoice])}</p>
          )}
          <ItemNpcPicker
            kind="npc"
            mode={type === "kc_target" ? "list" : "single"}
            selected={npcSel}
            onChange={setNpcSel}
            search={searchNpcs}
            resolve={resolveNpcs}
            selectionTitle={type === "kc_target" ? t("Target NPC(s)") : t("Target NPC")}
            emptyHint={
              type === "kc_target"
                ? t("Add one or more NPCs — a kill of any of them counts toward the goal.")
                : undefined
            }
          />
        </div>
      )}

      {(type === "xp_target" || type === "skill_target") && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Skill")}</span>
            <select value={skill} onChange={(e) => setSkill(e.target.value)} className={field}>
              {OSRS_SKILLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {type === "xp_target"
            ? goalField(t("XP to gain"), t("e.g. 1m"), 1, undefined, "xp")
            : goalField(t("Target level"), t("e.g. 99"), 2, 99)}
        </div>
      )}

      {type === "loot_value" && (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {goalField(t("GP to earn"), t("e.g. 25m"), 1, undefined, "gp")}
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Minimum drop value (optional)")}</span>
              <GpInput
                min={1}
                emptyAs={0}
                value={minDropValue}
                onChange={setMinDropValue}
                placeholder={t("e.g. 100k")}
                className={field}
              />
              <span className="text-osrs-parchment-dark/50 text-xs">
                {minDropValue > 0
                  ? minDropStrict
                    ? t("Drops under {value} GP are ignored completely.", { value: minDropValue.toLocaleString() })
                    : t("Drops under {value} GP still count toward the total, but skip admin review.", {
                        value: minDropValue.toLocaleString(),
                      })
                  : t("Leave empty to treat every drop the same — bones and ashes included.")}
              </span>
            </label>
          </div>
          {minDropValue > 0 && (
            <label className="text-osrs-parchment-dark/80 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={minDropStrict}
                onChange={(e) => setMinDropStrict(e.target.checked)}
              />
              {t("Don't count drops under the minimum at all")}
            </label>
          )}
          <div className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">
              {t("Only count drops from (optional)")}
            </span>
            <ItemNpcPicker
              kind="npc"
              mode="list"
              selected={sourceNpcs}
              onChange={setSourceNpcs}
              search={searchNpcs}
              resolve={resolveNpcs}
              selectionTitle={t("Counting drops from")}
              emptyHint={t("Leave empty to count drops from anywhere.")}
            />
          </div>
        </div>
      )}

      {type === "ca_target" && (
        <div className="grid gap-3">
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t(
              "A combat achievement submission carries only its name and tier — no boss. Pick the bosses and the exact achievements are resolved when you save, so what counts can never drift from what you chose.",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Add a boss")}</span>
              <input
                type="text"
                list="ca-monster-options"
                value={caQuery}
                placeholder="Zulrah, Chambers of Xeric…"
                onChange={(e) => {
                  const next = e.target.value;
                  const match = caCatalog.monsters.find((m) => m.name === next);
                  if (match) {
                    if (!caMonsters.includes(match.name)) {
                      setCaMonsters([...caMonsters, match.name]);
                    }
                    setCaQuery("");
                  } else {
                    setCaQuery(next);
                  }
                }}
                className={field}
              />
              <datalist id="ca-monster-options">
                {caCatalog.monsters
                  .filter((m) => !caMonsters.includes(m.name))
                  .map((m) => (
                    <option key={m.name} value={m.name}>
                      {t.plural(m.total, "{count} achievement", "{count} achievements")}
                    </option>
                  ))}
              </datalist>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Achievements to complete")}</span>
              <QuantityInput min={1} value={caCount} onChange={setCaCount} />
            </label>
          </div>
          {caMonsters.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {caMonsters.map((name) => (
                <li
                  key={name}
                  className="border-osrs-bronze/40 bg-osrs-brown-dark/50 flex items-center gap-1.5 rounded border px-2 py-1 text-xs"
                >
                  <span className="text-osrs-parchment">{name}</span>
                  <button
                    type="button"
                    onClick={() => setCaMonsters(caMonsters.filter((n) => n !== name))}
                    className="text-osrs-parchment-dark/60 hover:text-osrs-red"
                    aria-label={t("Remove {name}", { name })}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Tiers (all if none picked)")}</span>
            <div className="flex flex-wrap gap-1.5">
              {caCatalog.tiers.map((tier) => {
                const on = caTiers.includes(tier);
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() =>
                      setCaTiers(on ? caTiers.filter((t) => t !== tier) : [...caTiers, tier])
                    }
                    className={`rounded border px-2.5 py-1 text-xs ${
                      on
                        ? "border-osrs-gold bg-osrs-brown-dark text-osrs-gold"
                        : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-gold/60"
                    }`}
                  >
                    {tier}
                  </button>
                );
              })}
            </div>
          </div>
          {caMonsters.length > 0 && (
            <p
              className={`text-xs ${
                caMatchCount > 0 ? "text-osrs-parchment-dark/60" : "text-osrs-red"
              }`}
            >
              {caMatchCount > 0
                ? t.plural(
                    caMatchCount,
                    "{count} achievement counts toward this task.",
                    "{count} achievements count toward this task.",
                  )
                : t("Nothing matches that boss and tier combination.")}
            </p>
          )}
        </div>
      )}

      {type === "pet_collection" && (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Pet requirement")}</span>
              <select
                value={petMode}
                onChange={(e) => setPetMode(e.target.value as PetMode)}
                className={field}
              >
                {(Object.keys(PET_MODE_LABELS) as PetMode[]).map((m) => (
                  <option key={m} value={m}>
                    {t(PET_MODE_LABELS[m])}
                  </option>
                ))}
              </select>
            </label>
            {petMode !== "specific" && (
              <label className="grid gap-1 text-sm">
                <span className="text-osrs-parchment-dark/80">{t("Number of pets")}</span>
                <QuantityInput
                  min={1}
                  value={petCount}
                  onChange={setPetCount}
                  className={field}
                  title={t("How many qualifying pets the team must obtain (default 1).")}
                />
              </label>
            )}
          </div>
          <p className="text-osrs-parchment-dark/50 text-xs">{t(PET_MODE_HELP[petMode])}</p>
          {petMode === "specific" ? (
            <ItemNpcPicker
              kind="item"
              mode="single"
              selected={petItem}
              onChange={setPetItem}
              search={searchPets}
              resolve={resolveItems}
              selectionTitle={t("Pet")}
            />
          ) : petMode === "category" ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-2">
                {PET_CATEGORY_KEYS.map((key) => {
                  const on = petCategories.includes(key);
                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => togglePetCategory(key)}
                      aria-pressed={on}
                      className={`rounded border px-3 py-1.5 text-sm ${
                        on
                          ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                          : "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold"
                      }`}
                    >
                      {t(PET_CATEGORY_LABELS[key] ?? key)}
                    </button>
                  );
                })}
              </div>
              {petCategories.length > 0 &&
                petCatalog &&
                (() => {
                  const included = petsForCategories(petCategories);
                  return (
                    <div className="border-osrs-bronze/30 grid gap-2 rounded border p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-osrs-parchment-dark/60 text-xs">
                          {t(
                            "{count} pets currently count — new pets released into these categories count automatically.",
                            { count: included.length },
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={customizePetList}
                          disabled={pending}
                          className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-2.5 py-1 text-xs"
                          title={t("Copy these pets into an editable list — remove some or add extras.")}
                        >
                          {t("Customize this list…")}
                        </button>
                      </div>
                      <ul className="flex flex-wrap gap-1.5">
                        {included.map((p) => (
                          <li
                            key={p.name}
                            className="border-osrs-bronze/30 text-osrs-parchment-dark/80 flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs"
                          >
                            <ItemDbIcon itemId={p.id} size={16} />
                            {p.name}
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })()}
            </div>
          ) : petMode === "custom" ? (
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-osrs-parchment-dark/60 text-xs">{t("Add a preset:")}</span>
                {PET_CATEGORY_KEYS.map((key) => (
                  <button
                    type="button"
                    key={key}
                    onClick={() => addPetPreset(key)}
                    disabled={pending || !petCatalog}
                    className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold rounded border px-2.5 py-1 text-xs disabled:opacity-50"
                    title={t("Add every {category} to the list (already-listed pets are skipped).", {
                      category: (PET_CATEGORY_LABELS[key] ? t(PET_CATEGORY_LABELS[key]) : key).toLowerCase(),
                    })}
                  >
                    + {PET_CATEGORY_LABELS[key] ? t(PET_CATEGORY_LABELS[key]) : key}
                  </button>
                ))}
                {petList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPetList([])}
                    disabled={pending}
                    className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs underline"
                  >
                    {t("Clear list")}
                  </button>
                )}
              </div>
              <ItemNpcPicker
                kind="item"
                mode="list"
                selected={petList}
                onChange={setPetList}
                search={searchPets}
                resolve={resolveItems}
                disabled={pending}
                selectionTitle={t("Pets that count")}
                emptyHint={t("Add a category preset above, or search for individual pets.")}
              />
            </div>
          ) : null}
          {duplicatePetsSwitch}
        </div>
      )}

      {(type === "ehp_target" || type === "ehb_target") &&
        goalField(type === "ehp_target" ? t("Target EHP") : t("Target EHB"), t("e.g. 25"))}

      {type === "slayer_target" && (
        <div className="grid gap-3">
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t(
              "Counted from the plugin's slayer task completions. Turael, Aya and Spria reset the streak and are how players skip tasks, so they don't count unless you say so.",
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Tasks to complete")}</span>
              <QuantityInput min={1} value={slayerCount} onChange={setSlayerCount} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Which masters count")}</span>
              <select
                value={slayerMasterMode}
                onChange={(e) => {
                  setSlayerMasterMode(e.target.value as SlayerMasterMode);
                  setSlayerMasters([]);
                }}
                className={field}
              >
                <option value="default">{t("Any master except Turael, Aya and Spria")}</option>
                <option value="only">{t("Only the masters I pick")}</option>
                <option value="exclude">{t("Any master except the ones I pick")}</option>
                <option value="all">{t("Every master, Turael, Aya and Spria included")}</option>
              </select>
            </label>
          </div>
          {(slayerMasterMode === "only" || slayerMasterMode === "exclude") && (
            <div className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">
                {slayerMasterMode === "only" ? t("Masters that count") : t("Masters that don't count")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {slayerCatalog.masters.map((m) => {
                  const on = slayerMasters.includes(m.id);
                  const caption = m.aliases.length ? `${m.name} / ${m.aliases.join(" / ")}` : m.name;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setSlayerMasters(
                          on ? slayerMasters.filter((id) => id !== m.id) : [...slayerMasters, m.id],
                        )
                      }
                      className={`rounded border px-2.5 py-1 text-xs ${
                        on
                          ? "border-osrs-gold bg-osrs-brown-dark text-osrs-gold"
                          : "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-gold/60"
                      }`}
                    >
                      {caption}
                    </button>
                  );
                })}
                {slayerCatalog.masters.length === 0 && (
                  <span className="text-osrs-parchment-dark/50 text-xs">{t("Loading masters…")}</span>
                )}
              </div>
            </div>
          )}
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">
              Specific assignments (optional — any assignment counts if none picked)
            </span>
            <input
              type="text"
              list="slayer-task-options"
              value={slayerTaskQuery}
              placeholder="Abyssal demons, Cave kraken…"
              onChange={(e) => {
                const next = e.target.value;
                const match = slayerCatalog.tasks.find((t) => t === next);
                if (match) {
                  if (!slayerTasks.includes(match)) setSlayerTasks([...slayerTasks, match]);
                  setSlayerTaskQuery("");
                } else {
                  setSlayerTaskQuery(next);
                }
              }}
              className={field}
            />
            <datalist id="slayer-task-options">
              {slayerCatalog.tasks
                .filter((t) => !slayerTasks.includes(t))
                .map((t) => (
                  <option key={t} value={t} />
                ))}
            </datalist>
          </label>
          {slayerTasks.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {slayerTasks.map((name) => (
                <li
                  key={name}
                  className="border-osrs-bronze/40 bg-osrs-brown-dark/50 flex items-center gap-1.5 rounded border px-2 py-1 text-xs"
                >
                  <span className="text-osrs-parchment">{name}</span>
                  <button
                    type="button"
                    onClick={() => setSlayerTasks(slayerTasks.filter((n) => n !== name))}
                    className="text-osrs-parchment-dark/60 hover:text-osrs-red"
                    aria-label={t("Remove {name}", { name })}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={slayerBossOnly}
              onChange={(e) => setSlayerBossOnly(e.target.checked)}
            />
            {t("Boss tasks only")}
          </label>
        </div>
      )}
      {type === "custom" && (
        <label className="grid gap-1 text-sm">
          <span className="text-osrs-parchment-dark/80">{t("Goal description (optional)")}</span>
          <input
            value={customTarget}
            onChange={(e) => setCustomTarget(e.target.value)}
            placeholder={t("e.g. Win a clan fight")}
            className={field}
          />
        </label>
      )}

      {type === "loot_sweep" && (
        <div className="grid gap-3">
          <LootSweepEditor
            value={lootSweep}
            onChange={setLootSweep}
            searchItems={searchItems}
            searchNpcs={searchNpcs}
            uploadImage={
              groupId != null
                ? (form) => uploadLootSweepImage(groupId, eventId, form)
                : undefined
            }
            disabled={pending}
          />
          {duplicatePetsSwitch}
        </div>
      )}

      {repeatApplies && (
        <div className="border-osrs-gold/30 bg-osrs-gold/5 grid gap-1.5 rounded-lg border p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={repeatable}
              onChange={(e) => setRepeatable(e.target.checked)}
              disabled={pending}
            />
            <span className="text-osrs-parchment">{t("Repeatable")}</span>
          </label>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {repeatable
              ? t(
                  "Teams can finish this task again and again. Every time progress reaches the goal again, it counts as another completion and pays the points again.",
                )
              : t("Teams finish this task once. Turn this on to let them keep completing it for more points.")}
          </p>
          {repeatable && (
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-osrs-parchment-dark/80">{t("Most times per team")}</span>
              <input
                type="number"
                min={REPEAT_MAX_MIN}
                max={REPEAT_MAX_MAX}
                step={1}
                value={repeatMax ?? ""}
                placeholder={t("No limit")}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) {
                    setRepeatMax(null);
                    return;
                  }
                  const n = Math.floor(Number(raw));
                  if (Number.isFinite(n)) setRepeatMax(n);
                }}
                disabled={pending}
                className={`${field} w-28`}
              />
              <span className="text-osrs-parchment-dark/50 text-xs">{t("Leave empty for no limit.")}</span>
            </label>
          )}
        </div>
      )}

      {/* ── points / review / sharing / submit ───────────────────────────── */}
      <div className="flex flex-wrap items-end gap-3">
        {/* Loot Sweep scores from its per-item config, not a flat task award. */}
        {type !== "loot_sweep" && (
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Points")}</span>
            <QuantityInput min={0} value={points} onChange={setPoints} className={`${field} w-24`} />
          </label>
        )}
        {taskTabs && taskTabs.length > 0 && (
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Tab")}</span>
            <select
              value={taskTab ?? ""}
              onChange={(e) => setTaskTab(e.target.value || null)}
              className={field}
              title={t("Which tab this task is listed under on the event page")}
            >
              <option value="">{t("— Other —")}</option>
              {taskTabs.map((tab) => (
                <option key={tab.key} value={tab.key}>
                  {tab.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {!hideDifficulty && (
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Difficulty")}</span>
            <select
              value={difficulty ?? ""}
              onChange={(e) =>
                setDifficulty((e.target.value || null) as typeof difficulty)
              }
              className={field}
              title={t("Board-game tier: difficulty tiles roll random tasks from this tier's pool")}
            >
              <option value="">{t("— none —")}</option>
              {EVENT_TASK_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {t(TASK_DIFFICULTY_LABELS[d])}
                </option>
              ))}
            </select>
          </label>
        )}
        {/* Sweep tiles announce via their own sweep messages, never task progress. */}
        {type !== "loot_sweep" && (
          <label className="grid gap-1 text-sm">
            <span className="text-osrs-parchment-dark/80">{t("Progress notifications")}</span>
            <select
              value={progressNotify}
              onChange={(e) =>
                setProgressNotify(e.target.value as typeof progressNotify)
              }
              className={field}
              title={t("How often teammates hear about progress on THIS task — in Discord and in-game. Default: milestones in-game; Discord follows the event's Progress update frequency.")}
            >
              <option value="">{t("Default — milestones in-game, event setting for Discord")}</option>
              <option value="all">{t("Every update")}</option>
              <option value="milestones">{t("Milestones only (25/50/75%)")}</option>
              <option value="off">{t("Off — completion only")}</option>
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          <span className="text-osrs-parchment-dark/80">{t("Task library")}</span>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as "public" | "private")}
            className={field}
            title={t("Every task is saved to the reusable task library — choose who can find it there")}
          >
            <option value="private">{t("Private — save for this clan only")}</option>
            <option value="public">{t("Public — share it so any clan can reuse it")}</option>
          </select>
        </label>
        <label className="text-osrs-parchment-dark/80 mb-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={requiresReview}
            onChange={(e) => setRequiresReview(e.target.checked)}
          />
          {t("Completions require admin review")}
        </label>
        <div className="ml-auto flex items-center gap-2">
          {validate() !== null && (
            <span className="text-osrs-parchment-dark/50 text-xs">{validate()}</span>
          )}
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-osrs-parchment-dark/80 hover:text-osrs-parchment rounded px-3 py-2 text-sm"
            >
              {t("Cancel")}
            </button>
          )}
          <Button
            type="submit"
            variant="secondary"
            disabled={pending || validate() !== null}
            title={validate() ?? undefined}
          >
            {submitLabel ?? (editing ? t("Save task") : t("Add task"))}
          </Button>
        </div>
      </div>
      {/* web68a: live scoring edit — the editor decides what happens to the
          progress teams have already recorded before the save goes through. */}
      {retroPrompt && (
        <div className="border-osrs-gold/40 bg-osrs-gold/5 rounded border p-3 text-sm">
          <p className="text-osrs-parchment/90 font-medium">
            {t("This event is live and the change affects scoring.")}
          </p>
          <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
            {rich(
              t,
              "<b>Re-score</b> recomputes every team's progress against the new goal — completions and points can be awarded <em>and</em> taken away right now.",
              { b: (c) => <strong>{c}</strong>, em: (c) => <em>{c}</em> },
            )}{" "}
            {rich(
              t,
              "<b>Keep</b> leaves recorded progress and points as they stand and applies the change going forward (item-list progress may still adjust when the next submission arrives).",
              { b: (c) => <strong>{c}</strong> },
            )}
          </p>
          {ringSwitchApplies &&
            vestigeRingsCount({ config: retroPrompt.config ?? null }) !== initialVestigeRings && (
              <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
                {initialVestigeRings
                  ? t("Re-score also takes back the vestige credit Gold rings have already given on this task.")
                  : t(
                      "Re-score gives back ring credit that an earlier re-score took away. Rings that dropped while this was off can't be counted.",
                    )}
              </p>
            )}
          {duplicateSwitchApplies &&
            initialDuplicatePets !== null &&
            duplicatePetsCount({ type, config: retroPrompt.config ?? null }) !==
              initialDuplicatePets && (
              <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
                {initialDuplicatePets
                  ? t("Re-score also takes back the credit duplicate pets have already given on this task.")
                  : t(
                      "Re-score gives back duplicate-pet credit that an earlier re-score took away. Duplicates that dropped while this was off weren't recorded, so award those by hand.",
                    )}
              </p>
            )}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveEdit(retroPrompt, "recompute")}
              disabled={pending}
              className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {t("Re-score existing progress")}
            </button>
            <button
              type="button"
              onClick={() => saveEdit(retroPrompt, "keep")}
              disabled={pending}
              className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
            >
              {t("Keep progress, apply going forward")}
            </button>
            <button
              type="button"
              onClick={() => setRetroPrompt(null)}
              disabled={pending}
              className="text-osrs-parchment-dark/70 hover:text-osrs-parchment rounded px-2 py-1.5 text-xs"
            >
              {t("Cancel")}
            </button>
          </div>
        </div>
      )}
      {error && <Alert variant="error">{error}</Alert>}
    </form>
  );
}
