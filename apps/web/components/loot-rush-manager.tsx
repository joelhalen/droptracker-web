"use client";

import { useEffect, useState } from "react";
import type { EventDetail, LootRushConfig, LootRushEdit } from "@droptracker/api-types";
import {
  editLootRushTracking,
  fetchLootRushConfig,
  searchEventNpcs,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { ItemNpcPicker } from "@/components/item-npc-picker";
import { TimezoneNote } from "@/components/local-time";
import { Button, fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import {
  lootRushDraftFrom,
  lootRushRulesFrom,
  LootRushRulesForm,
  type LootRushDraft,
} from "./loot-rush-setup";

type Slot = { start: string; end: string; selected: LootRushDraft["selected"] };

function local(unix?: number | null) {
  if (!unix) return "";
  const d = new Date(unix * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function parseSlots(slots: Slot[], event: EventDetail) {
  const result: LootRushEdit["slots"] = [];
  let previous = event.starts_at;
  for (const slot of slots) {
    const start = new Date(slot.start).getTime() / 1000;
    const end = new Date(slot.end).getTime() / 1000;
    const ids = slot.selected.map((npc) => npc.id).filter((id): id is number => !!id);
    if (
      previous == null ||
      !event.ends_at ||
      !(previous <= start && start < end && end <= event.ends_at) ||
      !ids.length ||
      ids.length !== slot.selected.length
    )
      return null;
    result.push({ start, end, sources: { mode: "selected", npc_ids: [ids[0]!, ...ids.slice(1)] } });
    previous = end;
  }
  return result;
}

export function LootRushManager({ groupId, event }: { groupId: number; event: EventDetail }) {
  const t = useT();
  const [draft, setDraft] = useState<LootRushDraft | null>(null);
  const [revision, setRevision] = useState(0);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [reveal, setReveal] = useState<LootRushEdit["reveal"]>("slot");
  const [scope, setScope] = useState<"future" | "all">("future");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const live = event.status === "active";
  const locked = event.status === "past" || (live && !event.allow_live_edits);
  const disabled = locked || saving;
  const rotating = slots.length > 0;

  function populate(
    config: LootRushConfig["config"],
    names: Record<string, string>,
    tracking: LootRushConfig["tracking"],
  ) {
    setDraft(lootRushDraftFrom(config, names));
    setRevision(tracking?.revision ?? 0);
    setReveal(tracking?.reveal ?? "slot");
    setSlots(
      (tracking?.slots ?? []).map((slot) => ({
        start: local(slot.start),
        end: local(slot.end),
        selected: config
          ? lootRushDraftFrom({ ...config, sources: slot.sources }, names).selected
          : [],
      })),
    );
    setScope("future");
  }

  useEffect(() => {
    let cancelled = false;
    setError("");
    setDraft(null);
    setSaved(false);
    fetchLootRushConfig(groupId, event.id)
      .then((res) => {
        if (cancelled) return;
        if (!res.ok || (!res.config && event.status !== "draft")) {
          setError(res.ok ? t("Couldn't load the current settings.") : res.message);
          return;
        }
        populate(res.config, res.npcNames, res.tracking);
      })
      .catch(() => {
        if (!cancelled) setError(t("Couldn't load the current settings."));
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, event.id, event.status, reload, t]);

  if (!draft)
    return error ? (
      <div role="alert">
        {error} <Button onClick={() => setReload(reload + 1)}>{t("Try again")}</Button>
      </div>
    ) : (
      <p>{t("Loading…")}</p>
    );
  const parsed = lootRushRulesFrom(rotating ? { ...draft, all: true } : draft);
  const rotation = parseSlots(slots, event);
  const updateSlot = (index: number, patch: Partial<Slot>) =>
    setSlots(slots.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const add = () =>
    setSlots([
      ...slots,
      {
        start: slots.at(-1)?.end || local(event.starts_at),
        end: local(event.ends_at),
        selected: [],
      },
    ]);
  async function save() {
    if (!parsed.success || !rotation || disabled) return;
    if (
      live &&
      !window.confirm(
        scope === "all"
          ? t(
              "Recalculate all scores from the event start? This can remove previously credited drops.",
            )
          : t("Apply these bosses from now on? Earlier drops keep their original rules."),
      )
    )
      return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await editLootRushTracking(groupId, event.id, {
        revision,
        reveal,
        scope: live ? scope : "draft",
        rules: parsed.data,
        slots: rotation,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      populate(res.result.config, res.result.npc_names, res.result.tracking);
      setSaved(true);
    } catch {
      setError(t("Could not save tracking. Reload and try again."));
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="space-y-4 text-sm" onChange={() => setSaved(false)}>
      <h3 className="text-osrs-gold text-lg font-semibold">{t("Loot Rush")}</h3>
      {locked && (
        <p>
          {live
            ? t("Enable live edits in General to change tracked bosses.")
            : t("This event has ended. Tracking is locked.")}
        </p>
      )}
      <LootRushRulesForm
        groupId={groupId}
        value={draft}
        onChange={(v) => {
          setSaved(false);
          setDraft(v);
        }}
        disabled={disabled}
        lockRules={live}
        rotating={rotating}
      />
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={rotating}
          disabled={disabled}
          onChange={() => (rotating ? setSlots([]) : add())}
        />
        {t("Boss rotation")}
      </label>
      {rotating && (
        <>
          <p>{t("Slots share one leaderboard. Scoring pauses between slots.")}</p>
          <TimezoneNote />
          <label className="grid gap-1">
            {t("Reveal bosses")}
            <select
              className={fieldInputClass}
              value={reveal}
              disabled={disabled}
              onChange={(e) => setReveal(e.target.value === "event" ? "event" : "slot")}
            >
              <option value="slot">{t("When each slot starts")}</option>
              <option value="event">{t("Show the full rotation at event start")}</option>
            </select>
          </label>
          {slots.map((slot, i) => (
            <fieldset key={i} className="bg-osrs-surface-2 space-y-3 rounded-lg p-4">
              <legend>
                {t("Boss rotation")} · {i + 1}
              </legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["start", "end"] as const).map((key) => (
                  <label key={key} className="grid min-w-0 gap-1">
                    {key === "start" ? t("Starts") : t("Ends")}
                    <input
                      type="datetime-local"
                      disabled={disabled}
                      className={fieldInputClass}
                      min={local(event.starts_at)}
                      max={local(event.ends_at)}
                      value={slot[key]}
                      onChange={(e) => updateSlot(i, { [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <ItemNpcPicker
                kind="npc"
                selected={slot.selected}
                disabled={disabled}
                onChange={(selected) => {
                  setSaved(false);
                  updateSlot(i, { selected });
                }}
                search={(q) => searchEventNpcs(groupId, q)}
              />
              {!locked && (
                <Button
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    setSaved(false);
                    setSlots(slots.filter((_, j) => j !== i));
                  }}
                >
                  {t("Remove slot")}
                </Button>
              )}
            </fieldset>
          ))}
          {!locked && (
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => {
                setSaved(false);
                add();
              }}
            >
              {t("Add slot")}
            </Button>
          )}
          {!rotation && (
            <p role="alert">
              {t("Choose bosses and enter ordered, non-overlapping slots within the event dates.")}
            </p>
          )}
        </>
      )}
      {live && !locked && (
        <label className="grid gap-1">
          {t("Apply changes")}
          <select
            className={fieldInputClass}
            disabled={saving}
            value={scope}
            onChange={(e) => setScope(e.target.value === "all" ? "all" : "future")}
          >
            <option value="future">{t("From now on")}</option>
            <option value="all">{t("Recalculate from event start")}</option>
          </select>
        </label>
      )}
      {!locked && (
        <Button disabled={saving || !parsed.success || !rotation} onClick={save}>
          {t("Save changes")}
        </Button>
      )}
      {error && <p role="alert">{error}</p>}
      {saved && (
        <p role="status">
          {live ? t("Saved. Standings will update as drops are processed.") : t("Saved")}
        </p>
      )}
    </div>
  );
}
