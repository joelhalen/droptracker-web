/**
 * A clan's own edit of its Wrapped (disc services/wrapped_design.py): page
 * order, hidden pages, its own words, entries swapped out, custom pages and
 * the soundtrack.
 *
 * The stored story is never changed. `applyDesign` overlays the design when
 * the story is drawn, so the designer's preview, the public story and the
 * video capture all show the same thing. Every edit below returns a new
 * design (the designer's "discard" is just the saved copy).
 */
import { z } from "zod";
import { formatGp } from "./format";
import { dayLabel, GroupWrappedSchema, itemIcon, npcIcon, WrappedMediaSchema, type GroupWrapped, type WrappedSlide } from "./wrapped";

export const CUSTOM_MAX = 3;
export const TEXT_LIMITS = { kicker: 40, note: 160 } as const;
export const CUSTOM_LIMITS = { title: 60, body: 400, highlight: 30 } as const;
export const NO_MUSIC = "none";

const PageText = z.object({ kicker: z.string().optional(), note: z.string().optional() });
const CustomPage = z.object({ title: z.string(), body: z.string(), highlight: z.string() });

export const WrappedDesignSchema = z.object({
  version: z.number().optional(),
  order: z.array(z.string()).default([]),
  hidden: z.array(z.string()).default([]),
  text: z.record(z.string(), PageText).default({}),
  custom: z.record(z.string(), CustomPage).default({}),
  exclude: z.record(z.string(), z.array(z.string())).default({}),
  music: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  updated_by: z.number().nullable().optional(),
});
export type WrappedDesign = z.infer<typeof WrappedDesignSchema>;
export type PageCopy = z.infer<typeof PageText>;
export type CustomPageContent = z.infer<typeof CustomPage>;

export const TrackSchema = z.object({ slug: z.string(), name: z.string(), mood: z.string(), url: z.string().nullable() });
export type Track = z.infer<typeof TrackSchema>;

export function emptyDesign(): WrappedDesign {
  return { order: [], hidden: [], text: {}, custom: {}, exclude: {}, music: null };
}

// --------------------------------------------------------------------------
// Pages
// --------------------------------------------------------------------------

export const FIXED_FIRST = "intro";
export const FIXED_LAST = "summary";

export function pageId(s: { kind: string; index?: number; id?: string }): string {
  if (s.kind === "event") return `event:${s.index ?? 0}`;
  if (s.kind === "custom" && s.id) return s.id;
  return s.kind;
}

export function slideFor(id: string): WrappedSlide {
  if (id.startsWith("event:")) return { kind: "event", index: Number(id.slice(6)) };
  if (id.startsWith("custom:")) return { kind: "custom", id };
  return { kind: id };
}

/** Page ids the clan can arrange: everything it has data for, minus the two ends. */
export function availableIds(w: Pick<GroupWrapped, "slides"> & { available?: { kind: string; index?: number }[] | null }): string[] {
  const src = w.available?.length ? w.available : w.slides;
  return src.map(pageId).filter((id) => id !== FIXED_FIRST && id !== FIXED_LAST);
}

/** The arranged order: the design's, else the story's default. Pages the
 *  design never placed (new data since it was saved) follow, hidden. */
export function effectiveOrder(design: WrappedDesign, w: Parameters<typeof availableIds>[0]): { order: string[]; hidden: Set<string> } {
  const avail = availableIds(w);
  const defaults = w.slides.map(pageId).filter((id) => id !== FIXED_FIRST && id !== FIXED_LAST);
  const customIds = Object.keys(design.custom);
  const valid = new Set([...avail, ...customIds]);
  if (!design.order.length) {
    const hidden = new Set(avail.filter((id) => !defaults.includes(id)));
    for (const id of design.hidden) hidden.add(id);
    return { order: [...defaults, ...avail.filter((id) => !defaults.includes(id)), ...customIds], hidden };
  }
  const order = design.order.filter((id) => valid.has(id));
  const hidden = new Set(design.hidden.filter((id) => order.includes(id)));
  for (const id of [...avail, ...customIds]) {
    if (!order.includes(id)) {
      order.push(id);
      if (!id.startsWith("custom:")) hidden.add(id);
    }
  }
  return { order, hidden };
}

function materialize(design: WrappedDesign, w: Parameters<typeof availableIds>[0]): WrappedDesign {
  const { order, hidden } = effectiveOrder(design, w);
  return { ...design, order, hidden: order.filter((id) => hidden.has(id)) };
}

export function togglePage(design: WrappedDesign, w: Parameters<typeof availableIds>[0], id: string): WrappedDesign {
  const d = materialize(design, w);
  const hidden = d.hidden.includes(id) ? d.hidden.filter((h) => h !== id) : [...d.hidden, id];
  return { ...d, hidden };
}

export function movePage(design: WrappedDesign, w: Parameters<typeof availableIds>[0], id: string, dir: -1 | 1): WrappedDesign {
  const d = materialize(design, w);
  const order = [...d.order];
  const i = order.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return d;
  [order[i], order[j]] = [order[j]!, order[i]!];
  return { ...d, order };
}

