import type { LootRushBoard } from "@droptracker/api-types";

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
