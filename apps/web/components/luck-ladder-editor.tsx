"use client";

import { useState, useEffect, useImperativeHandle, type Ref } from "react";
import {
  LadderChangeSchema,
  type LadderAdmin,
  type LadderChange,
  type EventDetail,
} from "@droptracker/api-types";
import { ladderSettings, searchEventNpcs } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { ItemNpcPicker } from "@/components/item-npc-picker";
import { Button, fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";

type Config = NonNullable<LadderAdmin["config"]>;
type Issue = LadderAdmin["queue"][number];

export function LadderEditor({
  groupId,
  event,
  wizard,
  ref,
}: {
  groupId: number;
  event: Pick<EventDetail, "id" | "formation_mode" | "status">;
  wizard?: boolean;
  ref?: Ref<{ save: () => Promise<boolean> }>;
}) {
  const t = useT();
  const [data, setData] = useState<LadderAdmin>();
  const [rules, setRules] = useState<Config>({ ranking: "richest", quota: "shared", bosses: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [limit, setLimit] = useState(20);
  const solo = event.formation_mode === "solo";
  const live = event.status === "active";
  const past = event.status === "past";
  const dirty = JSON.stringify(data?.config) !== JSON.stringify(rules);
  const unavailable = t("Unable to load Luck Ladder settings.");
  useEffect(() => {
    let cancelled = false;
    ladderSettings(groupId, event.id)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setData(result.data);
        if (result.data.config) setRules(result.data.config);
        setError("");
      })
      .catch(() => {
        if (!cancelled) setError(unavailable);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, event.id, reload, unavailable]);

  async function submit(change: LadderChange) {
    setBusy(true);
    setError("");
    try {
      const result = await ladderSettings(groupId, event.id, change);
      if (!result.ok) {
        setError(result.message);
        return false;
      }
      setData(result.data);
      if (result.data.config) setRules(result.data.config);
      return true;
    } catch {
      setError(t("Could not save changes. Please try again."));
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!data || busy) return false;
    if (!dirty || past) return true;
    const change = LadderChangeSchema.safeParse({ revision: data.revision, config: rules });
    if (!change.success) {
      setError(t("Choose at least one source and enter positive whole targets."));
      return false;
    }
    if (
      live &&
      !window.confirm(
        t(
          "Recalculate from the event start? Lower limits remove later results. Higher limits include previously recorded attempts. Placements can change.",
        ),
      )
    )
      return false;
    return submit(change.data);
  }
  useImperativeHandle(ref, () => ({ save }));
  return (
    <div className="space-y-4 py-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-osrs-gold text-lg font-semibold">
          {t("Luck Ladder")} · {solo ? t("Free-for-all") : t("Teams")}
        </h3>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            if (
              !data ||
              !dirty ||
              !data.config ||
              window.confirm(t("Discard unsaved edits and reload?"))
            )
              setReload((n) => n + 1);
          }}
        >
          {t("Refresh")}
        </Button>
      </div>
      {!data && !error && <p role="status">{t("Loading…")}</p>}
      {data && (
        <>
          <fieldset disabled={busy || past} className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                {t("Win condition")}
                <select
                  className={fieldInputClass}
                  value={rules.ranking}
                  onChange={(e) =>
                    setRules({ ...rules, ranking: e.target.value as Config["ranking"] })
                  }
                >
                  <option value="richest">{t("Richest · highest total GP")}</option>
                  <option value="driest">{t("Driest · lowest total GP")}</option>
                  <option value="highest">{t("Highest single kill or casket")}</option>
                  <option value="lowest">{t("Lowest single kill or casket")}</option>
                </select>
              </label>
              {!solo && (
                <label className="grid gap-1">
                  {t("Team targets")}
                  <select
                    className={fieldInputClass}
                    value={rules.quota}
                    onChange={(e) =>
                      setRules({ ...rules, quota: e.target.value as Config["quota"] })
                    }
                  >
                    <option value="shared">{t("Shared across the team")}</option>
                    <option value="player">{t("Per teammate")}</option>
                  </select>
                </label>
              )}
            </div>
            {!solo && (
              <p>
                {rules.quota === "shared"
                  ? t(
                      "Three teammates in one raid use three attempts. Each contributes their own loot.",
                    )
                  : t(
                      "Everyone must finish each target. Use equal team sizes for comparable totals.",
                    )}
              </p>
            )}
            {!past && (
              <>
                <p>
                  {t(
                    "Search by boss or clue tier, such as Clue Scroll (Hard). Each casket counts when opened.",
                  )}
                </p>
                <ItemNpcPicker
                  kind="npc"
                  selected={rules.bosses}
                  disabled={busy}
                  search={async (q) =>
                    (await searchEventNpcs(groupId, q)).filter((n) => n.id && n.id > 0)
                  }
                  onChange={(selected) =>
                    setRules({
                      ...rules,
                      bosses: selected.flatMap((b) =>
                        b.id
                          ? [
                              {
                                id: b.id,
                                name: b.name,
                                target: rules.bosses.find((x) => x.id === b.id)?.target ?? 1,
                              },
                            ]
                          : [],
                      ),
                    })
                  }
                />
              </>
            )}
            {rules.bosses.map((b) => (
              <label
                key={b.id}
                className="flex items-center justify-between gap-2 rounded bg-osrs-surface-2 p-2"
              >
                <span>
                  {b.name} · {t("Target")}
                </span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className={fieldInputClass + " max-w-28"}
                  value={b.target || ""}
                  onChange={(e) =>
                    setRules({
                      ...rules,
                      bosses: rules.bosses.map((x) =>
                        x.id === b.id ? { ...x, target: Number(e.target.value) } : x,
                      ),
                    })
                  }
                />
              </label>
            ))}
            {!past && !wizard && (
              <Button type="button" disabled={!dirty || busy} onClick={() => void save()}>
                {live ? t("Save and recalculate") : t("Save changes")}
              </Button>
            )}
            {live && (
              <p className="text-osrs-parchment-dark">
                {t("Changes apply from the start and are recorded in the event audit log.")}
              </p>
            )}
          </fieldset>
          {!wizard && (past || live) && (
            <section className="space-y-2">
              <h4 className="font-semibold">
                {t("Review attempts")} · {data.queue.length}
              </h4>
              {dirty && <p>{t("Save or discard changes before reviewing attempts.")}</p>}
              {data.queue.slice(0, limit).map((issue) => (
                <Review
                  key={issue.token}
                  issue={issue}
                  disabled={dirty || busy}
                  decide={(decision) =>
                    void submit({ revision: data.revision, token: issue.token, decision })
                  }
                />
              ))}
              {limit < data.queue.length && (
                <Button type="button" onClick={() => setLimit((n) => n + 20)}>
                  {t("Show more")}
                </Button>
              )}
            </section>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

function Review({
  issue,
  disabled,
  decide,
}: {
  issue: Issue;
  disabled: boolean;
  decide: (decision: Extract<LadderChange, { token: string }>["decision"]) => void;
}) {
  const t = useT();
  const [kc, setKc] = useState("");
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded border border-osrs-bronze/40 p-3">
      <p>
        {issue.player} · {issue.boss} · #{issue.drop_id} · {issue.detail}
      </p>
      {issue.reason === "gap" ? (
        <>
          <p>{t("Check the counter jump. Verify only if no eligible loot is missing.")}</p>
          <Button type="button" size="sm" onClick={() => decide("verify")}>
            {t("Verify counter gap")}
          </Button>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {issue.reason === "missing" ? (
            <>
              <label>
                {t("Verified kill or casket number")}{" "}
                <input
                  className={fieldInputClass + " max-w-28"}
                  type="number"
                  min={1}
                  step={1}
                  value={kc}
                  onChange={(e) => setKc(e.target.value)}
                />
              </label>
              <Button
                type="button"
                size="sm"
                disabled={!Number.isInteger(Number(kc)) || Number(kc) < 1}
                onClick={() => decide(Number(kc))}
              >
                {t("Assign attempt")}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" onClick={() => decide("approve")}>
              {t("Approve")} · {issue.kc}
            </Button>
          )}
          <Button type="button" size="sm" variant="secondary" onClick={() => decide("exclude")}>
            {t("Exclude")}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