export function setPageText(design: WrappedDesign, id: string, field: keyof PageCopy, value: string): WrappedDesign {
  const cur = { ...(design.text[id] ?? {}) };
  const v = value.slice(0, TEXT_LIMITS[field]);
  if (v.trim()) cur[field] = v;
  else delete cur[field];
  const text = { ...design.text };
  if (Object.keys(cur).length) text[id] = cur;
  else delete text[id];
  return { ...design, text };
}

export function addCustomPage(design: WrappedDesign, w: Parameters<typeof availableIds>[0]): { design: WrappedDesign; id: string | null } {
  for (let n = 1; n <= CUSTOM_MAX; n++) {
    const id = `custom:${n}`;
    if (!design.custom[id]) {
      const d = materialize(design, w);
      // New pages go just before the closing persona/summary pages.
      const order = [...d.order];
      const at = order.indexOf("persona");
      order.splice(at >= 0 ? at : order.length, 0, id);
      return {
        design: { ...d, order, custom: { ...d.custom, [id]: { title: "A word from the clan", body: "", highlight: "" } } },
        id,
      };
    }
  }
  return { design, id: null };
}

export function setCustomPage(design: WrappedDesign, id: string, field: keyof CustomPageContent, value: string): WrappedDesign {
  const cur = design.custom[id];
  if (!cur) return design;
  return { ...design, custom: { ...design.custom, [id]: { ...cur, [field]: value.slice(0, CUSTOM_LIMITS[field]) } } };
}

export function removeCustomPage(design: WrappedDesign, id: string): WrappedDesign {
  const custom = { ...design.custom };
  delete custom[id];
  return { ...design, custom, order: design.order.filter((o) => o !== id), hidden: design.hidden.filter((h) => h !== id) };
}

// --------------------------------------------------------------------------
// Swapping entries out of a list
// --------------------------------------------------------------------------

export const LIST_SHOWN = {
  moments: 6,
  grind: 5,
  biggest_drops: 5,
  pets: 16,
  members: 5,
  top_npcs: 5,
  clan_log: 5,
} as const;
export type ListName = keyof typeof LIST_SHOWN;

/** Which list each page draws, so the designer can offer swaps on it. */
export const PAGE_LISTS: Record<string, ListName> = {
  moments: "moments",
  grind: "grind",
  biggest_drops: "biggest_drops",
  pets: "pets",
  mvps: "members",
  top_bosses: "top_npcs",
  clan_log: "clan_log",
};

type Entry = Record<string, unknown>;

/** Must match the backend's exclusion keys (services/wrapped_design.py). */
export function entryKey(list: ListName, e: Entry): string {
  const n = (k: string) => String(e[k] ?? "");
  switch (list) {
    case "moments":
    case "grind":
      return `${n("player_id")}:${n("item_id")}`;
    case "members":
      return n("player_id");
    case "top_npcs":
      return n("npc_id");
    default:
      return n("item_id");
  }
}

export function listEntries(w: GroupWrapped, list: ListName): Entry[] {
  const f = w.facts as Record<string, unknown> & GroupWrapped["facts"];
  switch (list) {
    case "moments":
      return (f.moments ?? []) as Entry[];
    case "grind":
      return (f.grind ?? []) as Entry[];
    case "biggest_drops":
      return (f.loot?.biggest_drops ?? []) as Entry[];
    case "pets":
      return (f.pets?.list ?? []) as Entry[];
    case "members":
      return (f.members ?? []) as Entry[];
    case "top_npcs":
      return (f.loot?.top_npcs ?? []) as Entry[];
    case "clan_log":
      return (f.clan_log?.rarest ?? []) as Entry[];
  }
}

/** What a list entry says on its card, so a leader can tell entries apart
 *  before swapping one out: an icon, the headline and the same stats the
 *  slide prints (who, where from, how rare, how much, when). */
export type EntryDetail = { icon: string | null; title: string; who: string | null; facts: string[] };

