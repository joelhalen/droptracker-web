"use client";

/**
 * Right-hand panel of the page builder (web137a): settings for the selected
 * block, or the page's style when nothing is selected. Every control edits
 * the layout in place; the builder autosaves and the preview follows.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BLOCK_SURFACES,
  EVENT_STATS,
  GROUP_LINK_KEYS,
  GROUP_STATS,
  HIGHLIGHT_TYPES,
  LOOT_PERIODS,
  MAX_STATS,
  PLAYER_LINK_KEYS,
  PLAYER_STATS,
  POINTS_PERIODS,
  RECAP_STANDOUTS,
  STANDOUT_BLOCK_KEYS,
  type BlockSurface,
  type PageTheme,
} from "@droptracker/api-types";
import { BLOCK_DEF, SURFACE_LABELS, type LayoutKind } from "@/lib/page-layout/catalog";
import { Input, Select, Textarea } from "@/components/ui";
import { PbBossSelect, type PbSelection } from "@/components/site-builder/pb-boss-select";
import { searchNpcs } from "@/lib/page-layout/builder-client";
import { msg, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

export type Block = Record<string, unknown> & { id: string; type: string };

/* --- small controls ---------------------------------------------------------- */

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-osrs-bronze/20 space-y-3 border-b px-4 py-4 last:border-0">
      <h3 className="text-osrs-parchment-dark/60 text-[11px] font-semibold tracking-wider uppercase">{title}</h3>
      {children}
    </section>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-osrs-parchment mb-1 block font-medium">{label}</span>
      {children}
      {hint && <span className="text-osrs-parchment-dark/55 mt-1 block text-xs">{hint}</span>}
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="border-osrs-bronze/40 bg-osrs-surface-1 flex rounded-md border p-0.5" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
            value === o.value
              ? "bg-osrs-gold text-osrs-brown-dark"
              : "text-osrs-parchment-dark/80 hover:text-osrs-gold-bright"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 text-sm"
    >
      <span className="text-osrs-parchment">{label}</span>
      <span
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${checked ? "bg-osrs-gold" : "bg-osrs-surface-3"}`}
      >
        <span
          className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function NumberField({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <Input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text}
      className="w-24"
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n))));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

/** Ordered on/off list (clan links, stats): toggle items and nudge their order. */
function KeyList({
  all,
  labels,
  value,
  onChange,
  max,
}: {
  all: readonly string[];
  labels: Record<string, string>;
  value: string[];
  onChange: (next: string[]) => void;
  /** Most items that can be on at once. */
  max?: number;
}) {
  const t = useT();
  const full = max != null && value.length >= max;
  const ordered = [...value, ...all.filter((k) => !value.includes(k))];
  const move = (key: string, dir: -1 | 1) => {
    const i = value.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= value.length) return;
    const next = [...value];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <ul className="space-y-1">
      {ordered.map((key) => {
        const on = value.includes(key);
        return (
          <li
            key={key}
            className={`border-osrs-bronze/30 flex items-center gap-2 rounded border px-2 py-1.5 text-sm ${on ? "" : "opacity-55"}`}
          >
            <input
              type="checkbox"
              checked={on}
              disabled={!on && full}
              className="accent-osrs-gold"
              onChange={() => onChange(on ? value.filter((k) => k !== key) : [...value, key])}
              aria-label={t("Show {item}", { item: labels[key] ? t(labels[key]) : key })}
            />
            <span className="flex-1">{labels[key] ? t(labels[key]) : key}</span>
            {on && (
              <span className="flex gap-0.5">
                <button type="button" className="hover:text-osrs-gold-bright px-1" onClick={() => move(key, -1)} aria-label={t("Move up")}>
                  ↑
                </button>
                <button type="button" className="hover:text-osrs-gold-bright px-1" onClick={() => move(key, 1)} aria-label={t("Move down")}>
                  ↓
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function NpcTypeahead({
  npcId,
  npcName,
  onChange,
}: {
  npcId: number | null;
  npcName: string;
  onChange: (id: number | null, name: string) => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: number; name: string }[]>([]);
  const seq = useRef(0);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(() => {
      searchNpcs(query)
        .then((r) => mine === seq.current && setResults(r.slice(0, 8)))
        .catch(() => mine === seq.current && setResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);
  return (
    <div className="space-y-2">
      {npcId ? (
        <div className="border-osrs-bronze/40 flex items-center gap-2 rounded border px-2 py-1.5 text-sm">
          <img src={`/img/npcdb/${npcId}.png`} alt="" className="size-5 object-contain" />
          <span className="flex-1">{npcName || t("NPC #{id}", { id: npcId })}</span>
          <button type="button" className="text-osrs-parchment-dark/70 hover:text-osrs-red text-xs" onClick={() => onChange(null, "")}>
            {t("Change")}
          </button>
        </div>
      ) : (
        <>
          <Input placeholder={t("Search for a boss…")} value={q} onChange={(e) => setQ(e.target.value)} />
          {results.length > 0 && (
            <ul className="border-osrs-bronze/40 max-h-56 overflow-y-auto rounded border">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="hover:bg-osrs-bronze/25 flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm"
                    onClick={() => {
                      onChange(r.id, r.name);
                      setQ("");
                    }}
                  >
                    <img src={`/img/npcdb/${r.id}.png`} alt="" className="size-5 object-contain" />
                    {r.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function ButtonItems({
  items,
  onChange,
}: {
  items: { label: string; href: string }[];
  onChange: (next: { label: string; href: string }[]) => void;
}) {
  const t = useT();
  const set = (i: number, patch: Partial<{ label: string; href: string }>) =>
    onChange(items.map((it, n) => (n === i ? { ...it, ...patch } : it)));
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="border-osrs-bronze/30 space-y-1.5 rounded border p-2">
          <div className="flex gap-1.5">
            <Input placeholder={t("Label")} value={it.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} />
            <button
              type="button"
              className="text-osrs-parchment-dark/60 hover:text-osrs-red px-1.5"
              onClick={() => onChange(items.filter((_, n) => n !== i))}
              aria-label={t("Remove button")}
            >
              ✕
            </button>
          </div>
          <Input placeholder="https://…" value={it.href} maxLength={300} onChange={(e) => set(i, { href: e.target.value })} />
        </div>
      ))}
      {items.length < 8 && (
        <button
          type="button"
          className="border-osrs-bronze/50 hover:border-osrs-gold w-full rounded border border-dashed py-1.5 text-sm"
          onClick={() => onChange([...items, { label: "", href: "https://" }])}
        >
          {t("+ Add a button")}
        </button>
      )}
    </div>
  );
}

/* --- labels -------------------------------------------------------------------- */

const GROUP_LINK_LABELS: Record<string, string> = {
  lootboard: msg("Lootboard"),
  clan_log: msg("Clan Log"),
  personal_bests: msg("Personal bests"),
  stats: msg("Clan stats"),
  pvp: msg("PvP"),
  points: msg("Points (when enabled)"),
  recaps: msg("Recaps (once there is one)"),
  events: msg("Events"),
  discord: msg("Join Discord (when set)"),
};
const PLAYER_LINK_LABELS: Record<string, string> = {
  collection_log: msg("Collection log"),
  achievements: msg("Achievements"),
  recap: msg("Monthly recap"),
};
const GROUP_STAT_LABELS: Record<string, string> = {
  members: msg("Members"),
  rank: msg("Global rank"),
  monthly_loot: msg("Monthly loot"),
  top_player: msg("Top player"),
  top_boss: msg("Top boss this month"),
  records_held: msg("Clan records held"),
  clan_log: msg("Clan Log completion"),
  pvp_kills: msg("PvP kills this month"),
  pvp_loot: msg("PvP loot this month"),
  points_leader: msg("Points leader"),
  bank_balance: msg("Clan bank balance"),
  events_running: msg("Events running"),
};
const EVENT_STAT_LABELS: Record<string, string> = {
  teams: msg("Teams or clans entered"),
  players: msg("Players signed up"),
  starts: msg("Start date"),
  ends: msg("End date"),
  duration: msg("Length"),
  signups_close: msg("Sign-ups close"),
  roster_min: msg("Smallest clan roster"),
  tasks: msg("Tasks"),
  sweep_sets: msg("Loot sweep sets"),
  sweep_items: msg("Loot sweep items"),
  prize_pot: msg("Prize pot (when advertised)"),
};
const PLAYER_STAT_LABELS: Record<string, string> = {
  monthly_loot: msg("Monthly loot"),
  rank: msg("Global rank"),
  clan_points: msg("Clan points"),
  top_npc: msg("Top NPC"),
  last_month_loot: msg("Last month's loot"),
  clog_slots: msg("Collection log slots"),
  ca_tasks: msg("Combat achievements"),
  quests: msg("Quests done"),
  combat_level: msg("Combat level"),
  pbs_count: msg("Personal bests set"),
  badges_count: msg("Badges"),
  pvp_kills: msg("PvP kills this month"),
};
const STANDOUT_LABELS: Record<string, string> = Object.fromEntries(RECAP_STANDOUTS.map((s) => [s.key, s.label]));
const HIGHLIGHT_LABELS: Record<string, string> = {
  drop: msg("Big drops"),
  pet: msg("Pets"),
  clog: msg("Collection log slots"),
  pb: msg("Personal bests"),
};
const TILE_STYLE_OPTS = [
  { value: "auto", label: msg("Auto"), title: msg("Filled, but outlined on parchment and the scroll") },
  { value: "filled", label: msg("Filled") },
  { value: "outline", label: msg("Outline") },
] as const;
const LOOT_PERIOD_LABELS: Record<string, string> = { month: msg("This month"), week: msg("This week"), day: msg("Today"), all: msg("All time") };
const POINTS_PERIOD_LABELS: Record<string, string> = { ...LOOT_PERIOD_LABELS, season: msg("Current season") };

/** A board's time frame, plus the optional buttons visitors switch with. */
function TimeFrames({
  block,
  set,
  all,
  labels,
}: {
  block: Block;
  set: (patch: Record<string, unknown>) => void;
  all: readonly string[];
  labels: Record<string, string>;
}) {
  const t = useT();
  const period = typeof block.period === "string" ? block.period : "month";
  const switchable = block.switchable === true;
  const periods = Array.isArray(block.periods) ? (block.periods as string[]) : ["month", "all"];
  return (
    <>
      <Row label={switchable ? t("Opens on") : t("Time frame")}>
        <Select
          value={period}
          onChange={(e) => {
            const next = e.target.value;
            // The opening frame is always one of the buttons.
            set(switchable && !periods.includes(next) ? { period: next, periods: [next, ...periods] } : { period: next });
          }}
        >
          {all.map((p) => (
            <option key={p} value={p}>
              {labels[p] ? t(labels[p]) : p}
            </option>
          ))}
        </Select>
      </Row>
      <Toggle
        label={t("Let visitors switch time frames")}
        checked={switchable}
        onChange={(on) => set(on && !periods.includes(period) ? { switchable: on, periods: [period, ...periods] } : { switchable: on })}
      />
      {switchable && (
        <Row label={t("Buttons")} hint={t("Tick the time frames to offer; the arrows set the order.")}>
          <KeyList
            all={all}
            labels={labels}
            value={periods}
            onChange={(next) => set({ periods: next.length > 0 ? next : [period] })}
          />
        </Row>
      )}
    </>
  );
}

const COLUMN_OPTS = [
  { value: "auto", label: msg("Auto") },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
] as const;

const LINK_STYLE_OPTS = [
  { value: "outline", label: msg("Outline") },
  { value: "solid", label: msg("Solid") },
  { value: "osrs", label: msg("OSRS") },
] as const;
const ALIGN_OPTS = [
  { value: "left", label: msg("Left") },
  { value: "center", label: msg("Centre") },
  { value: "right", label: msg("Right") },
] as const;
const PERIOD_OPTS = [
  { value: "month", label: msg("Month") },
  { value: "week", label: msg("Week") },
  { value: "day", label: msg("Day") },
  { value: "all", label: msg("All time") },
] as const;

/** Option lists defined above, with their labels translated. */
function tOpts<T extends string>(
  t: Translator,
  opts: readonly { readonly value: T; readonly label: string; readonly title?: string }[],
): { value: T; label: string; title?: string }[] {
  return opts.map((o) => ({ value: o.value, label: t(o.label), title: o.title ? t(o.title) : undefined }));
}

/** Blocks that are too dense to sit in a narrow column. */
const WIDE_ONLY = new Set(["records", "lootboard", "member_roster", "player_showcase", "personal_bests"]);
/** Wide only when showing the full view. */
const WIDE_VIEWS: Record<string, string> = { clan_log: "board", player_clog: "browser", player_ca: "browser" };

/* --- block inspector ------------------------------------------------------------- */

function ContentFields({ block, set, groupId }: { block: Block; set: (patch: Record<string, unknown>) => void; groupId?: number }) {
  const t = useT();
  const str = (k: string) => (typeof block[k] === "string" ? (block[k] as string) : "");
  const num = (k: string, d: number) => (typeof block[k] === "number" ? (block[k] as number) : d);
  const how = (k = "limit", d = 10, min = 1, max = 25, label = t("How many to show")) => (
    <Row label={label}>
      <NumberField value={num(k, d)} min={min} max={max} onChange={(v) => set({ [k]: v })} />
    </Row>
  );
  switch (block.type) {
    case "markdown":
      return (
        <>
          <Row label={t("Text")} hint={t("Markdown: ## for a heading, **bold**, - for a list, [link](https://…).")}>
            <Textarea rows={9} value={str("body")} maxLength={8000} onChange={(e) => set({ body: e.target.value })} />
          </Row>
          <Row label={t("Alignment")}>
            <Segmented value={(str("align") || "left") as "left"} options={tOpts(t, ALIGN_OPTS)} onChange={(align) => set({ align })} />
          </Row>
        </>
      );
    case "image":
      return (
        <>
          <Row label={t("Image address")} hint={t("A direct https:// link to a .png, .jpg or .gif.")}>
            <Input value={str("url")} placeholder="https://…" maxLength={300} onChange={(e) => set({ url: e.target.value || null })} />
          </Row>
          <Row label={t("Description")} hint={t("Read out by screen readers.")}>
            <Input value={str("alt")} maxLength={200} onChange={(e) => set({ alt: e.target.value })} />
          </Row>
          <Row label={t("Caption")}>
            <Input value={str("caption")} maxLength={300} onChange={(e) => set({ caption: e.target.value })} />
          </Row>
          <Row label={t("Height")}>
            <Segmented
              value={(str("height") || "md") as "md"}
              options={[
                { value: "sm", label: t("Short") },
                { value: "md", label: t("Medium") },
                { value: "lg", label: t("Tall") },
                { value: "auto", label: t("Natural") },
              ]}
              onChange={(height) => set({ height })}
            />
          </Row>
          <Row label={t("Fit")}>
            <Segmented
              value={(str("fit") || "cover") as "cover"}
              options={[
                { value: "cover", label: t("Fill") },
                { value: "contain", label: t("Whole image") },
              ]}
              onChange={(fit) => set({ fit })}
            />
          </Row>
          <Row label={t("Link (optional)")}>
            <Input value={str("link")} placeholder="https://…" maxLength={300} onChange={(e) => set({ link: e.target.value || null })} />
          </Row>
        </>
      );
    case "buttons":
      return (
        <>
          <ButtonItems
            items={(block.items as { label: string; href: string }[]) ?? []}
            onChange={(items) => set({ items })}
          />
          <Row label={t("Style")}>
            <Segmented value={(str("style") || "solid") as "solid"} options={tOpts(t, LINK_STYLE_OPTS)} onChange={(style) => set({ style })} />
          </Row>
          <Row label={t("Alignment")}>
            <Segmented value={(str("align") || "left") as "left"} options={tOpts(t, ALIGN_OPTS)} onChange={(align) => set({ align })} />
          </Row>
        </>
      );
    case "divider":
      return (
        <>
          <Row label={t("Space")}>
            <Segmented
              value={(str("size") || "md") as "md"}
              options={[
                { value: "sm", label: t("Small") },
                { value: "md", label: t("Medium") },
                { value: "lg", label: t("Large") },
              ]}
              onChange={(size) => set({ size })}
            />
          </Row>
          <Toggle label={t("Draw a line")} checked={block.rule !== false} onChange={(rule) => set({ rule })} />
        </>
      );
    case "group_links":
    case "player_links": {
      const isGroup = block.type === "group_links";
      return (
        <>
          <Row label={t("Links")} hint={t("Links only appear when they apply (e.g. Discord once an invite is set).")}>
            <KeyList
              all={isGroup ? GROUP_LINK_KEYS : PLAYER_LINK_KEYS}
              labels={isGroup ? GROUP_LINK_LABELS : PLAYER_LINK_LABELS}
              value={(block.items as string[]) ?? []}
              onChange={(items) => set({ items })}
            />
          </Row>
          <Row label={t("Style")}>
            <Segmented value={(str("style") || "outline") as "outline"} options={tOpts(t, LINK_STYLE_OPTS)} onChange={(style) => set({ style })} />
          </Row>
          <Row label={t("Alignment")}>
            <Segmented value={(str("align") || "left") as "left"} options={tOpts(t, ALIGN_OPTS)} onChange={(align) => set({ align })} />
          </Row>
        </>
      );
    }
    case "stats_row":
    case "player_stats": {
      const isGroup = block.type === "stats_row";
      return (
        <>
          <Row label={t("Stats (up to {max})", { max: MAX_STATS })} hint={t("Tick what to show; the arrows set the order.")}>
            <KeyList
              all={isGroup ? GROUP_STATS : PLAYER_STATS}
              labels={isGroup ? GROUP_STAT_LABELS : PLAYER_STAT_LABELS}
              value={(block.stats as string[]) ?? []}
              onChange={(stats) => set({ stats })}
              max={MAX_STATS}
            />
          </Row>
          <Row label={t("Tiles per row")} hint={t("Phones always show two.")}>
            <Segmented value={(str("columns") || "auto") as "auto"} options={tOpts(t, COLUMN_OPTS)} onChange={(columns) => set({ columns })} />
          </Row>
          <Row label={t("Tile style")} hint={t("Auto drops the fill on parchment and the scroll.")}>
            <Segmented value={(str("tile_style") || "auto") as "auto"} options={tOpts(t, TILE_STYLE_OPTS)} onChange={(tile_style) => set({ tile_style })} />
          </Row>
        </>
      );
    }
    case "records":
      return how("limit", 8, 1, 24, t("Records to show"));
    case "top_players":
    case "boss_activity":
    case "recent_drops":
    case "wom_achievements":
    case "top_bosses":
    case "player_recent_drops":
      return how();
    case "personal_bests":
      return how("limit", 12, 1, 60, t("Shown before “Show all”"));
    case "leaderboard":
      return (
        <>
          <TimeFrames block={block} set={set} all={LOOT_PERIODS} labels={LOOT_PERIOD_LABELS} />
          {how("limit", 10, 3, 50, t("Players to show"))}
        </>
      );
    case "points_leaderboard":
      return (
        <>
          <TimeFrames block={block} set={set} all={POINTS_PERIODS} labels={POINTS_PERIOD_LABELS} />
          {how("limit", 10, 3, 50, t("Members to show"))}
          <Toggle label={t("Link to the full points board")} checked={block.show_link !== false} onChange={(show_link) => set({ show_link })} />
        </>
      );
    case "clan_log":
      return (
        <>
          <Row label={t("Show")}>
            <Segmented
              value={(str("view") || "summary") as "summary"}
              options={[
                { value: "summary", label: t("Progress") },
                { value: "board", label: t("Full log") },
              ]}
              onChange={(view) => set({ view })}
            />
          </Row>
          {str("view") !== "board" && (
            <>
              <Toggle label={t("Progress per category")} checked={block.show_categories !== false} onChange={(show_categories) => set({ show_categories })} />
              {how("recent", 6, 0, 20, t("Latest unlocks to show"))}
              <Toggle label={t("Link to the full Clan Log")} checked={block.show_link !== false} onChange={(show_link) => set({ show_link })} />
            </>
          )}
        </>
      );
    case "standouts":
      return (
        <>
          <Row label={t("Period")}>
            <Segmented
              value={(str("period") || "month") as "month"}
              options={[
                { value: "month", label: t("This month") },
                { value: "last_month", label: t("Last month") },
                { value: "year", label: t("This year") },
                { value: "all", label: t("All time") },
              ]}
              onChange={(period) => set({ period })}
            />
          </Row>
          <Row label={t("Show")}>
            <Segmented
              value={(str("view") || "cards") as "cards"}
              options={[
                { value: "cards", label: t("Cards") },
                { value: "list", label: t("List") },
              ]}
              onChange={(view) => set({ view })}
            />
          </Row>
          {how("depth", 3, 1, 3, t("Members per category"))}
          <Row label={t("Categories")}>
            <KeyList all={STANDOUT_BLOCK_KEYS} labels={STANDOUT_LABELS} value={(block.categories as string[]) ?? []} onChange={(categories) => set({ categories })} max={12} />
          </Row>
          <p className="text-osrs-parchment-dark/55 text-xs">
            {t("Categories nobody scored in are left out.")}
          </p>
          <Toggle label={t("Link to the full clan stats")} checked={block.show_link !== false} onChange={(show_link) => set({ show_link })} />
        </>
      );
    case "pvp_summary":
      return (
        <>
          <Row label={t("Period")}>
            <Segmented
              value={(str("period") || "month") as "month"}
              options={[
                { value: "month", label: t("This month") },
                { value: "all", label: t("All time") },
              ]}
              onChange={(period) => set({ period })}
            />
          </Row>
          {how("limit", 5, 3, 25, t("Killers and kills to show"))}
          <Toggle label={t("Show recent kills")} checked={block.show_recent !== false} onChange={(show_recent) => set({ show_recent })} />
          <Toggle label={t("Link to PvP standings")} checked={block.show_link !== false} onChange={(show_link) => set({ show_link })} />
        </>
      );
    case "events_list":
      return (
        <>
          <Row label={t("Show")}>
            <Segmented
              value={(str("show") || "active_and_past") as "active"}
              options={[
                { value: "active", label: t("Running now") },
                { value: "active_and_past", label: t("Running and finished") },
              ]}
              onChange={(show) => set({ show })}
            />
          </Row>
          {how("limit", 4, 1, 10, t("Events to show"))}
          <p className="text-osrs-parchment-dark/55 text-xs">{t("Private events are never listed.")}</p>
        </>
      );
    case "highlights":
    case "player_highlights":
      return (
        <>
          <Row label={t("Include")}>
            <KeyList all={HIGHLIGHT_TYPES} labels={HIGHLIGHT_LABELS} value={(block.types as string[]) ?? []} onChange={(types) => set({ types })} />
          </Row>
          {how("limit", 8, 1, 25, t("How many to show"))}
        </>
      );
    case "player_clog":
    case "player_ca":
      return (
        <Row label={t("Show")}>
          <Segmented
            value={(str("view") || "summary") as "summary"}
            options={[
              { value: "summary", label: t("Progress") },
              { value: "browser", label: block.type === "player_clog" ? t("Browsable log") : t("Every task") },
            ]}
            onChange={(view) => set({ view })}
          />
        </Row>
      );
    case "announcements":
      return how("limit", 3, 1, 10, t("Posts to show"));
    case "lootboard":
      return (
        <Row label={t("Period")}>
          <Segmented value={(str("period") || "month") as "month"} options={tOpts(t, PERIOD_OPTS)} onChange={(period) => set({ period })} />
        </Row>
      );
    case "recap":
      return (
        <Row label={t("Which recap")}>
          <Segmented
            value={(str("period") || "month") as "month"}
            options={[
              { value: "month", label: t("Latest month") },
              { value: "year", label: t("Latest year") },
            ]}
            onChange={(period) => set({ period })}
          />
        </Row>
      );
    case "pb_board":
      return groupId ? (
        <>
        {how("rows", 5, 1, 50, t("Players per board"))}
        <Row label={t("Team sizes per boss")} hint={t("For bosses where you haven't picked sizes.")}>
          <NumberField value={num("max_sizes", 3)} min={1} max={8} onChange={(max_sizes) => set({ max_sizes })} />
        </Row>
        <Row label={t("Bosses")} hint={t("Pick up to 8. Leave empty to show your most contested boss.")}>
          <PbBossSelect
            groupId={groupId}
            value={(block.bosses as PbSelection[]) ?? []}
            onChange={(next) => set({ bosses: next.map((b) => ({ npc_id: b.npc_id, team_sizes: b.team_sizes })) })}
          />
        </Row>
        </>
      ) : null;
    case "npc_board":
      return (
        <>
          <Row label={t("Boss")}>
            <NpcTypeahead
              npcId={(block.npc_id as number | null) ?? null}
              npcName={str("npc_name")}
              onChange={(npc_id, npc_name) => set({ npc_id, npc_name })}
            />
          </Row>
          <TimeFrames block={block} set={set} all={LOOT_PERIODS} labels={LOOT_PERIOD_LABELS} />
          {how("limit", 10, 3, 50, t("Players to show"))}
        </>
      );
    case "event_standings":
      return (
        <Row label={t("Event")} hint={t("Leave empty to follow whichever event is running.")}>
          <Input
            type="number"
            placeholder={t("Event id")}
            value={block.event_id ? String(block.event_id) : ""}
            onChange={(e) => set({ event_id: Number(e.target.value) || null })}
          />
        </Row>
      );
    // event sites (web186a)
    case "event_hero":
      return (
        <>
          <Row label={t("Tagline")} hint={t("One line under the event name. Optional.")}>
            <Input value={str("tagline")} maxLength={200} onChange={(e) => set({ tagline: e.target.value })} />
          </Row>
          <Row label={t("Alignment")}>
            <Segmented value={(str("align") || "center") as "center"} options={tOpts(t, ALIGN_OPTS)} onChange={(align) => set({ align })} />
          </Row>
          <Toggle label={t("Show the dates")} checked={block.show_dates !== false} onChange={(show_dates) => set({ show_dates })} />
          <Toggle label={t("Show a countdown")} checked={block.show_countdown !== false} onChange={(show_countdown) => set({ show_countdown })} />
        </>
      );
    case "event_stats":
      return (
        <>
          <Row label={t("Tiles (up to {max})", { max: MAX_STATS })} hint={t("Tiles that don't apply to this event are left out.")}>
            <KeyList
              all={EVENT_STATS}
              labels={EVENT_STAT_LABELS}
              value={(block.stats as string[]) ?? []}
              onChange={(stats) => set({ stats })}
              max={MAX_STATS}
            />
          </Row>
          <Row label={t("Tiles per row")} hint={t("Phones always show two.")}>
            <Segmented value={(str("columns") || "auto") as "auto"} options={tOpts(t, COLUMN_OPTS)} onChange={(columns) => set({ columns })} />
          </Row>
          <Row label={t("Tile style")} hint={t("Auto drops the fill on parchment and the scroll.")}>
            <Segmented value={(str("tile_style") || "auto") as "auto"} options={tOpts(t, TILE_STYLE_OPTS)} onChange={(tile_style) => set({ tile_style })} />
          </Row>
        </>
      );
    case "event_team_standings":
      return (
        <>
          {how("limit", 10, 1, 50, t("Teams to show"))}
          <Toggle label={t("Show progress bars")} checked={block.show_progress !== false} onChange={(show_progress) => set({ show_progress })} />
        </>
      );
    case "event_leaderboard":
      return how("limit", 10, 3, 50, t("Players to show"));
    case "event_feed":
      return how("limit", 10, 1, 25, t("Completions to show"));
    case "event_board":
      return (
        <p className="text-osrs-parchment-dark/60 text-sm">
          {t("Shows the bingo grid, game board or conquest map, whichever this event has.")}
        </p>
      );
    case "event_teams":
      return <Toggle label={t("List each team's players")} checked={block.show_members === true} onChange={(show_members) => set({ show_members })} />;
    case "event_rules":
      return (
        <>
          <Toggle
            label={t("Start with the event description")}
            checked={block.show_description !== false}
            onChange={(show_description) => set({ show_description })}
          />
          <Row label={t("Rules")} hint={t("Markdown: ## for a heading, **bold**, - for a list, [link](https://…).")}>
            <Textarea rows={9} value={str("body")} maxLength={8000} onChange={(e) => set({ body: e.target.value })} />
          </Row>
        </>
      );
    case "event_signup":
      return (
        <>
          <Row label={t("Button text")}>
            <Input value={str("label")} maxLength={40} onChange={(e) => set({ label: e.target.value })} />
          </Row>
          <Row label={t("Alignment")}>
            <Segmented value={(str("align") || "center") as "center"} options={tOpts(t, ALIGN_OPTS)} onChange={(align) => set({ align })} />
          </Row>
          <p className="text-osrs-parchment-dark/55 text-xs">
            {t("Opens the event on DropTracker, where players sign in with Discord to join.")}
          </p>
        </>
      );
    case "member_roster":
      return (
        <>
          {how("limit", 50, 5, 200, t("Members to show"))}
          <Row label={t("Order")}>
            <Segmented
              value={(str("sort") || "monthly") as "monthly"}
              options={[
                { value: "monthly", label: t("This month") },
                { value: "all_time", label: t("All time") },
                { value: "name", label: t("A to Z") },
              ]}
              onChange={(sort) => set({ sort })}
            />
          </Row>
          <Row label={t("Layout")}>
            <Segmented
              value={(str("layout") || "cards") as "cards"}
              options={[
                { value: "cards", label: t("Cards") },
                { value: "table", label: t("Table") },
              ]}
              onChange={(layout) => set({ layout })}
            />
          </Row>
          <Toggle label={t("Show rank")} checked={block.show_rank !== false} onChange={(show_rank) => set({ show_rank })} />
          <Toggle label={t("Visitors can re-sort")} checked={block.sortable !== false} onChange={(sortable) => set({ sortable })} />
          <p className="text-osrs-parchment-dark/55 text-xs">
            {t(
              "Publishing a page with this block makes your member list public; taking it off makes it private again. Members who hide their profile are never listed.",
            )}
          </p>
        </>
      );
    default:
      return <p className="text-osrs-parchment-dark/60 text-sm">{t("This block has no settings of its own.")}</p>;
  }
}

function SurfacePicker({ value, onChange }: { value: BlockSurface; onChange: (s: BlockSurface) => void }) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {BLOCK_SURFACES.map((s) => (
        <button
          key={s}
          type="button"
          title={t(SURFACE_LABELS[s].hint)}
          onClick={() => onChange(s)}
          className={`rounded-md border p-1 text-[11px] transition-colors ${
            value === s ? "border-osrs-gold" : "border-osrs-bronze/30 hover:border-osrs-gold/50"
          }`}
        >
          <span
            className={`mb-1 block h-8 w-full overflow-hidden rounded-sm ${
              s === "plain" ? "border border-dashed border-current/30" : s === "scroll" ? "" : `pl-surface-${s} !p-0`
            }`}
            style={s === "scroll" ? { background: "url(/scroll/backdrop_745.gif) center / cover" } : undefined}
          />
          {t(SURFACE_LABELS[s].label)}
        </button>
      ))}
    </div>
  );
}

export function BlockInspector({
  block,
  onChange,
  onDuplicate,
  onDelete,
  onClose,
  groupId,
}: {
  block: Block;
  onChange: (patch: Record<string, unknown>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onClose: () => void;
  groupId?: number;
}) {
  const t = useT();
  const def = BLOCK_DEF[block.type];
  const wideOnly = WIDE_ONLY.has(block.type) || (WIDE_VIEWS[block.type] != null && block.view === WIDE_VIEWS[block.type]);
  return (
    <div>
      <div className="border-osrs-bronze/20 flex items-center gap-2 border-b px-4 py-3">
        <span className="text-lg leading-none">{def?.icon}</span>
        <div className="min-w-0 flex-1">
          <div className="text-osrs-gold-bright truncate font-semibold">{def ? t(def.label) : block.type}</div>
          <div className="text-osrs-parchment-dark/55 truncate text-xs">{def ? t(def.description) : null}</div>
        </div>
        <button type="button" onClick={onClose} className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright px-1" aria-label={t("Back to page style")}>
          ✕
        </button>
      </div>
      <Section title={t("Content")}>
        <ContentFields block={block} set={onChange} groupId={groupId} />
      </Section>
      <Section title={t("Look")}>
        <Row label={t("Heading")} hint={t("Optional title above the block.")}>
          <Input
            value={typeof block.title === "string" ? block.title : ""}
            maxLength={80}
            placeholder={t("No heading")}
            onChange={(e) => onChange({ title: e.target.value || null })}
          />
        </Row>
        <Row label={t("Width")} hint={wideOnly ? t("This block needs room, so it stays wide.") : t("Side-by-side on desktop; phones always stack.")}>
          <Segmented
            value={(block.width as "full") ?? "full"}
            options={
              wideOnly
                ? [
                    { value: "full", label: t("Full") },
                    { value: "two_thirds", label: "⅔" },
                  ]
                : [
                    { value: "full", label: t("Full") },
                    { value: "two_thirds", label: "⅔" },
                    { value: "half", label: "½" },
                    { value: "third", label: "⅓" },
                  ]
            }
            onChange={(width) => onChange({ width })}
          />
        </Row>
        <Row label={t("Background")}>
          <SurfacePicker value={(block.surface as BlockSurface) ?? "plain"} onChange={(surface) => onChange({ surface })} />
        </Row>
        <Row label={t("Show on")}>
          <Segmented
            value={(block.hide_on as "none") ?? "none"}
            options={[
              { value: "none", label: t("Everywhere") },
              { value: "mobile", label: t("Desktop only"), title: t("Hidden on phones") },
              { value: "desktop", label: t("Phone only"), title: t("Hidden on desktop") },
            ]}
            onChange={(hide_on) => onChange({ hide_on })}
          />
        </Row>
      </Section>
      <div className="flex gap-2 px-4 py-4">
        <button type="button" onClick={onDuplicate} className="border-osrs-bronze/50 hover:bg-osrs-bronze/25 flex-1 rounded border py-1.5 text-sm">
          {t("Duplicate")}
        </button>
        <button type="button" onClick={onDelete} className="border-osrs-red/50 text-osrs-red hover:bg-osrs-red/15 flex-1 rounded border py-1.5 text-sm">
          {t("Delete")}
        </button>
      </div>
    </div>
  );
}

/* --- page style ------------------------------------------------------------------------ */

const PRESETS: { value: PageTheme["preset"]; label: string; swatch: string[] }[] = [
  { value: "default", label: msg("Site default"), swatch: ["#15110c", "#ffb83f", "#7a5a32"] },
  { value: "dusk", label: msg("Dusk"), swatch: ["#15110c", "#ffb83f", "#7a5a32"] },
  { value: "parchment", label: msg("Parchment"), swatch: ["#ece0c6", "#8a5f04", "#a07b42"] },
  { value: "wilderness", label: msg("Wilderness"), swatch: ["#0b0b0d", "#ff8a45", "#7a4a3a"] },
];

const BACKGROUNDS: { value: PageTheme["background"]; label: string; cls: string }[] = [
  { value: "default", label: msg("None"), cls: "border border-dashed border-current/30" },
  { value: "plain", label: msg("Panel"), cls: "pl-bg-plain !p-0" },
  { value: "stone", label: msg("Stone"), cls: "pl-bg-stone !p-0" },
  { value: "parchment", label: msg("Parchment"), cls: "pl-bg-parchment !p-0" },
  { value: "starry", label: msg("Night sky"), cls: "pl-bg-starry !p-0" },
];

const COLOUR_KEYS: { key: string; label: string }[] = [
  { key: "--dt-gold", label: msg("Accent") },
  { key: "--dt-gold-bright", label: msg("Highlight") },
  { key: "--dt-bronze", label: msg("Borders and buttons") },
  { key: "--dt-text", label: msg("Text") },
];

export function PageInspector({
  theme,
  onChange,
  kind,
}: {
  theme: PageTheme;
  onChange: (patch: Partial<PageTheme>) => void;
  kind: LayoutKind;
}) {
  const t = useT();
  const palette = theme.palette ?? {};
  const setColour = (key: string, value: string | null) => {
    const next = { ...palette };
    if (value) next[key] = value;
    else delete next[key];
    onChange({ palette: next });
  };
  return (
    <div>
      <div className="border-osrs-bronze/20 border-b px-4 py-3">
        <div className="text-osrs-gold-bright font-semibold">{t("Page style")}</div>
        <div className="text-osrs-parchment-dark/55 text-xs">{t("Click a block in the preview to edit it.")}</div>
      </div>
      <Section title={t("Header")}>
        <Row label={t("Layout")}>
          <Segmented
            value={theme.header_style}
            options={[
              { value: "standard", label: t("Standard") },
              { value: "centered", label: t("Centred") },
              { value: "banner", label: t("Banner") },
            ]}
            onChange={(header_style) => onChange({ header_style })}
          />
        </Row>
        {theme.header_style === "banner" && (
          <>
            <Row label={t("Banner image")} hint={t("https:// link to a wide image. Leave empty for a plain gradient.")}>
              <Input
                value={theme.banner_url ?? ""}
                placeholder="https://…"
                maxLength={300}
                onChange={(e) => onChange({ banner_url: e.target.value || null })}
              />
            </Row>
            <Row label={t("Banner height")}>
              <Segmented
                value={theme.banner_height}
                options={[
                  { value: "sm", label: t("Short") },
                  { value: "md", label: t("Medium") },
                  { value: "lg", label: t("Tall") },
                ]}
                onChange={(banner_height) => onChange({ banner_height })}
              />
            </Row>
          </>
        )}
        <Toggle
          label={
            kind === "group"
              ? t("Show the group description")
              : kind === "event"
                ? t("Show the event description")
                : t("Show the subtitle")
          }
          checked={theme.show_description}
          onChange={(show_description) => onChange({ show_description })}
        />
      </Section>
      <Section title={t("Colours")}>
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              onClick={() => onChange({ preset: p.value })}
              className={`rounded-md border p-2 text-left text-xs transition-colors ${
                theme.preset === p.value ? "border-osrs-gold" : "border-osrs-bronze/30 hover:border-osrs-gold/50"
              }`}
            >
              <span className="mb-1.5 flex gap-1">
                {p.swatch.map((c) => (
                  <span key={c} className="size-4 rounded-full border border-black/40" style={{ background: c }} />
                ))}
              </span>
              {t(p.label)}
            </button>
          ))}
        </div>
        <div className="space-y-1.5 pt-1">
          {COLOUR_KEYS.map((c) => (
            <div key={c.key} className="flex items-center gap-2 text-sm">
              <input
                type="color"
                aria-label={t(c.label)}
                value={palette[c.key] ?? "#ffb83f"}
                onChange={(e) => setColour(c.key, e.target.value)}
                className={`size-7 cursor-pointer rounded border-0 bg-transparent p-0 ${palette[c.key] ? "" : "opacity-40"}`}
              />
              <span className="flex-1">{t(c.label)}</span>
              {palette[c.key] ? (
                <button type="button" className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs" onClick={() => setColour(c.key, null)}>
                  {t("Reset")}
                </button>
              ) : (
                <span className="text-osrs-parchment-dark/45 text-xs">{t("Theme")}</span>
              )}
            </div>
          ))}
        </div>
      </Section>
      <Section title={t("Background")}>
        <div className="grid grid-cols-3 gap-1.5">
          {BACKGROUNDS.map((b) => (
            <button
              key={b.value}
              type="button"
              onClick={() => onChange({ background: b.value })}
              className={`rounded-md border p-1 text-[11px] transition-colors ${
                theme.background === b.value ? "border-osrs-gold" : "border-osrs-bronze/30 hover:border-osrs-gold/50"
              }`}
            >
              <span className={`mb-1 block h-8 w-full rounded-sm ${b.cls}`} />
              {t(b.label)}
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

