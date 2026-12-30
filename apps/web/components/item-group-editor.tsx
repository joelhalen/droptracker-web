"use client";

import type { EventMetaEntry } from "@droptracker/api-types";
import {
  ItemNpcPicker,
  type BossImportApi,
  type PickerEntry,
} from "@/components/item-npc-picker";
import { QuantityInput } from "@/components/quantity-input";
import type { GroupDraft } from "@/lib/event-item-groups";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 rounded border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-osrs-gold/60";

/** Editable list of all-of / any-of / different-items requirement groups
 * (shared between the "Combined requirements" mode and each path of an
 * "Either-or" task). */
export function GroupListEditor({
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
