"use client";

/**
 * Block catalog + per-type settings forms for the site builder (sites-v1).
 * Extracted from site-builder.tsx when the drag-and-drop editor landed so the
 * canvas, palette panel and settings inspector can share one source of truth.
 */
import { fieldInputClass, Input, Select, Textarea } from "@/components/ui";
import { QuantityInput } from "@/components/quantity-input";
import { SITE_TOKENS } from "@/lib/site-tokens";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import { PbBossSelect } from "./pb-boss-select";

export type Block = Record<string, unknown>;

/** The `<Input>` look for the numeric fields, which go through
 * `<QuantityInput>` (a raw input) so an emptied box stays empty while it is
 * being retyped instead of snapping back to a number. */
const numField = `${fieldInputClass} w-24`;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-osrs-parchment-dark/80 mb-1 block">{label}</span>
      {children}
    </label>
  );
}

/** Catalog for the palette panel: label, one-line description, glyph. */
export const BLOCK_CATALOG: Array<{
  type: string;
  label: string;
  icon: string;
  description: string;
  make: () => Block;
}> = [
  { type: "hero", label: msg("Hero"), icon: "✦", description: msg("Big heading, tagline and clan image."), make: () => ({ type: "hero", heading: "Our clan" }) },
  { type: "markdown", label: msg("Text"), icon: "¶", description: msg("Free-form text with Markdown formatting."), make: () => ({ type: "markdown", body: "Write something…" }) },
  { type: "stats_row", label: msg("Stat tiles"), icon: "▦", description: msg("Members, monthly loot, rank at a glance."), make: () => ({ type: "stats_row", stats: ["members", "monthly_loot", "rank"] }) },
  { type: "top_players", label: msg("Top players"), icon: "♛", description: msg("Your biggest earners this month."), make: () => ({ type: "top_players", period: "month", limit: 10 }) },
  { type: "records", label: msg("Clan records"), icon: "⏱", description: msg("Fastest kill times and their holders."), make: () => ({ type: "records" }) },
  { type: "boss_activity", label: msg("Boss activity"), icon: "⚔", description: msg("Your most-farmed bosses."), make: () => ({ type: "boss_activity", limit: 8 }) },
  { type: "recent_drops", label: msg("Recent drops"), icon: "◈", description: msg("Latest tracked drops and achievements."), make: () => ({ type: "recent_drops", limit: 10 }) },
  { type: "lootboard", label: msg("Lootboard"), icon: "▤", description: msg("The full monthly lootboard canvas."), make: () => ({ type: "lootboard", period: "month" }) },
  { type: "leaderboard", label: msg("Leaderboard"), icon: "☰", description: msg("Live monthly GP leaderboard."), make: () => ({ type: "leaderboard", limit: 10 }) },
  { type: "pb_board", label: msg("PB board"), icon: "⏲", description: msg("Personal-best times for a boss."), make: () => ({ type: "pb_board" }) },
  { type: "npc_board", label: msg("Boss board"), icon: "🐉", description: msg("Per-boss loot rankings."), make: () => ({ type: "npc_board", npc_id: 0, period: "month", limit: 10 }) },
  { type: "wom_achievements", label: msg("Achievements"), icon: "🏆", description: msg("Recent Wise Old Man milestones."), make: () => ({ type: "wom_achievements", limit: 10 }) },
  { type: "member_roster", label: msg("Member roster"), icon: "👥", description: msg("Your public member list (opt-in)."), make: () => ({ type: "member_roster", limit: 25 }) },
  { type: "event_standings", label: msg("Event standings"), icon: "🚩", description: msg("Team scores for a running event."), make: () => ({ type: "event_standings" }) },
  { type: "recap", label: msg("Recap card"), icon: "🗓", description: msg("The latest monthly recap poster."), make: () => ({ type: "recap", period: "month" }) },
  { type: "announcements", label: msg("Announcements"), icon: "📣", description: msg("Your published announcements."), make: () => ({ type: "announcements", limit: 3 }) },
  { type: "live_ticker", label: msg("Live ticker"), icon: "⚡", description: msg("Real-time drop feed for your clan."), make: () => ({ type: "live_ticker" }) },
  { type: "buttons", label: msg("Buttons"), icon: "⬢", description: msg("Link buttons (Discord, WOM, anything)."), make: () => ({ type: "buttons", items: [{ label: "Join our Discord", href: "https://" }] }) },
  { type: "image", label: msg("Image"), icon: "🖼", description: msg("A banner or screenshot."), make: () => ({ type: "image", url: "" }) },
  { type: "divider", label: msg("Divider"), icon: "—", description: msg("Spacing with an optional rule."), make: () => ({ type: "divider", size: "md", rule: true }) },
  { type: "custom_html", label: msg("Custom HTML"), icon: "‹›", description: msg("Power-user markup (sanitized on save)."), make: () => ({ type: "custom_html", source: "", html: "" }) },
];

