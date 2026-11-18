/**
 * Which 3D model, if any, stands for a given NPC or item anywhere on the site.
 *
 * Two sources: the homepage's catalogue (bosses with their variants, accent and
 * hunted-for items, including raids the site tracks under an invented id), and
 * the site-wide export, one model per NPC and item that has tracked loot, filed
 * under the site's own id (`npc/<id>.dtm`, `item/<id>.dtm`).
 *
 * Server-only: `site-models.json` lists thousands of ids and must not reach a
 * client bundle. Resolve here and hand the client the few strings it needs.
 */
import "server-only";
import { BOSSES, findBoss, findItem, type BossInfo, type ItemRef } from "./content";
import site from "./site-models.json";
import type { StageSpec } from "./stage";

const NPC_IDS = new Set<number>(site.npcs as number[]);
const ITEM_IDS = new Set<number>(site.items as number[]);
const PET_IDS = new Set<number>((site as { pets?: number[] }).pets ?? []);

const DEFAULT_ACCENT = "#ffb83f";

export type NpcStage = {
  spec: StageSpec;
  /** Present for catalogued bosses: what it is hunted for, the pet last. */
  boss: BossInfo | null;
  /** Names of the forms in `spec.forms`, in order. */
  formNames: string[];
};

/** The stage for an NPC page, or null when we have no model for it. */
export function npcStage(npcId: number, name: string): NpcStage | null {
  const boss = findBoss(npcId, name);
  if (boss) {
    // Open on the form this page is about (Phosani's page opens on Phosani's).
    const mine = boss.forms.findIndex((f) => f.site.id === npcId);
    const forms = mine > 0 ? [boss.forms[mine]!, ...boss.forms.filter((_, i) => i !== mine)] : boss.forms;
    return {
      spec: {
        key: `${boss.slug}:${npcId}`,
        forms: forms.map((f) => `bosses/${f.slug}`),
        loot: boss.drops.map((d) => d.file),
        accent: boss.accent,
      },
      boss,
      formNames: forms.map((f) => f.name),
    };
  }
  if (!NPC_IDS.has(npcId)) return null;
  return {
    spec: { key: `npc:${npcId}`, forms: [`npc/${npcId}`], loot: [], accent: DEFAULT_ACCENT },
    boss: null,
    formNames: [name],
  };
}

export type ItemModel = {
  /** Model file under the asset base, without extension. */
  file: string;
  /** A pet: drawn as the follower NPC it is in game, not as an object. */
  creature: boolean;
};

/** The model for an item, or null. A pet item resolves to its follower NPC. */
export function itemModel(itemId: number, name: string): ItemModel | null {
  const known = findItem(itemId, name);
  if (known?.creature) return { file: known.file, creature: true };
  if (PET_IDS.has(itemId)) return { file: `itempet/${itemId}`, creature: true };
  if (known) return { file: known.file, creature: false };
  return ITEM_IDS.has(itemId) ? { file: `item/${itemId}`, creature: false } : null;
}

/** Catalogued bosses hunted for this item. */
export function itemBosses(itemId: number): { boss: BossInfo; drop: ItemRef }[] {
  return BOSSES.flatMap((boss) => {
    const drop = boss.drops.find((d) => d.itemId === itemId);
    return drop ? [{ boss, drop }] : [];
  });
}
