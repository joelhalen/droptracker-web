"use client";

/** The Boss of the Week drop bonus: pick how drops score, pick the items, set
 * their points. Saves a `task` bonus rule (lib/drop-bonus holds the mapping);
 * nothing is sent until the competition step itself is saved. */

import { useEffect, useMemo, useState } from "react";
import type { EventMetaEntry } from "@droptracker/api-types";
import {
  fetchNpcDropItems,
  resolveEventMetaNames,
  searchEventItems,
  searchEventNpcs,
  searchEventPets,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { NameSearch } from "@/components/event-task-form";
import { GroupListEditor } from "@/components/item-group-editor";
import { ItemNpcPicker, type PickerEntry } from "@/components/item-npc-picker";
import { QuantityInput } from "@/components/quantity-input";
import { Button } from "@/components/ui";
import {
  DEFAULT_ITEM_POINTS,
  draftFromRule,
  DROP_MODE_HELP,
  DROP_MODE_LABELS,
  DROP_MODES,
  dropBonusExample,
  dropBonusProblem,
  emptyDropBonus,
  MAX_DROP_LIMIT,
  paysOnce,
  pricesEachItem,
  ringSwitchApplies,
  ruleFromDraft,
  type BonusRuleInput,
  type DropBonusDraft,
  type DropMode,
} from "@/lib/drop-bonus";
import { emptyPathDraft, type PathDraft } from "@/lib/event-item-groups";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-osrs-gold/60";
const small =
  "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-1.5 text-xs";

function ItemIcon({ id }: { id: number | null | undefined }) {
  if (id == null) return <span className="inline-block size-6 shrink-0" />;
  return (
    <img
      src={`/img/itemdb/${id}.png`}
      alt=""
      className="size-6 shrink-0 object-contain"
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
      }}
    />
  );
}

/** What the raced bosses drop, by name: ids for icons and the drop rates. */
function useBossDrops(groupId: number | null, npcs: string[]) {
  const [drops, setDrops] = useState<EventMetaEntry[] | null>(null);
  const key = npcs.join("|");
  useEffect(() => {
    let cancelled = false;
    setDrops(null);
    (async () => {
      const bosses = await resolveEventMetaNames(groupId, "npc", npcs);
      const tables = await Promise.all(
        bosses.map((b) => fetchNpcDropItems(groupId, b.id).catch(() => [] as EventMetaEntry[])),
      );
      const byName = new Map<string, EventMetaEntry>();
      for (const e of tables.flat()) {
        const had = byName.get(e.name);
        // Two raced bosses can drop one item at different rates: show neither.
        if (!had) byName.set(e.name, e);
        else if (had.rate !== e.rate) byName.set(e.name, { ...had, rate: null });
      }
      if (!cancelled)
        setDrops([...byName.values()].sort((a, b) => a.name.localeCompare(b.name)));
    })().catch(() => !cancelled && setDrops([]));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, key]);
  return drops;
}