export const BLOCK_META: Record<string, { label: string; icon: string; description: string }> =
  Object.fromEntries(BLOCK_CATALOG.map((b) => [b.type, b]));

/** Checkbox labels for the stat tiles block. */
const STAT_LABELS: Record<string, string> = {
  members: msg("members"),
  monthly_loot: msg("monthly loot"),
  rank: msg("rank"),
  top_player: msg("top player"),
};

let blockSeq = 0;
export function newBlockId(): string {
  blockSeq += 1;
  return `b${Date.now().toString(36)}${blockSeq}`;
}

/** Collapsible list of the group-data placeholders authors can paste into
 *  text and custom HTML. */
function TokenReference() {
  const t = useT();
  return (
    <details className="border-osrs-bronze/30 mt-2 rounded border p-2">
      <summary className="text-osrs-parchment-dark/80 cursor-pointer text-xs font-medium">
        {t("Insert live clan data ({count} placeholders)", { count: SITE_TOKENS.length })}
      </summary>
      <p className="text-osrs-parchment-dark/60 mt-2 text-[11px]">
        {t(
          "Paste any of these into your content and it is replaced with your clan's live values when the page renders.",
        )}
      </p>
      <ul className="mt-2 space-y-1">
        {SITE_TOKENS.map((tok) => (
          <li key={tok.token} className="flex items-baseline justify-between gap-2 text-[11px]">
            <code className="text-osrs-gold-bright">{tok.token}</code>
            <span className="text-osrs-parchment-dark/60 text-right">{t(tok.label)}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function BlockForm({
  block,
  onChange,
  groupId,
}: {
  block: Block;
  onChange: (b: Block) => void;
  groupId: number;
}) {
  const t = useT();
  const set = (key: string, value: unknown) => onChange({ ...block, [key]: value });
  const type = block.type as string;

  switch (type) {
    case "hero":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("Heading")}>
            <Input
              value={(block.heading as string) ?? ""}
              maxLength={80}
              onChange={(e) => set("heading", e.target.value)}
            />
          </Field>
          <Field label={t("Tagline (optional)")}>
            <Input
              value={(block.tagline as string) ?? ""}
              maxLength={200}
              onChange={(e) => set("tagline", e.target.value || undefined)}
            />
          </Field>
          <Field label={t("Image URL (optional; defaults to the group icon)")}>
            <Input
              value={(block.image_url as string) ?? ""}
              maxLength={300}
              onChange={(e) => set("image_url", e.target.value || undefined)}
            />
          </Field>
        </div>
      );
    case "markdown":
      return (
        <div>
          <Field label={t("Markdown")}>
            <Textarea
              className="min-h-32 font-mono text-xs"
              value={(block.body as string) ?? ""}
              maxLength={8000}
              onChange={(e) => set("body", e.target.value)}
            />
          </Field>
          <TokenReference />
        </div>
      );
    case "stats_row": {
      const chosen = new Set((block.stats as string[]) ?? []);
      const toggle = (k: string) => {
        const next = new Set(chosen);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        set("stats", Array.from(next));
      };
      return (
        <div className="flex flex-wrap gap-3 text-sm">
          {(["members", "monthly_loot", "rank", "top_player"] as const).map((k) => (
            <label key={k} className="flex items-center gap-1.5">
              <input type="checkbox" checked={chosen.has(k)} onChange={() => toggle(k)} />
              {t(STAT_LABELS[k] ?? k.replace("_", " "))}
            </label>
          ))}
        </div>
      );
    }
    case "top_players":
    case "recent_drops":
    case "boss_activity":
    case "leaderboard":
    case "announcements":
    case "wom_achievements":
      return (
        <Field label={t("How many entries")}>
          <QuantityInput
            className={numField}
            min={3}
            max={25}
            value={(block.limit as number) ?? 10}
            onChange={(limit) => set("limit", limit)}
          />
        </Field>
      );
    case "image":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("Image URL")}>
            <Input
              value={(block.url as string) ?? ""}
              maxLength={300}
              onChange={(e) => set("url", e.target.value)}
            />
          </Field>
          <Field label={t("Alt text")}>
            <Input
              value={(block.alt as string) ?? ""}
              maxLength={200}
              onChange={(e) => set("alt", e.target.value || undefined)}
            />
          </Field>
          <Field label={t("Caption (optional)")}>
            <Input
              value={(block.caption as string) ?? ""}
              maxLength={300}
              onChange={(e) => set("caption", e.target.value || undefined)}
            />
          </Field>
        </div>
      );
    case "buttons": {
      const items = (block.items as Array<{ label: string; href: string }>) ?? [];
      const update = (i: number, k: "label" | "href", v: string) => {
        const next = items.map((item, j) => (j === i ? { ...item, [k]: v } : item));
        set("items", next);
      };
      return (
        <div className="space-y-2">
          {items.map((item, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <Input
                className="w-40"
                placeholder={t("Label")}
                maxLength={40}
                value={item.label}
                onChange={(e) => update(i, "label", e.target.value)}
              />
              <Input
                className="flex-1"
                placeholder="https://…"
                maxLength={300}
                value={item.href}
                onChange={(e) => update(i, "href", e.target.value)}
              />
              <button
                type="button"
                className="text-osrs-red text-sm"
                onClick={() => set("items", items.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          ))}
          {items.length < 6 && (
            <button
              type="button"
              className="text-osrs-gold text-sm underline"
              onClick={() => set("items", [...items, { label: "", href: "https://" }])}
            >
              {t("+ add button")}
            </button>
          )}
        </div>
      );
    }
    case "lootboard":
      return (
        <Field label={t("Period")}>
          <Select
            value={(block.period as string) ?? "month"}
            onChange={(e) => set("period", e.target.value)}
          >
            <option value="month">{t("This month")}</option>
            <option value="week">{t("This week")}</option>
            <option value="all">{t("All time")}</option>
          </Select>
        </Field>
      );
    case "recap":
      return (
        <Field label={t("Period")}>
          <Select
            value={(block.period as string) ?? "month"}
            onChange={(e) => set("period", e.target.value)}
          >
            <option value="month">{t("Latest monthly recap")}</option>
            <option value="year">{t("Latest yearly recap")}</option>
          </Select>
        </Field>
      );
    case "pb_board": {
      const selections =
        (block.bosses as Array<{ npc_id: number; name?: string; team_sizes: string[] }>) ??
        (block.boss_id ? [{ npc_id: block.boss_id as number, team_sizes: [] }] : []);
      return (
        <PbBossSelect
          groupId={groupId}
          value={selections}
          onChange={(next) => onChange({ ...block, bosses: next, boss_id: undefined })}
        />
      );
    }
    case "member_roster":
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t("Members shown")}>
              <QuantityInput
                className={numField}
                min={5}
                max={100}
                value={(block.limit as number) ?? 25}
                onChange={(limit) => set("limit", limit)}
              />
            </Field>
            <Field label={t("Default sort")}>
              <Select
                value={(block.sort as string) ?? "monthly"}
                onChange={(e) => set("sort", e.target.value)}
              >
                <option value="monthly">{t("Loot this month")}</option>
                <option value="all_time">{t("Loot all time")}</option>
                <option value="name">{t("Name (A–Z)")}</option>
              </Select>
            </Field>
            <Field label={t("Layout")}>
              <Select
                value={(block.layout as string) ?? "cards"}
                onChange={(e) => set("layout", e.target.value)}
              >
                <option value="cards">{t("Cards")}</option>
                <option value="table">{t("Table")}</option>
              </Select>
            </Field>
          </div>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={(block.show_rank as boolean) ?? true}
              onChange={(e) => set("show_rank", e.target.checked)}
            />
            {t("Show clan rank (by loot this month)")}
          </label>
          <label className="flex items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={(block.sortable as boolean) ?? true}
              onChange={(e) => set("sortable", e.target.checked)}
            />
            {t("Let visitors re-sort the list")}
          </label>
          <p className="text-osrs-parchment-dark/60 text-[11px]">
            {t("Requires the public member roster toggle in Appearance.")}
          </p>
        </div>
      );
    case "event_standings":
      return (
        <Field label={t("Event id (blank = your newest active event)")}>
          <Input
            type="number"
            className="w-40"
            value={(block.event_id as number) ?? ""}
            onChange={(e) =>
              set("event_id", e.target.value === "" ? undefined : Number(e.target.value))
            }
          />
        </Field>
      );
    case "npc_board":
      return (
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("Boss NPC id")}>
            <Input
              type="number"
              className="w-32"
              value={(block.npc_id as number) || ""}
              onChange={(e) => set("npc_id", Number(e.target.value) || 0)}
            />
          </Field>
          <Field label={t("Period")}>
            <Select
              value={(block.period as string) ?? "month"}
              onChange={(e) => set("period", e.target.value)}
            >
              <option value="month">{t("This month")}</option>
              <option value="all">{t("All time")}</option>
            </Select>
          </Field>
          <Field label={t("Entries")}>
            <QuantityInput
              className={numField}
              min={3}
              max={25}
              value={(block.limit as number) ?? 10}
              onChange={(limit) => set("limit", limit)}
            />
          </Field>
        </div>
      );
    case "divider":
      return (
        <div className="flex items-center gap-4 text-sm">
          <Field label={t("Size")}>
            <Select
              value={(block.size as string) ?? "md"}
              onChange={(e) => set("size", e.target.value)}
            >
              <option value="sm">{t("Small")}</option>
              <option value="md">{t("Medium")}</option>
              <option value="lg">{t("Large")}</option>
            </Select>
          </Field>
          <label className="mt-5 flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={(block.rule as boolean) ?? true}
              onChange={(e) => set("rule", e.target.checked)}
            />
            {t("show line")}
          </label>
        </div>
      );
    case "custom_html":
      return (
        <div>
          <Field label={t("HTML source (sanitized on save — scripts, forms and styles are stripped)")}>
            <Textarea
              className="min-h-40 font-mono text-xs"
              value={(block.source as string) ?? ""}
              onChange={(e) => set("source", e.target.value)}
            />
          </Field>
          <p className="text-osrs-parchment-dark/60 mt-1 text-xs">
            {t(
              "Allowed: headings, text, lists, tables, images and https links. The saved result is what renders — use the draft preview to see it exactly.",
            )}
          </p>
          <TokenReference />
        </div>
      );
    default:
      return (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t("This block type has no editable settings here yet.")}
        </p>
      );
  }
}
