"use client";

import { searchEventNpcs } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { ItemNpcPicker } from "@/components/item-npc-picker";
import { fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import { lootRushRulesFrom, type LootRushDraft } from "@/lib/loot-rush";

export {
  DEFAULT_LOOT_RUSH_DRAFT,
  lootRushDraftFrom,
  lootRushRulesFrom,
  type LootRushDraft,
} from "@/lib/loot-rush";

export function LootRushRulesForm({
  groupId,
  value,
  onChange,
  disabled = false,
  lockRules = false,
  rotating = false,
}: {
  groupId: number;
  value: LootRushDraft;
  onChange: (next: LootRushDraft) => void;
  disabled?: boolean;
  lockRules?: boolean;
  rotating?: boolean;
}) {
  const t = useT();
  const set = (patch: Partial<LootRushDraft>) => onChange({ ...value, ...patch });
  const valid = lootRushRulesFrom(value).success;
  return (
    <div className="space-y-4 text-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1">
          {t("Win condition")}
          <select
            className={fieldInputClass}
            disabled={disabled || lockRules}
            value={value.ranking}
            onChange={(e) => set({ ranking: e.target.value as LootRushDraft["ranking"] })}
          >
            <option value="total_gp">{t("Loot Rush · total GP")}</option>
            <option value="largest_drop">{t("Jackpot · largest drop")}</option>
          </select>
        </label>
        <label className="grid gap-1">
          {t("Competitors")}
          <select
            className={fieldInputClass}
            disabled={disabled || lockRules}
            value={value.competitors}
            onChange={(e) => set({ competitors: e.target.value as LootRushDraft["competitors"] })}
          >
            <option value="individual">{t("Players")}</option>
            <option value="team">{t("Teams")}</option>
          </select>
        </label>
        <label className="grid gap-1">
          {t("Drop credit")}
          <select
            className={fieldInputClass}
            disabled={disabled || lockRules}
            value={value.credit}
            onChange={(e) => set({ credit: e.target.value as LootRushDraft["credit"] })}
          >
            <option value="full_value">{t("Full value to looter")}</option>
            <option value="recorded_shares">{t("Recorded shares")}</option>
          </select>
        </label>
        {!rotating && (
          <label className="grid gap-1">
            {t("Loot sources")}
            <select
              className={fieldInputClass}
              disabled={disabled}
              value={value.all ? "all" : "selected"}
              onChange={(e) => set({ all: e.target.value === "all" })}
            >
              <option value="all">{t("All tracked sources")}</option>
              <option value="selected">{t("Selected bosses")}</option>
            </select>
          </label>
        )}
      </div>
      {!rotating && !value.all && (
        <ItemNpcPicker
          kind="npc"
          selected={value.selected}
          disabled={disabled}
          onChange={(selected) => set({ selected })}
          search={(q) => searchEventNpcs(groupId, q)}
        />
      )}
      <div aria-live="polite" className="bg-osrs-surface-2 space-y-2 rounded-lg p-4">
        <p>
          {value.competitors === "team" ? t("Teams") : t("Players")} ·{" "}
          {value.ranking === "total_gp" ? t("Total GP") : t("Largest drop")} ·{" "}
          {rotating
            ? t("Boss rotation")
            : value.all
              ? t("All tracked sources")
              : value.selected.map((p) => p.name).join(", ")}
        </p>
        {value.credit === "recorded_shares" ? (
          <>
            <p>
              {t(
                "Shares follow your clan's split tracking: when a drop is split, the looter and each clan member in the split get one share. Needs split tracking turned on.",
              )}
            </p>
            {value.competitors === "team" && (
              <p>{t("Teammates’ shares of the same drop count together.")}</p>
            )}
          </>
        ) : (
          <p>{t("The looter receives the full stack value.")}</p>
        )}
        {!rotating && !valid && <p>{t("Choose at least one boss with a valid NPC ID.")}</p>}
      </div>
    </div>
  );
}
