import {
  LootRushRulesSchema,
  type LootRushBoard,
  type LootRushRules,
} from "@droptracker/api-types";

/** An NPC picked in the rules editor (the picker's entry shape). */
type SourceEntry = { name: string; id?: number | null };

/** Keep exact integer GP, even above Number.MAX_SAFE_INTEGER. */
export function displayGp(gp: string) {
  return BigInt(gp).toLocaleString("en-US") + " GP";
}

export function sourceNames(
  sources: LootRushBoard["rules"]["sources"],
  bosses: { npc_id: number; name: string }[],
) {
  if (sources.mode === "all") return [];
  const names = new Map(bosses.map((b) => [b.npc_id, b.name]));
  return [...new Set(sources.npc_ids.map((id) => names.get(id) ?? `NPC #${id}`))];
}

/** The editable state of a Loot Rush's rules (the wizard's Loot Rush step). */
export type LootRushDraft = {
  ranking: LootRushRules["ranking"];
  credit: LootRushRules["credit"];
  competitors: LootRushRules["competitors"];
  all: boolean;
  selected: SourceEntry[];
};

export const DEFAULT_LOOT_RUSH_DRAFT: LootRushDraft = {
  ranking: "total_gp",
  credit: "full_value",
  competitors: "individual",
  all: true,
  selected: [],
};

/** Saved rules -> editor state. Variant NPC IDs that share a name collapse
 * into one entry; the backend expands a name to all its variants again. */
export function lootRushDraftFrom(
  config: LootRushRules | null,
  npcNames: Record<string, string> = {},
): LootRushDraft {
  if (!config) return DEFAULT_LOOT_RUSH_DRAFT;
  const byName = new Map<string, number>();
  if (config.sources.mode === "selected") {
    for (const id of [...config.sources.npc_ids].sort((a, b) => a - b)) {
      const name = npcNames[String(id)] ?? `NPC #${id}`;
      if (!byName.has(name)) byName.set(name, id);
    }
  }
  return {
    ranking: config.ranking,
    credit: config.credit,
    competitors: config.competitors,
    all: config.sources.mode === "all",
    selected: [...byName].map(([name, id]) => ({ name, id })),
  };
}

export function lootRushRulesFrom(draft: LootRushDraft) {
  return LootRushRulesSchema.safeParse({
    version: 1,
    ranking: draft.ranking,
    credit: draft.credit,
    competitors: draft.competitors,
    sources: draft.all
      ? { mode: "all" }
      : { mode: "selected", npc_ids: draft.selected.map((p) => p.id) },
  });
}
