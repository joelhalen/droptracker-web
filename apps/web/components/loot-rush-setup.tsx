"use client";

import { useState } from "react";
import { LootRushRulesSchema, type LootRushRules } from "@droptracker/api-types";
import { searchEventNpcs } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { ItemNpcPicker, type PickerEntry } from "@/components/item-npc-picker";
import { Card, fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";

export function LootRushSetup({ groupId }: { groupId: number }) {
  const t = useT();
  const [ranking, setRanking] = useState<LootRushRules["ranking"]>("total_gp");
  const [credit, setCredit] = useState<LootRushRules["credit"]>("full_value");
  const [competitors, setCompetitors] = useState<LootRushRules["competitors"]>("individual");
  const [all, setAll] = useState(true);
  const [selected, setSelected] = useState<PickerEntry[]>([]);
  const [name, setName] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const rules = LootRushRulesSchema.safeParse({
    version: 1,
    ranking,
    credit,
    competitors,
    sources: all ? { mode: "all" } : { mode: "selected", npc_ids: selected.map((p) => p.id) },
  });
  const ready = rules.success && name.trim() && start && end && start < end;
  const draft = ready
    ? {
        name: name.trim(),
        group_id: groupId,
        kind: "loot_rush",
        mode: "standard",
        starts_at: Date.parse(start + "Z") / 1000,
        ends_at: Date.parse(end + "Z") / 1000,
        config: rules.data,
      }
    : null;
  return (
    <Card as="details">
      <summary className="text-osrs-gold cursor-pointer font-semibold">
        {t("Loot Rush · staff preview")}
      </summary>
      <form className="mt-4 space-y-4 text-sm" onSubmit={(e) => e.preventDefault()}>
        <p>
          {t("Preview and download a draft. Event creation is disabled. Changes stay in this tab.")}
        </p>
        <label className="grid gap-1">
          {t("Event name")}
          <input
            className={fieldInputClass}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1">
            {t("Start (UTC)")}
            <input
              type="datetime-local"
              className={fieldInputClass}
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            {t("End (UTC)")}
            <input
              type="datetime-local"
              className={fieldInputClass}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            {t("Win condition")}
            <select
              className={fieldInputClass}
              value={ranking}
              onChange={(e) => setRanking(e.target.value as typeof ranking)}
            >
              <option value="total_gp">{t("Loot Rush · total GP")}</option>
              <option value="largest_drop">{t("Jackpot · largest drop")}</option>
            </select>
          </label>
          <label className="grid gap-1">
            {t("Competitors")}
            <select
              className={fieldInputClass}
              value={competitors}
              onChange={(e) => setCompetitors(e.target.value as typeof competitors)}
            >
              <option value="individual">{t("Players")}</option>
              <option value="team">{t("Teams")}</option>
            </select>
          </label>
          <label className="grid gap-1">
            {t("Drop credit")}
            <select
              className={fieldInputClass}
              value={credit}
              onChange={(e) => setCredit(e.target.value as typeof credit)}
            >
              <option value="full_value">{t("Full value to looter")}</option>
              <option value="recorded_shares">{t("Recorded shares")}</option>
            </select>
          </label>
          <label className="grid gap-1">
            {t("Loot sources")}
            <select
              className={fieldInputClass}
              value={all ? "all" : "selected"}
              onChange={(e) => setAll(e.target.value === "all")}
            >
              <option value="all">{t("All tracked sources")}</option>
              <option value="selected">{t("Selected bosses")}</option>
            </select>
          </label>
        </div>
        {!all && (
          <ItemNpcPicker
            kind="npc"
            selected={selected}
            onChange={setSelected}
            search={(q) => searchEventNpcs(groupId, q)}
          />
        )}
        <div aria-live="polite" className="bg-osrs-surface-2 space-y-2 rounded-lg p-4">
          <h3 className="text-osrs-gold font-semibold">{name.trim() || t("Event preview")}</h3>
          <p>
            {competitors === "team" ? t("Teams") : t("Players")} ·{" "}
            {ranking === "total_gp" ? t("Total GP") : t("Largest drop")} ·{" "}
            {all ? t("All tracked sources") : selected.map((p) => p.name).join(", ")}
          </p>
          {credit === "recorded_shares" ? (
            <>
              <p>{t("Requires clan split tracking. Unresolved shares wait for staff review.")}</p>
              {competitors === "team" && (
                <p>{t("Teammates’ shares of the same drop count together.")}</p>
              )}
            </>
          ) : (
            <p>{t("The looter receives the full stack value.")}</p>
          )}
          {!rules.success && <p>{t("Choose at least one boss with a valid NPC ID.")}</p>}
          {start && end && start >= end && <p>{t("End must be later than start.")}</p>}
        </div>
        {draft ? (
          <a
            className="text-osrs-gold underline"
            download={"loot-rush-" + groupId + ".json"}
            href={
              "data:application/json;charset=utf-8," +
              encodeURIComponent(JSON.stringify(draft, null, 2))
            }
          >
            {t("Download draft")}
          </a>
        ) : (
          <p>{t("Complete the name, dates and rules to download a draft.")}</p>
        )}
      </form>
    </Card>
  );
}