export function entryDetail(list: ListName, e: Entry): EntryDetail {
  const str = (k: string) => (e[k] == null || e[k] === "" ? null : String(e[k]));
  const num = (k: string) => (typeof e[k] === "number" ? (e[k] as number) : null);
  const n = (v: number) => v.toLocaleString("en-US");
  const gp = (k: string) => (num(k) ? `${formatGp(num(k)!)} GP` : null);
  const rarity = () => (e.mega ? "Mega rare" : num("one_in") ? `1 in ${n(num("one_in")!)}` : null);
  const from = () => (str("source") ? `from ${str("source")}` : null);
  const when = (k = "date") => (str(k) ? dayLabel(str(k)) : null);
  const clean = (xs: (string | null | false | undefined)[]) => xs.filter(Boolean) as string[];
  switch (list) {
    case "moments":
      return {
        icon: itemIcon(num("item_id")), title: str("item") ?? "Item", who: str("player"),
        facts: clean([from(), gp("value"), rarity(), str("account_label"), e.first ? "first ever" : null,
          e.clan_first ? "a first for the clan" : null, when()]),
      };
    case "grind": {
      const kc = num("kc"), oneIn = num("one_in"), ratio = num("ratio");
      return {
        icon: itemIcon(num("item_id")), title: str("item") ?? "Item", who: str("player"),
        facts: clean([from(), kc != null && oneIn ? `${n(kc)} kc for a 1 in ${n(oneIn)}` : null,
          ratio ? `${ratio}x the rate` : null, str("account_label"), when()]),
      };
    }
    case "biggest_drops": {
      const count = num("count");
      return {
        icon: itemIcon(num("item_id")), title: str("item") ?? "Item", who: str("player"),
        facts: clean([from(), gp("value"), count && count > 1 ? `${count} in the clan this year` : null, when()]),
      };
    }
    case "pets": {
      const count = num("count");
      return {
        icon: itemIcon(num("item_id")), title: str("pet") ?? "Pet", who: null,
        facts: clean([count && count > 1 ? `x${count} in the clan` : "1 in the clan",
          str("first") ? `first: ${str("first")}` : null, when()]),
      };
    }
    case "members": {
      const share = num("share");
      return {
        icon: null, title: str("name") ?? "Member", who: null,
        facts: clean([gp("loot"), share != null ? `${Math.round(share * 1000) / 10}% of the clan` : null]),
      };
    }
    case "top_npcs":
      return {
        icon: npcIcon(num("npc_id")), title: str("name") ?? "Source", who: null,
        facts: clean([gp("loot"), num("kills") ? `${n(num("kills")!)} kills` : null,
          num("drops") ? `${n(num("drops")!)} drops` : null,
          num("receivers") ? `${num("receivers")} member${num("receivers") === 1 ? "" : "s"}` : null]),
      };
    case "clan_log":
      return {
        icon: itemIcon(num("item_id")), title: str("item") ?? "Item", who: str("player"),
        facts: clean([rarity(), when()]),
      };
  }
}

export function toggleEntry(design: WrappedDesign, list: ListName, key: string): WrappedDesign {
  const cur = design.exclude[list] ?? [];
  const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
  const exclude = { ...design.exclude };
  if (next.length) exclude[list] = next;
  else delete exclude[list];
  return { ...design, exclude };
}

function keep<T extends Entry>(list: ListName, rows: T[] | undefined, design: WrappedDesign): T[] | undefined {
  if (!rows) return rows;
  const out = design.exclude[list]?.length ? rows.filter((r) => !design.exclude[list]!.includes(entryKey(list, r))) : rows;
  return out;
}

// --------------------------------------------------------------------------
// Applying a design to a story
// --------------------------------------------------------------------------

/** The story as the clan arranged it. With no design, the story as built. */
export function applyDesign(w: GroupWrapped, designIn?: WrappedDesign | null): GroupWrapped {
  const raw = designIn === undefined ? (w as { design?: unknown }).design : designIn;
  const parsed = raw ? WrappedDesignSchema.safeParse(raw) : null;
  if (!parsed?.success) return w;
  const design = parsed.data;
  const { order, hidden } = effectiveOrder(design, w);

  const slides: WrappedSlide[] = [{ kind: FIXED_FIRST }];
  for (const id of order) {
    if (hidden.has(id)) continue;
    const s = slideFor(id);
    const copy = design.text[id];
    slides.push(copy ? { ...s, copy } : s);
  }
  slides.push({ kind: FIXED_LAST });

  const f = w.facts;
  const facts = {
    ...f,
    moments: keep("moments", f.moments as Entry[] | undefined, design) as typeof f.moments,
    grind: keep("grind", f.grind as Entry[] | undefined, design) as typeof f.grind,
    members: keep("members", f.members as Entry[] | undefined, design) as typeof f.members,
    loot: f.loot && {
      ...f.loot,
      biggest_drops: keep("biggest_drops", f.loot.biggest_drops as Entry[] | undefined, design) as typeof f.loot.biggest_drops,
      top_npcs: keep("top_npcs", f.loot.top_npcs as Entry[] | undefined, design) as typeof f.loot.top_npcs,
    },
    pets: f.pets && { ...f.pets, list: keep("pets", f.pets.list as Entry[] | undefined, design) as typeof f.pets.list },
    clan_log: f.clan_log && {
      ...f.clan_log,
      rarest: keep("clan_log", f.clan_log.rarest as Entry[] | undefined, design) as typeof f.clan_log.rarest,
    },
    custom_pages: design.custom,
  };
  return { ...w, slides, facts };
}

// --------------------------------------------------------------------------
// The designer's API shapes (disc web_api/routes/wrapped.py)
// --------------------------------------------------------------------------

export const DesignStateSchema = z.object({
  story: GroupWrappedSchema,
  design: WrappedDesignSchema.nullable(),
  default_order: z.array(z.string()),
  available: z.array(z.string()),
  tracks: z.array(TrackSchema),
  default_track: z.string(),
  media: WrappedMediaSchema.shape.media,
});
export type DesignState = z.infer<typeof DesignStateSchema>;

export const DesignSaveSchema = z.object({
  design: WrappedDesignSchema,
  media: WrappedMediaSchema.shape.media,
});
export type DesignSave = z.infer<typeof DesignSaveSchema>;
