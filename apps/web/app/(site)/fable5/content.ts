/**
 * Game content for /fable5, typed.
 *
 * `catalog.json` is the hand-written source of truth: every boss on the stage,
 * the forms it appears in, and everything it is hunted for. The exporter on the
 * dev box resolves those names against the game cache, writes the models (which
 * are then uploaded to the image bucket), and records the ids it found in
 * `catalog.generated.json`. This module joins the two.
 */
import catalog from "./catalog.json";
import generated from "./catalog.generated.json";

/**
 * Where the models are served from: the site's own `/models3d` route, which
 * relays them from the image bucket (app/models3d). `v1` is the export they
 * came from; a new export is uploaded under a new version and this bumped, so
 * a model URL never changes meaning and can be cached forever.
 */
export const ASSET_VERSION = "v1";
export const ASSET_BASE = `/models3d/${ASSET_VERSION}`;

export type ItemRef = {
  slug: string;
  /** Model file under the asset base, without extension. */
  file: string;
  /**
   * The model is a creature, not an object: a pet is shown as the follower NPC
   * it is in the game world (standing, animated), not as its inventory item.
   */
  creature?: boolean;
  /** Display name ("Scythe of vitur"; the cache's "(uncharged)" is dropped). */
  name: string;
  itemId: number;
  pet?: boolean;
};

export type BossForm = {
  /** File name under `bosses/`. */
  slug: string;
  name: string;
  combat: number;
  /** The id and name the site tracks this form's loot under. */
  site: { id: number; name: string };
};

export type BossInfo = {
  /** The first form's slug; identifies the boss. */
  slug: string;
  /** Heading: the raid's name where the boss is a raid's last encounter. */
  title: string;
  /** Where the fight happens. */
  lair: string;
  /** Colour of the rim light, embers and summoning circle. */
  accent: string;
  /** The boss itself, then any variants it is also fought as. */
  forms: BossForm[];
  /** What it is hunted for, most wanted first; the pet is last. */
  drops: ItemRef[];
};

type RawForm = { slug: string; name: string; npc?: number; site?: { id: number; name: string } };
type RawBoss = RawForm & {
  title?: string;
  lair: string;
  accent: string;
  forms?: RawForm[];
  drops: string[];
  pet?: string;
};

const items = generated.items as Record<string, { id: number; slug: string; pet?: string }>;
const bossStats = generated.bosses as Record<string, { combat: number }>;

const displayName = (name: string) => name.replace(/ \((uncharged|full)\)$/i, "");

function itemRef(name: string, pet = false): ItemRef | null {
  const hit = items[name];
  if (!hit) return null;
  return {
    slug: hit.slug,
    file: hit.pet ?? `items/${hit.slug}`,
    ...(hit.pet ? { creature: true } : {}),
    name: displayName(name),
    itemId: hit.id,
    ...(pet ? { pet: true } : {}),
  };
}

function form(raw: RawForm): BossForm | null {
  const stats = bossStats[raw.slug];
  if (!stats) return null; // the export did not produce this model
  return {
    slug: raw.slug,
    name: raw.name,
    combat: stats.combat,
    site: raw.site ?? { id: raw.npc ?? 0, name: raw.name },
  };
}

export const BOSSES: BossInfo[] = (catalog.bosses as RawBoss[]).flatMap((raw) => {
  const forms = [raw, ...(raw.forms ?? [])].map(form).filter((f): f is BossForm => f !== null);
  if (forms.length === 0) return [];
  const drops = raw.drops.map((n) => itemRef(n)).filter((d): d is ItemRef => d !== null);
  const pet = raw.pet ? itemRef(raw.pet, true) : null;
  return [
    {
      slug: raw.slug,
      title: raw.title ?? raw.name,
      lair: raw.lair,
      accent: raw.accent,
      forms,
      drops: pet ? [...drops, pet] : drops,
    },
  ];
});

const normalise = (name: string) =>
  name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const BOSS_BY_ID = new Map<number, BossInfo>();
const BOSS_BY_NAME = new Map<string, BossInfo>();
for (const boss of BOSSES) {
  BOSS_BY_NAME.set(normalise(boss.title), boss);
  for (const f of boss.forms) {
    BOSS_BY_ID.set(f.site.id, boss);
    BOSS_BY_NAME.set(normalise(f.name), boss);
    BOSS_BY_NAME.set(normalise(f.site.name), boss);
  }
}

/** The staged boss a live `npc_id` / name refers to, if we have one. */
export function findBoss(npcId: number, name: string): BossInfo | null {
  return BOSS_BY_ID.get(npcId) ?? BOSS_BY_NAME.get(normalise(name)) ?? null;
}

const ITEM_BY_ID = new Map<number, ItemRef>();
const ITEM_BY_NAME = new Map<string, ItemRef>();
for (const name of Object.keys(items)) {
  const ref = itemRef(name)!;
  ITEM_BY_ID.set(ref.itemId, ref);
  ITEM_BY_NAME.set(normalise(name), ref);
  ITEM_BY_NAME.set(normalise(ref.name), ref);
}

/** The modelled item a live drop refers to, if we have one. */
export function findItem(itemId: number | null, name: string): ItemRef | null {
  return (itemId !== null ? ITEM_BY_ID.get(itemId) : undefined) ?? ITEM_BY_NAME.get(normalise(name)) ?? null;
}

export type ArmouryPick = ItemRef & {
  /** Where it comes from. */
  source: string;
};

/** The armoury's standing collection, shown wherever live drops do not fill it. */
export const ARMOURY: ArmouryPick[] = (catalog.armoury as { name: string; source: string }[]).flatMap((pick) => {
  const ref = itemRef(pick.name);
  return ref ? [{ ...ref, source: pick.source }] : [];
});