export function DropBonusForm({
  groupId,
  npcs,
  rule,
  onSubmit,
  onCancel,
}: {
  groupId: number | null;
  /** The raced bosses: drops only count from these. */
  npcs: string[];
  /** Present = editing this rule; absent = a new bonus. */
  rule?: BonusRuleInput;
  onSubmit: (rule: BonusRuleInput) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [d, setD] = useState<DropBonusDraft>(() => (rule ? draftFromRule(rule) : emptyDropBonus()));
  const patch = (p: Partial<DropBonusDraft>) => setD((prev) => ({ ...prev, ...p }));
  const drops = useBossDrops(groupId, npcs);
  const dropByName = useMemo(() => new Map((drops ?? []).map((e) => [e.name, e])), [drops]);
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [bulkPoints, setBulkPoints] = useState(DEFAULT_ITEM_POINTS);
  const [legacy] = useState(() => d.mode === "points_goal");

  // Icons for items saved by name only and not on the boss's own table.
  const unknown = d.items.filter((i) => i.id == null && !dropByName.has(i.name)).map((i) => i.name);
  const unknownKey = drops ? unknown.join("|") : "";
  useEffect(() => {
    if (!unknownKey) return;
    let cancelled = false;
    resolveEventMetaNames(groupId, "item", unknownKey.split("|"))
      .then((rows) => {
        if (cancelled || !rows.length) return;
        const ids = new Map(rows.map((r) => [r.name, r.id]));
        setD((prev) => ({
          ...prev,
          items: prev.items.map((i) =>
            i.id == null && ids.has(i.name) ? { ...i, id: ids.get(i.name) } : i,
          ),
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [unknownKey, groupId]);

  const picked = new Set(d.items.map((i) => i.name));
  const addItem = (e: { name: string; id?: number | null }) => {
    if (picked.has(e.name)) return;
    patch({ items: [...d.items, { name: e.name, id: e.id, points: DEFAULT_ITEM_POINTS }] });
  };
  const removeItem = (name: string) => patch({ items: d.items.filter((i) => i.name !== name) });
  const setItem = (name: string, p: Partial<PickerEntry>) =>
    patch({ items: d.items.map((i) => (i.name === name ? { ...i, ...p } : i)) });

  const listMode = d.mode !== "groups" && d.mode !== "any_path";
  const priced = pricesEachItem(d) || d.mode === "points_goal";
  const problem = dropBonusProblem(d, t);
  const example = problem ? null : dropBonusExample(d, t);
  const modes: DropMode[] = legacy ? [...DROP_MODES, "points_goal"] : [...DROP_MODES];

  const shown = (drops ?? []).filter((e) =>
    e.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const SHORT = 24;
  // Rares first: they are what a bonus is usually for.
  const rarity = (e: EventMetaEntry) => {
    const m = /1 in ([\d,.]+)/.exec(e.rate ?? "");
    return m ? parseFloat(m[1]!.replace(/,/g, "")) : 0;
  };
  const chips = [...shown].sort((a, b) => rarity(b) - rarity(a) || a.name.localeCompare(b.name));
  const visible = showAll || filter ? chips : chips.slice(0, SHORT);

  const searchItems = (q: string) => searchEventItems(groupId, q);
  const groupEditor = {
    search: searchItems,
    resolve: (names: string[]) => resolveEventMetaNames(groupId, "item", names),
    bossImport: {
      searchNpcs: (q: string) => searchEventNpcs(groupId, q),
      fetchDrops: (id: number) => fetchNpcDropItems(groupId, id),
    },
    searchPets: (q: string) => searchEventPets(groupId, q),
  };
  const patchPath = (pi: number, p: Partial<PathDraft>) =>
    patch({ paths: d.paths.map((x, i) => (i === pi ? { ...x, ...p } : x)) });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) onSubmit(ruleFromDraft(d));
      }}
      className="grid gap-4"
    >
      <label className="grid max-w-sm gap-1 text-sm">
        <span className="text-osrs-parchment-dark/80">{t("Bonus name (optional)")}</span>
        <input
          value={d.name}
          maxLength={120}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder={t("e.g. Zulrah uniques")}
          className={field}
        />
      </label>

      <fieldset className="grid gap-2">
        <legend className="text-osrs-parchment mb-1 text-sm font-medium">
          {t("How do drops score?")}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup">
          {modes.map((m) => (
            <label
              key={m}
              className={`flex cursor-pointer items-start gap-2 rounded border p-2.5 text-sm ${
                d.mode === m
                  ? "border-osrs-gold bg-osrs-gold/10"
                  : "border-osrs-bronze/30 hover:border-osrs-bronze"
              }`}
            >
              <input
                type="radio"
                name="drop-bonus-mode"
                checked={d.mode === m}
                onChange={() => patch({ mode: m })}
                className="mt-0.5"
              />
              <span>
                <span className="text-osrs-parchment">{t(DROP_MODE_LABELS[m])}</span>
                <span className="text-osrs-parchment-dark/60 block text-xs">
                  {t(DROP_MODE_HELP[m])}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {listMode && (
        <div className="grid gap-2">
          <span className="text-osrs-parchment text-sm font-medium">{t("Items")}</span>
          {drops === null ? (
            <p className="text-osrs-parchment-dark/50 text-xs">{t("Loading the boss's drops…")}</p>
          ) : drops.length > 0 ? (
            <div className="border-osrs-bronze/30 bg-osrs-brown-dark/40 grid gap-2 rounded border p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-osrs-parchment-dark/80 text-xs">
                  {t("Drops from {boss}. Click to add or remove.", { boss: npcs.join(", ") })}
                </span>
                {drops.length > SHORT && (
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder={t("Filter drops…")}
                    className={`${field} max-w-40 px-2 py-1 text-xs`}
                  />
                )}
              </div>
              <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
                {visible.map((e) => {
                  const on = picked.has(e.name);
                  return (
                    <button
                      key={e.name}
                      type="button"
                      aria-pressed={on}
                      onClick={() => (on ? removeItem(e.name) : addItem(e))}
                      title={e.rate ?? undefined}
                      className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${
                        on
                          ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                          : "border-osrs-bronze/30 text-osrs-parchment-dark/90 hover:border-osrs-bronze"
                      }`}
                    >
                      <ItemIcon id={e.id} />
                      {e.name}
                    </button>
                  );
                })}
                {!visible.length && (
                  <span className="text-osrs-parchment-dark/50 text-xs">{t("No drops match.")}</span>
                )}
              </div>
              {!filter && chips.length > SHORT && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="text-osrs-gold-bright justify-self-start text-xs hover:underline"
                >
                  {showAll ? t("Show fewer") : t("Show all {count} drops", { count: chips.length })}
                </button>
              )}
            </div>
          ) : null}
          <div className="max-w-sm">
            <NameSearch
              placeholder={t("Search any item…")}
              search={searchItems}
              iconBase="itemdb"
              onPick={addItem}
            />
          </div>

          {d.items.length > 0 && (
            <div className="border-osrs-bronze/30 overflow-x-auto rounded border">
              <table className="w-full text-sm">
                <thead className="text-osrs-parchment-dark/60 bg-osrs-brown-dark/40 text-left text-xs">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">{t("Item")}</th>
                    <th className="px-2.5 py-1.5 font-medium">{t("Drop rate")}</th>
                    {priced && <th className="px-2.5 py-1.5 font-medium">{t("Points")}</th>}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((i) => {
                    const known = dropByName.get(i.name);
                    return (
                      <tr key={i.name} className="border-osrs-bronze/20 border-t">
                        <td className="px-2.5 py-1.5">
                          <span className="text-osrs-parchment flex items-center gap-2">
                            <ItemIcon id={i.id ?? known?.id} />
                            {i.name}
                          </span>
                          {drops !== null && drops.length > 0 && !known && !i.isPet && (
                            <span className="block text-xs text-amber-500/80">
                              {t("Not on this boss's drop list, so it may never count.")}
                            </span>
                          )}
                        </td>
                        <td className="text-osrs-parchment-dark/60 px-2.5 py-1.5 text-xs">
                          {known?.rate ?? "–"}
                        </td>
                        {priced && (
                          <td className="px-2.5 py-1.5">
                            <QuantityInput
                              min={1}
                              max={1_000_000}
                              value={i.points ?? DEFAULT_ITEM_POINTS}
                              onChange={(points) => setItem(i.name, { points })}
                              aria-label={t("Points one {name} is worth", { name: i.name })}
                              className={`${field} max-w-20 px-2 py-1`}
                            />
                          </td>
                        )}
                        <td className="px-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeItem(i.name)}
                            aria-label={t("Remove {name}", { name: i.name })}
                            className="text-osrs-parchment-dark/60 hover:text-osrs-red px-1.5"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {priced && d.items.length > 2 && (
                <div className="border-osrs-bronze/20 text-osrs-parchment-dark/70 flex items-center gap-2 border-t px-2.5 py-1.5 text-xs">
                  {t("Set all to")}
                  <QuantityInput
                    min={1}
                    value={bulkPoints}
                    onChange={setBulkPoints}
                    aria-label={t("Points for every item")}
                    className={`${field} max-w-20 px-2 py-1`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patch({ items: d.items.map((i) => ({ ...i, points: bulkPoints })) })
                    }
                    className={small}
                  >
                    {t("Apply")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {d.mode === "groups" && (
        <GroupListEditor groups={d.groups} onChange={(groups) => patch({ groups })} {...groupEditor} />
      )}

      {d.mode === "any_path" && (
        <div className="grid gap-2">
          {d.paths.map((p, pi) => (
            <div key={pi} className="grid gap-2">
              {pi > 0 && (
                <span className="text-osrs-gold-bright text-center text-xs font-bold uppercase">
                  {t("or")}
                </span>
              )}
              <div className="border-osrs-gold/25 bg-osrs-brown-dark/20 grid gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="grid grow gap-1 text-sm">
                    <span className="text-osrs-parchment-dark/70 text-xs">
                      {t("Path name (optional, shown to players)")}
                    </span>
                    <input
                      value={p.label}
                      maxLength={80}
                      onChange={(e) => patchPath(pi, { label: e.target.value })}
                      placeholder={pi === 0 ? t("e.g. Full set") : t("e.g. Any 3 uniques")}
                      className={field}
                    />
                  </label>
                  {d.paths.length > 2 && (
                    <button
                      type="button"
                      onClick={() => patch({ paths: d.paths.filter((_, i) => i !== pi) })}
                      className={small}
                    >
                      {t("Remove path")}
                    </button>
                  )}
                </div>
                {p.kind === "points" ? (
                  <>
                    <label className="grid max-w-40 gap-1 text-sm">
                      <span className="text-osrs-parchment-dark/80">{t("Points goal")}</span>
                      <QuantityInput
                        min={1}
                        value={p.need}
                        onChange={(need) => patchPath(pi, { need })}
                        className={field}
                      />
                    </label>
                    <ItemNpcPicker
                      kind="item"
                      withPoints
                      selected={p.items}
                      onChange={(items) => patchPath(pi, { items })}
                      {...groupEditor}
                    />
                  </>
                ) : (
                  <GroupListEditor
                    groups={p.groups}
                    onChange={(groups) => patchPath(pi, { groups })}
                    {...groupEditor}
                  />
                )}
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => patch({ paths: [...d.paths, emptyPathDraft("items")] })}
            className={`${small} justify-self-start`}
          >
            {t("+ Add path")}
          </button>
        </div>
      )}

      <div className="grid gap-3">
        {d.mode === "set" && (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={d.itemPoints}
              onChange={(e) => patch({ itemPoints: e.target.checked })}
              className="mt-0.5"
            />
            <span>
              {t("Also pay points for each item along the way")}
              <span className="text-osrs-parchment-dark/60 block text-xs">
                {t("Each item pays its own points the first time a player gets it.")}
              </span>
            </span>
          </label>
        )}
        <div className="flex flex-wrap items-end gap-4">
          {(d.mode === "number" || d.mode === "points_goal") && (
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">
                {d.mode === "number" ? t("Drops needed") : t("Points goal")}
              </span>
              <QuantityInput
                min={1}
                value={d.need}
                onChange={(need) => patch({ need })}
                className={`${field} max-w-28`}
              />
            </label>
          )}
          {d.mode !== "every" && d.mode !== "different" && (
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">
                {d.mode === "set" ? t("Points for the full set") : t("Bonus points")}
              </span>
              <QuantityInput
                min={1}
                max={1_000_000}
                value={d.points}
                onChange={(points) => patch({ points })}
                className={`${field} max-w-28`}
              />
            </label>
          )}
          {d.mode === "number" && (
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={d.differentOnly}
                onChange={(e) => patch({ differentOnly: e.target.checked })}
              />
              {t("Each item counts once")}
            </label>
          )}
        </div>
        {!paysOnce(d) && d.mode !== "set" && (
          <div className="flex flex-wrap items-end gap-4">
            <label className="grid gap-1 text-sm">
              <span className="text-osrs-parchment-dark/80">
                {pricesEachItem(d) ? t("Most drops scored per player") : t("Most times per player")}
              </span>
              <QuantityInput
                min={1}
                max={MAX_DROP_LIMIT}
                value={d.limit ?? 5}
                disabled={d.limit == null}
                onChange={(limit) => patch({ limit })}
                className={`${field} max-w-28 disabled:opacity-40`}
              />
            </label>
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                checked={d.limit == null}
                onChange={(e) => patch({ limit: e.target.checked ? null : 5 })}
              />
              {t("No limit")}
            </label>
            {pricesEachItem(d) && (
              <p className="text-osrs-parchment-dark/60 w-full text-xs">
                {t("This counts drops, not points. With a limit of 5, a player's first 5 drops score and later ones don't.")}
              </p>
            )}
          </div>
        )}
        {paysOnce(d) && (
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t("Each player can earn this once.")}
          </p>
        )}
        {ringSwitchApplies(d) && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={d.vestigeRings}
              onChange={(e) => patch({ vestigeRings: e.target.checked })}
            />
            {t("Gold rings count as vestiges")}
          </label>
        )}
      </div>

      {example && (
        <p className="border-osrs-gold/30 bg-osrs-gold/5 text-osrs-parchment rounded border p-2.5 text-sm">
          {example}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" disabled={problem !== null}>
          {rule ? t("Update bonus") : t("Add bonus")}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          className="text-osrs-parchment-dark/80 hover:text-osrs-parchment px-2 py-2 text-sm"
        >
          {t("Cancel")}
        </button>
        {problem && <span className="text-osrs-parchment-dark/60 text-xs">{problem}</span>}
      </div>
    </form>
  );
}
