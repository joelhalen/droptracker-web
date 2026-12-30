"use client";

/** SOTW/BOTW competition settings (web105a) — the wizard's Competition step
 * and the manager's Competition tab share this. Metric / ranking / bonus
 * rules / participation are CONTROLLED (`value`/`onChange`; the wizard's
 * Continue commits them via PATCH {competition}); the WOM link/create actions
 * save the draft first (the backend validates metric consistency), then act
 * immediately through their own endpoints. Locked read-only once the event
 * is live — competition settings freeze at activation. */

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import type {
  BossBonuses,
  CompetitionEventKind,
  EventCompetitionInput,
  EventDetail,
  EventMetaEntry,
  EventTask,
  EventTaskInput,
  WomCompetitionPreview,
  WomReadiness,
} from "@droptracker/api-types";
import {
  COMPETITION_FORMATS,
  COMPETITION_TEAM_SCORING_MODES,
  EVENT_TASK_TYPES,
} from "@droptracker/api-types";
import {
  allRaids,
  bonusRuleIcon,
  bossDisplayName,
  bossRecordName,
  bonusRuleSentence,
  COMPETITION_FORMAT_HELP,
  COMPETITION_FORMAT_LABELS,
  COMPETITION_SKILLS,
  formatTimeMs,
  parseTimeToMs,
  rateSentence,
  TEAM_SCORING_HELP,
  TEAM_SCORING_LABELS,
  WOM_LINK_PROBLEM_COPY,
} from "@/lib/competition";
import { DropBonusForm } from "@/components/drop-bonus-form";
import { EventTaskForm } from "@/components/event-task-form";
import {
  createWomCompetitionForEvent,
  fetchBossBonuses,
  fetchWomReadiness,
  linkWomCompetition,
  previewWomCompetition,
  raiseCompetitionRuleCap,
  searchEventNpcs,
  unlinkWomCompetition,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import type { WomPartialBosses } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { metricIcon } from "@/lib/activity/img";
import { defaultTime, hasSuggestions, timeOptions, withSuggestions } from "@/lib/boss-bonuses";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "w-full rounded border border-osrs-bronze/40 bg-osrs-brown-dark/60 px-2.5 py-1.5 text-sm text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:border-osrs-gold focus:outline-none";

type BonusRuleInput = NonNullable<EventCompetitionInput["bonus_rules"]>[number];
type EmbeddedTask = NonNullable<BonusRuleInput["task"]>;

/** Which task types a bonus rule may embed, per race kind.
 *
 * A SKILL race is deliberately short: nothing in the game says which skill an
 * item came from, so a drop bonus on a Skill of the Week could only ever mean
 * "from anywhere". A pet and a level are the two things genuinely scopable to
 * one skill — the backend enforces the same list and 422s the rest.
 *
 * Pets are left out of both lists on purpose: the "+ Pet" rule already
 * covers them (the race's own pets, No limit, Duplicates count), and a second
 * pet button only made admins guess which one to use. The backend still
 * accepts a pet_collection bonus, so older configs keep working.
 */
const BOSS_BONUS_TASK_TYPES = [
  "item_collection",
  "loot_value",
  "pb_target",
  "ca_target",
] as const;
const SKILL_BONUS_TASK_TYPES = ["skill_target"] as const;

/** The "+ …" buttons, in the order they read as a menu. */
const TASK_BONUS_PRESETS: {
  type: EmbeddedTask["type"];
  label: string;
  help: string;
  bosses: boolean;
  skills: boolean;
}[] = [
  {
    type: "item_collection",
    label: msg("+ Drop"),
    help: msg("Points for drops from the raced boss: every drop, different items, a full set and more."),
    bosses: true,
    skills: false,
  },
  {
    type: "loot_value",
    label: msg("+ Loot value"),
    help: msg("GP of loot from the raced boss."),
    bosses: true,
    skills: false,
  },
  {
    type: "ca_target",
    label: msg("+ Combat achievement"),
    help: msg("Combat achievements at the raced boss, optionally by tier."),
    bosses: true,
    skills: false,
  },
  {
    type: "skill_target",
    label: msg("+ Level"),
    help: msg("Reach a level in the raced skill."),
    bosses: false,
    skills: true,
  },
];

/** Drop bonuses have a form of their own, which also owns their points, limit
 * and name. */
const isDropRule = (rule: BonusRuleInput) =>
  rule.type === "task" && rule.task?.type === "item_collection";

/** What a new task-style bonus pays until the admin changes it. */
const DEFAULT_TASK_BONUS_POINTS = 25;

/** A rule's embedded criteria → the shape EventTaskForm pre-fills from. */
function taskFromRule(rule: BonusRuleInput, label: string): EventTask {
  const task = rule.task;
  return {
    id: -1,
    type: (task?.type ?? "item_collection") as EventTask["type"],
    label,
    target: task?.target ?? null,
    target_value: task?.target_value ?? null,
    points: rule.points,
    requires_confirmation: false,
    visibility: "private",
    difficulty: null,
    config: task?.config ?? null,
  } as EventTask;
}

/** EventTaskForm's draft output → the rule's embedded criteria. The form's
 * Points box is not part of the criteria: `commitTaskRule` reads it as the
 * rule's bonus award (the same number the rule card edits). */
function ruleTaskFromDraft(input: EventTaskInput): EmbeddedTask {
  return {
    type: input.type as EmbeddedTask["type"],
    target: input.target ?? undefined,
    target_value: input.target_value ?? undefined,
    config: input.config ?? null,
  };
}

/** Ticket #581: a running race may still RAISE a bonus rule's per-player
 * limit, or switch it to "No limit". Lowering it would take back points
 * players already earned, so the backend refuses that; drops past the old
 * limit before the change were not recorded and stay unpaid. */
function LiveRuleLimits({
  groupId,
  event,
  onEventUpdated,
}: {
  groupId: number;
  event: EventDetail;
  onEventUpdated: (d: EventDetail) => void;
}) {
  const t = useT();
  const rules = event.competition?.bonus_rules ?? [];
  const [drafts, setDrafts] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (ruleId: number, change: { max_awards?: number; unlimited?: true }) => {
    setBusy(ruleId);
    setError(null);
    try {
      const res = await raiseCompetitionRuleCap(groupId, event.id, ruleId, change);
      if (res.ok) {
        setDrafts((d) => {
          const next = { ...d };
          delete next[ruleId];
          return next;
        });
        onEventUpdated(res.event);
      } else {
        setError(res.message);
      }
    } catch {
      setError(t("Couldn't change the limit."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="border-osrs-bronze/30 bg-osrs-brown-dark/40 space-y-2 rounded border p-2.5">
      <p className="text-osrs-gold text-sm font-semibold">{t("Per-player limits")}</p>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("While the race runs, a bonus's limit can only go up. Drops a player got past the old limit before the change don't count — award those by hand if needed.")}
      </p>
      {error && <p className="text-osrs-red text-xs">{error}</p>}
      <ul className="space-y-1.5">
        {rules.map((r) => {
          const current = r.max_awards ?? 1;
          const draft = drafts[r.id] ?? current;
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="text-osrs-parchment min-w-0 flex-1">
                <span aria-hidden>{bonusRuleIcon(r.type)}</span> {r.label}
              </span>
              {r.unlimited ? (
                <span className="text-osrs-parchment-dark/70 text-xs">{t("No limit")}</span>
              ) : (
                <span className="flex items-center gap-2 text-xs">
                  <label className="flex items-center gap-1.5">
                    {t("Max per player")}
                    <input
                      type="number"
                      min={current}
                      max={100}
                      value={draft}
                      disabled={busy !== null}
                      onChange={(e) =>
                        setDrafts((d) => ({
                          ...d,
                          [r.id]: Math.min(
                            Math.max(parseInt(e.target.value || "0", 10) || current, current),
                            100,
                          ),
                        }))
                      }
                      className={`${field} max-w-16`}
                    />
                  </label>
                  {draft > current && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => save(r.id, { max_awards: draft })}
                      className="border-osrs-gold text-osrs-gold-bright hover:bg-osrs-brown-dark rounded border px-2 py-0.5"
                    >
                      {busy === r.id ? t("Saving…") : t("Raise")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      if (
                        window.confirm(
                          t("Remove the limit on this bonus? It can't be put back while the race runs."),
                        )
                      )
                        void save(r.id, { unlimited: true });
                    }}
                    className="border-osrs-bronze/50 text-osrs-parchment hover:bg-osrs-brown-dark rounded border px-2 py-0.5"
                  >
                    {t("Remove limit")}
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CompetitionSetup({
  kind,
  groupId,
  event,
  value,
  onChange,
  onSaveDraft,
  onEventUpdated,
  disabled = false,
}: {
  kind: CompetitionEventKind;
  groupId: number | null;
  /** The draft detail (null before the draft exists — metric editing only). */
  event: EventDetail | null;
  value: EventCompetitionInput;
  onChange: (v: EventCompetitionInput) => void;
  /** Persist `value` (the wizard's PATCH) — the WOM link/create flows call it
   * first so the backend sees the metric they must match. */
  /** Saves the settings before a WOM link/create; a failure's message shows inline. */
  onSaveDraft: (
    v: EventCompetitionInput,
  ) => Promise<{ ok: true; event: EventDetail } | { ok: false; message: string }>;
  onEventUpdated: (d: EventDetail) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const wom = event?.competition?.wom ?? null;
  const sourceMode = event?.competition?.source_mode ?? "hosted";
  const linked = Boolean(wom);
  // A linked race follows WOM's metric; a race DropTracker created on WOM can
  // change it here (the save sends it out).
  const metricLocked = linked && sourceMode !== "created";
  const isBoss = kind === "botw";

  const patch = (p: Partial<EventCompetitionInput>) => onChange({ ...value, ...p });

  // ---- WOM readiness (create-on-WOM gating) -------------------------------
  const [readiness, setReadiness] = useState<WomReadiness | null>(null);
  useEffect(() => {
    if (groupId == null) return;
    let cancelled = false;
    fetchWomReadiness(groupId)
      .then((r) => !cancelled && setReadiness(r))
      .catch(() => !cancelled && setReadiness(null));
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  // ---- botw NPC search ----------------------------------------------------
  const [npcQuery, setNpcQuery] = useState("");
  const [npcResults, setNpcResults] = useState<EventMetaEntry[]>([]);
  const npcTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isBoss || npcQuery.trim().length < 2) {
      setNpcResults([]);
      return;
    }
    if (npcTimer.current) clearTimeout(npcTimer.current);
    npcTimer.current = setTimeout(() => {
      searchEventNpcs(groupId, npcQuery)
        .then(setNpcResults)
        .catch(() => setNpcResults([]));
    }, 250);
    return () => {
      if (npcTimer.current) clearTimeout(npcTimer.current);
    };
  }, [npcQuery, isBoss, groupId]);

  const npcs = value.npcs ?? [];
  // A boss WOM doesn't track, added while the race mirrors a WOM competition.
  const [pluginOnlyNotice, setPluginOnlyNotice] = useState<string | null>(null);
  const addNpc = (picked: string, womMetric?: string | null) => {
    const name = bossRecordName(picked);
    if (npcs.includes(name) || npcs.length >= 10) return;
    patch({ npcs: [...npcs, name] });
    setNpcQuery("");
    setNpcResults([]);
    setPluginOnlyNotice(womMetric == null && linked ? name : null);
  };
  const removeNpc = (name: string) => {
    patch({
      npcs: npcs.filter((n) => n !== name),
      // Drop the bonus rules that named this boss specifically — a kill-time
      // tier, or an embedded task pinned to it (a pb_target). Everything else
      // is scoped by the race as a whole and is re-scoped on save.
      bonus_rules: (value.bonus_rules ?? []).filter((r) => {
        if (r.type === "time_under") return r.npc !== name;
        if (r.type === "task") return (r.task?.target ?? null) !== name;
        return true;
      }),
    });
  };

  // ---- WOM link flow ------------------------------------------------------
  const [womQuery, setWomQuery] = useState("");
  const [preview, setPreview] = useState<WomCompetitionPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const onValidateWom = () =>
    startTransition(async () => {
      setPreviewError(null);
      setPreview(null);
      const res = await previewWomCompetition(
        groupId,
        womQuery,
        kind,
        value.format ?? "individual",
      );
      if (!res.ok) {
        setPreviewError(res.message);
        return;
      }
      setPreview(res.preview);
      if (!res.preview.linkable) {
        const first = res.preview.problems[0];
        const copy = first ? WOM_LINK_PROBLEM_COPY[first] : undefined;
        setPreviewError(copy ? t(copy) : t("This competition can't back the event."));
      } else if (res.preview.mappable) {
        // Pre-fill the metric from the competition so link-first flows don't
        // bounce off the backend's metric-consistency check. Bosses already
        // on the race stay: the backend names any that don't match.
        const m = res.preview.mappable;
        if (kind === "sotw" && m.skill) patch({ metric: { key: m.skill } });
        if (kind === "botw") {
          const names = (m.npcs?.map((b) => b.name) ?? [m.npc]).filter(
            (n): n is string => !!n,
          );
          const missing = names.filter((n) => !npcs.includes(n));
          if (missing.length) patch({ npcs: [...npcs, ...missing].slice(0, 10) });
        }
      }
    });

  // Some bosses aren't on WOM: the organiser decides how to go on.
  const [partial, setPartial] = useState<
    (WomPartialBosses & { action: "link" | "create" }) | null
  >(null);

  const onLink = (allowPartial = false) =>
    startTransition(async () => {
      if (!event || !preview) return;
      setError(null);
      setPartial(null);
      const saved = await onSaveDraft(value);
      if (!saved.ok) {
        setError(saved.message);
        return;
      }
      const res = await linkWomCompetition(groupId, event.id, preview.id, { allowPartial });
      if (!res.ok) {
        if (res.partial) setPartial({ ...res.partial, action: "link" });
        else setError(res.message);
        return;
      }
      onEventUpdated(res.event);
      setPreview(null);
      setWomQuery("");
    });

  const onUnlink = () =>
    startTransition(async () => {
      if (!event) return;
      setError(null);
      const res = await unlinkWomCompetition(groupId, event.id);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onEventUpdated(res.event);
    });

  const onCreateOnWom = (allowPartial = false) =>
    startTransition(async () => {
      if (!event) return;
      setError(null);
      setPartial(null);
      const saved = await onSaveDraft(value);
      if (!saved.ok) {
        setError(saved.message);
        return;
      }
      const res = await createWomCompetitionForEvent(groupId, event.id, { allowPartial });
      if (!res.ok) {
        if (res.partial) setPartial({ ...res.partial, action: "create" });
        else setError(res.message);
        return;
      }
      onEventUpdated(res.event);
    });

  // ---- What fits the picked bosses ----------------------------------------
  const [facts, setFacts] = useState<BossBonuses | null>(null);
  const npcKey = npcs.join("|");
  useEffect(() => {
    setFacts(null);
    if (!isBoss || !npcKey) return;
    let cancelled = false;
    fetchBossBonuses(groupId, npcKey.split("|"))
      .then((f) => !cancelled && setFacts(f))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isBoss, npcKey, groupId]);
  // Unknown (still loading, or unreadable) hides nothing.
  const timedNpcs = facts ? npcs.filter((n) => facts.timed.includes(n)) : npcs;
  const soloOnly = facts?.solo_only ?? false;

  // ---- Bonus rules --------------------------------------------------------
  const rules = value.bonus_rules ?? [];
  const hasPetRule = rules.some((r) => r.type === "pet");
  const hasPartyRule = rules.some((r) => r.type === "party");
  const hasLearnerRule = rules.some((r) => r.type === "learner");
  const setRule = (idx: number, rule: BonusRuleInput) =>
    patch({ bonus_rules: rules.map((r, i) => (i === idx ? rule : r)) });
  const removeRule = (idx: number) => {
    patch({ bonus_rules: rules.filter((_r, i) => i !== idx) });
    setEditing(null);
  };
  const ruleCap = 12;

  // Which rule's criteria are open in the embedded task builder. `-1` means
  // "a new rule being built" — it isn't added to the list until the form is
  // submitted, so cancelling leaves no half-built rule behind.
  const [editing, setEditing] = useState<number | null>(null);
  const [draftType, setDraftType] = useState<EmbeddedTask["type"]>("item_collection");
  const bonusTaskTypes = isBoss ? BOSS_BONUS_TASK_TYPES : SKILL_BONUS_TASK_TYPES;
  const omitTaskTypes = EVENT_TASK_TYPES.filter(
    (type) => !(bonusTaskTypes as readonly string[]).includes(type),
  ) as EventTask["type"][];

  const startTaskRule = (type: EmbeddedTask["type"]) => {
    setDraftType(type);
    setEditing(-1);
  };
  const commitTaskRule = (idx: number, input: EventTaskInput) => {
    const task = ruleTaskFromDraft(input);
    const label = input.label?.trim() || undefined;
    // The form's Points box IS the bonus award: what the admin typed there is
    // what the rule pays (it used to be dropped for a fixed 25). A rule pays
    // at least 1, like the Points input on the rule card.
    const points = Math.max(Math.floor(input.points ?? DEFAULT_TASK_BONUS_POINTS) || 0, 1);
    if (idx < 0) {
      patch({
        bonus_rules: [
          ...rules,
          { type: "task", points, max_awards: 1, task, ...(label ? { label } : {}) },
        ],
      });
    } else {
      setRule(idx, { ...rules[idx]!, points, task, label });
    }
    setEditing(null);
  };

  const commitDropRule = (idx: number, rule: BonusRuleInput) => {
    if (idx < 0) patch({ bonus_rules: [...rules, rule] });
    else setRule(idx, rule);
    setEditing(null);
  };

  const rankingMode = value.ranking?.mode ?? "gained";
  const participation = value.participation ?? "whole_clan";
  const raceFormat = value.format ?? "individual";
  const teamScoring = value.team_scoring ?? "total";
  const skillKey = value.metric?.key ?? value.skill ?? "";
  // Group content (boss races): "only count kills done with clanmates".
  const party = value.party ?? null;
  const partyGated = !!party && party.require !== "off";
  const raidsOnly = allRaids(npcs);
  const setParty = (p: Partial<NonNullable<EventCompetitionInput["party"]>>) =>
    patch({
      party: {
        require: party?.require ?? "any",
        mates: party?.mates ?? "clan",
        min_mates: party?.min_mates ?? 1,
        ...p,
      },
    });

  return (
    <div className="space-y-5">
      {error && <p className="text-osrs-red text-sm">{error}</p>}
      {disabled && (
        <p className="border-osrs-bronze/30 bg-osrs-brown-dark/40 text-osrs-parchment-dark/70 rounded border p-2.5 text-xs">
          {t("Competition settings are locked while the race runs — you can still edit the end time, description and Discord messages.")}
        </p>
      )}
      {disabled &&
        groupId != null &&
        event &&
        event.status !== "draft" &&
        event.status !== "past" &&
        (event.competition?.bonus_rules.length ?? 0) > 0 && (
          <LiveRuleLimits groupId={groupId} event={event} onEventUpdated={onEventUpdated} />
        )}

      {/* ---- Metric ------------------------------------------------------- */}
      <fieldset data-setting="competition-metric" className="space-y-2" disabled={disabled || metricLocked}>
        <legend className="text-osrs-gold text-sm font-semibold">
          {isBoss ? t("Which boss?") : t("Which skill?")}
        </legend>
        {metricLocked && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {isBoss
              ? t("The bosses follow the linked WiseOldMan competition. Unlink it to change them.")
              : t("The skill follows the linked WiseOldMan competition. Unlink it to change it.")}
          </p>
        )}
        {linked && !metricLocked && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {isBoss
              ? t("Changes to the bosses are sent to the WiseOldMan competition when you save.")
              : t("Changes to the skill are sent to the WiseOldMan competition when you save.")}
          </p>
        )}
        {!isBoss && (
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6" role="radiogroup">
            {COMPETITION_SKILLS.map((s) => {
              const selected = skillKey === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => patch({ metric: { key: s.key } })}
                  className={`flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs ${
                    selected
                      ? "border-osrs-gold bg-osrs-brown-dark/60 text-osrs-parchment"
                      : "border-osrs-bronze/30 bg-osrs-brown-dark/30 text-osrs-parchment-dark/80 hover:border-osrs-gold/60"
                  }`}
                >
                  <Image
                    src={metricIcon(s.key)}
                    alt=""
                    width={16}
                    height={16}
                    unoptimized
                  />
                  {s.display}
                </button>
              );
            })}
          </div>
        )}
        {isBoss && (
          <div className="space-y-2">
            {npcs.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {npcs.map((n) => (
                  <li
                    key={n}
                    className="border-osrs-gold/60 bg-osrs-brown-dark/60 text-osrs-parchment flex items-center gap-1.5 rounded border px-2 py-1 text-xs"
                  >
                    {bossDisplayName(n)}
                    {!disabled && !metricLocked && (
                      <button
                        type="button"
                        onClick={() => removeNpc(n)}
                        aria-label={t("Remove {name}", { name: bossDisplayName(n) })}
                        className="text-osrs-parchment-dark/60 hover:text-osrs-red"
                      >
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <input
              value={npcQuery}
              onChange={(e) => setNpcQuery(e.target.value)}
              placeholder={npcs.length ? t("Add another boss…") : t("Search a boss — e.g. Zulrah")}
              className={field}
            />
            {npcResults.length > 0 && (
              <ul className="border-osrs-bronze/30 bg-osrs-brown-dark/80 max-h-56 overflow-y-auto rounded border text-sm">
                {npcResults.map((r) => (
                  <li key={`${r.id}-${r.name}`}>
                    <button
                      type="button"
                      onClick={() => addNpc(r.name, r.wom_metric)}
                      className="hover:bg-osrs-brown-dark flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                    >
                      <span className="text-osrs-parchment">{r.name}</span>
                      {r.wom_metric == null && (
                        <span className="text-osrs-gold-bright/80 text-[10px] uppercase">
                          {t("plugin-only tracking")}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {pluginOnlyNotice && (
              <p className="text-osrs-gold-bright/90 text-xs">
                {t("WiseOldMan doesn't track {boss}, so DropTracker counts it from the RuneLite plugin and the WiseOldMan standings won't include it.", { boss: pluginOnlyNotice })}
              </p>
            )}
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t("List several bosses and a kill of any of them counts toward the one race. A boss that isn't on the WiseOldMan hiscores still tracks through the RuneLite plugin. A WiseOldMan competition can cover every boss it tracks, and DropTracker counts the rest.")}
            </p>
          </div>
        )}
      </fieldset>

      {/* ---- Source ------------------------------------------------------- */}
      <fieldset data-setting="competition-where" className="space-y-2" disabled={disabled}>
        <legend className="text-osrs-gold text-sm font-semibold">{t("Where does it run?")}</legend>
        {partial && (
          <div
            role="alert"
            className="border-osrs-gold/60 bg-osrs-brown-dark/60 space-y-2 rounded border p-3 text-sm"
          >
            <p className="text-osrs-parchment">
              {t("WiseOldMan doesn't track {bosses}.", { bosses: partial.unsupported.join(", ") })}
            </p>
            <p className="text-osrs-parchment-dark/70 text-xs">
              {(() => {
                const vars = {
                  supported: partial.supported.join(", "),
                  unsupported: partial.unsupported.join(", "),
                };
                const one = partial.unsupported.length === 1;
                if (partial.action === "link") {
                  return one
                    ? t.plural(partial.supported.length, "You can run this race on DropTracker alone, or link the competition for the {count} boss WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include it.", "You can run this race on DropTracker alone, or link the competition for the {count} bosses WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include it.", vars)
                    : t.plural(partial.supported.length, "You can run this race on DropTracker alone, or link the competition for the {count} boss WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include them.", "You can run this race on DropTracker alone, or link the competition for the {count} bosses WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include them.", vars);
                }
                return one
                  ? t.plural(partial.supported.length, "You can run this race on DropTracker alone, or create the competition for the {count} boss WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include it.", "You can run this race on DropTracker alone, or create the competition for the {count} bosses WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include it.", vars)
                  : t.plural(partial.supported.length, "You can run this race on DropTracker alone, or create the competition for the {count} boss WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include them.", "You can run this race on DropTracker alone, or create the competition for the {count} bosses WiseOldMan tracks ({supported}). DropTracker then counts {unsupported} from the RuneLite plugin, and the WiseOldMan standings won't include them.", vars);
              })()}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  partial.action === "link" ? onLink(true) : onCreateOnWom(true)
                }
                disabled={pending}
                className="border-osrs-gold text-osrs-gold-bright hover:bg-osrs-brown-dark rounded border px-3 py-1 text-sm"
              >
                {partial.action === "link"
                  ? t.plural(partial.supported.length, "Link with {count} boss", "Link with {count} bosses")
                  : t.plural(partial.supported.length, "Create with {count} boss", "Create with {count} bosses")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPartial(null);
                  setPreview(null);
                }}
                disabled={pending}
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1 text-sm"
              >
                {t("Run on DropTracker only")}
              </button>
            </div>
          </div>
        )}
        {linked ? (
          <div className="border-osrs-bronze/30 bg-osrs-brown-dark/40 space-y-1.5 rounded border p-3 text-sm">
            <p className="text-osrs-parchment">
              {sourceMode === "created" ? t("Created on WiseOldMan") : t("Mirrors WiseOldMan")} —{" "}
              <a
                href={wom!.url}
                target="_blank"
                rel="noreferrer"
                className="text-osrs-gold-bright hover:underline"
              >
                {wom!.title ?? t("competition #{id}", { id: wom!.competition_id })} ↗
              </a>
            </p>
            {wom!.sync_error ? (
              <p className="text-osrs-red text-xs">{t("Sync problem: {error}", { error: wom!.sync_error })}</p>
            ) : (
              <p className="text-osrs-parchment-dark/60 text-xs">
                {sourceMode === "created"
                  ? t("Standings and dates sync from WiseOldMan every few minutes; edits here mirror back out.")
                  : t("Standings and dates sync from WiseOldMan every few minutes.")}
              </p>
            )}
            {!disabled && event?.status === "draft" && (
              <button
                type="button"
                onClick={onUnlink}
                disabled={pending}
                className="text-osrs-parchment-dark/70 hover:text-osrs-red text-xs underline"
              >
                {sourceMode === "created"
                  ? t("Delete the WOM competition & run DropTracker-hosted")
                  : t("Unlink & run DropTracker-hosted")}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-osrs-parchment-dark/60 text-xs">
              {partyGated
                ? t("Hosted on DropTracker. Clan-only tracking counts kills from the plugin alone, so the race can't mirror or create a WiseOldMan competition.")
                : t("DropTracker-hosted by default — plugin data tracks the race live, topped up from the WiseOldMan hiscores. Optionally mirror an existing WOM competition, or have DropTracker create one for you.")}
            </p>
            {!partyGated && (
            <>
            <div className="space-y-1.5">
              <span className="text-osrs-parchment-dark/70 block text-xs">
                {t("Link an existing WiseOldMan competition")}
              </span>
              <div className="flex gap-2">
                <input
                  value={womQuery}
                  onChange={(e) => setWomQuery(e.target.value)}
                  placeholder={t("Paste the wiseoldman.net competition link or its number")}
                  className={field}
                />
                <button
                  type="button"
                  onClick={onValidateWom}
                  disabled={pending || !womQuery.trim()}
                  className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold shrink-0 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  {t("Validate")}
                </button>
              </div>
              {previewError && <p className="text-osrs-red text-xs">{previewError}</p>}
              {preview && (
                <div className="border-osrs-bronze/30 bg-osrs-brown-dark/40 space-y-1 rounded border p-2.5 text-xs">
                  <p className="text-osrs-parchment text-sm">{preview.title}</p>
                  <p className="text-osrs-parchment-dark/70">
                    {preview.metric} ·{" "}
                    {t("{count} participants", { count: preview.participant_count ?? "?" })}
                    {preview.group_matches === false && (
                      <span className="text-osrs-gold-bright"> · {t("different WOM group")}</span>
                    )}
                  </p>
                  {preview.starts_at && preview.ends_at && (
                    <p className="text-osrs-parchment-dark/60">
                      {new Date(preview.starts_at * 1000).toLocaleString()} →{" "}
                      {new Date(preview.ends_at * 1000).toLocaleString()}
                      <span className="text-osrs-parchment-dark/50">
                        {" "}
                        — {t("the event adopts these dates")}
                      </span>
                    </p>
                  )}
                  {preview.starts_at && preview.starts_at < Date.now() / 1000 && (
                    <p className="text-osrs-gold-bright/90">
                      {t("Already running — standings will include gains since it started.")}
                    </p>
                  )}
                  {preview.teams.length > 0 && (
                    <p className="text-osrs-parchment-dark/70">
                      {t.plural(preview.teams.length, "{count} team: {teams}", "{count} teams: {teams}", {
                        teams: preview.teams.map((team) => `${team.name} (${team.participants})`).join(", "),
                      })}
                    </p>
                  )}
                  {preview.linkable && raceFormat === "teams" && (
                    <p className="text-osrs-gold-bright/90">
                      {t("Linking replaces this event's teams with the competition's, and WiseOldMan keeps the rosters in step from then on. Players without a DropTracker account still count for their team.")}
                    </p>
                  )}
                  {preview.linkable && event && (
                    <button
                      type="button"
                      onClick={() => onLink()}
                      disabled={pending}
                      className="border-osrs-gold text-osrs-gold-bright hover:bg-osrs-brown-dark mt-1 rounded border px-3 py-1 text-sm"
                    >
                      {t("Link this competition")}
                    </button>
                  )}
                  {preview.linkable && !event && (
                    <p className="text-osrs-parchment-dark/60">
                      {t("Finish the Schedule step first — linking needs the draft to exist.")}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <span className="text-osrs-parchment-dark/70 block text-xs">
                {t("…or create it on WiseOldMan too")}
              </span>
              {readiness?.can_create ? (
                <button
                  type="button"
                  onClick={() => onCreateOnWom()}
                  disabled={pending || disabled || !event}
                  className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  {t("Create the WOM competition")}
                </button>
              ) : (
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {readiness?.reason === "no_code"
                    ? t("Add your WiseOldMan group's verification code in Group settings → Integrations to let DropTracker create the competition.")
                    : t("Link your WiseOldMan group (and save its verification code) in Group settings → Integrations to let DropTracker create the competition.")}
                </p>
              )}
              {readiness?.can_create && raceFormat !== "teams" && (
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {t("One click makes the matching WOM competition, keeps it in sync, and deletes it if you discard the draft. It covers every boss WiseOldMan tracks, or the one skill.")}
                </p>
              )}
              {readiness?.can_create && raceFormat === "teams" && (
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {t("Makes a WiseOldMan team competition from your teams — put at least one player on a team first, and keep team names to 30 characters. Roster changes after that are sent to WiseOldMan automatically. It covers every boss WiseOldMan tracks, or the one skill.")}
                </p>
              )}
            </div>
            </>
            )}
          </div>
        )}
      </fieldset>

      {/* ---- Ranking ------------------------------------------------------ */}
      <fieldset data-setting="competition-rank" className="space-y-2" disabled={disabled}>
        <legend className="text-osrs-gold text-sm font-semibold">{t("Rank by")}</legend>
        <div className="space-y-2" role="radiogroup">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="comp-ranking"
              checked={rankingMode === "gained"}
              onChange={() => patch({ ranking: { mode: "gained" } })}
              className="mt-0.5"
            />
            <span>
              {isBoss ? t("KC gained (WiseOldMan-style)") : t("XP gained (WiseOldMan-style)")}
              <span className="text-osrs-parchment-dark/50 block text-xs">
                {t("The leaderboard is raw gained — exactly what WOM would show. Bonus points appear as their own column and mini-board.")}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="comp-ranking"
              checked={rankingMode === "points"}
              onChange={() =>
                patch({
                  ranking: {
                    mode: "points",
                    gained_per_point: value.ranking?.gained_per_point ?? (isBoss ? 1 : 10_000),
                  },
                })
              }
              className="mt-0.5"
            />
            <span>
              {t("Combined points")}
              <span className="text-osrs-parchment-dark/50 block text-xs">
                {t("Gained converts to points at your rate and bonus points stack on top — one combined ranking.")}
              </span>
            </span>
          </label>
        </div>
        {rankingMode === "points" && (
          <label className="block pl-6 text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {rateSentence(value.ranking?.gained_per_point, isBoss ? "boss" : "skill", t)}
            </span>
            <span className="flex items-center gap-2 text-xs">
              {(() => {
                const tags = {
                  input: () => (
                    <input
                      type="number"
                      min={1}
                      value={value.ranking?.gained_per_point ?? (isBoss ? 1 : 10_000)}
                      onChange={(e) =>
                        patch({
                          ranking: {
                            mode: "points",
                            gained_per_point: Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                          },
                        })
                      }
                      className={`${field} max-w-28`}
                    />
                  ),
                };
                return isBoss
                  ? rich(t, "Every <input/> kills = 1 pt", tags)
                  : rich(t, "Every <input/> XP = 1 pt", tags);
              })()}
            </span>
          </label>
        )}
      </fieldset>

      {/* ---- Group content ------------------------------------------------ */}
      {isBoss && (!soloOnly || partyGated) && (
        <fieldset data-setting="competition-group-content" className="space-y-2" disabled={disabled}>
          <legend className="text-osrs-gold text-sm font-semibold">{t("Group content")}</legend>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={partyGated}
              disabled={linked}
              onChange={(e) =>
                e.target.checked
                  ? setParty({ require: "any" })
                  : patch({
                      party: hasPartyRule && party ? { ...party, require: "off" } : null,
                    })
              }
              className="mt-0.5"
            />
            <span>
              {t("Only count kills done with clanmates")}
              <span className="text-osrs-parchment-dark/50 block text-xs">
                {linked
                  ? t("Unlink WiseOldMan to use this: WiseOldMan can't tell who you were with.")
                  : t("A clanmate is anyone in your WiseOldMan or DropTracker group. Kills come from the DropTracker plugin, which sees who was there, so WiseOldMan KC doesn't count.")}
              </span>
            </span>
          </label>
          {partyGated && party && (
            <div className="space-y-2 pl-6" role="radiogroup">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="comp-party-require"
                  checked={party.require === "any"}
                  onChange={() => setParty({ require: "any" })}
                />
                {(() => {
                  const tags = {
                    input: () => (
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={party.min_mates}
                        onChange={(e) =>
                          setParty({
                            min_mates: Math.min(
                              Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                              99,
                            ),
                          })
                        }
                        className={`${field} max-w-16`}
                      />
                    ),
                  };
                  if (party.mates === "team") {
                    return party.min_mates === 1
                      ? rich(t, "At least <input/> teammate in the kill", tags)
                      : rich(t, "At least <input/> teammates in the kill", tags);
                  }
                  return party.min_mates === 1
                    ? rich(t, "At least <input/> clanmate in the kill", tags)
                    : rich(t, "At least <input/> clanmates in the kill", tags);
                })()}
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="comp-party-require"
                  checked={party.require === "all"}
                  disabled={!raidsOnly}
                  onChange={() => setParty({ require: "all" })}
                  className="mt-0.5"
                />
                <span className={raidsOnly ? "" : "opacity-50"}>
                  {party.mates === "team"
                    ? t("Every player in the raid is a teammate")
                    : t("Every player in the raid is a clanmate")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {raidsOnly
                      ? t("Raids only: the plugin sees the whole raid party.")
                      : t("Raids only (Theatre of Blood, Tombs of Amascut, Chambers of Xeric): other bosses don't give a full party list.")}
                  </span>
                </span>
              </label>
            </div>
          )}
          {raceFormat === "teams" && (partyGated || hasPartyRule) && party && (
            <label className="flex items-center gap-2 pl-6 text-sm">
              {t("Who counts")}
              <select
                value={party.mates}
                onChange={(e) => setParty({ mates: e.target.value as "clan" | "team" })}
                className={`${field} max-w-48`}
              >
                <option value="clan">{t("Anyone in the clan")}</option>
                <option value="team">{t("Their own team")}</option>
              </select>
            </label>
          )}
        </fieldset>
      )}

      {/* ---- Bonus rules -------------------------------------------------- */}
      <fieldset data-setting="competition-bonus" className="space-y-2" disabled={disabled}>
        <legend className="text-osrs-gold text-sm font-semibold">{t("Bonus points")}</legend>
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t("Extra points on top of the race, awarded as they happen from the DropTracker plugin.")}
        </p>
        {rules.length > 0 && (
          <ul className="space-y-2">
            {rules.map((r, i) => (
              <li
                key={i}
                className="border-osrs-bronze/30 bg-osrs-brown-dark/40 space-y-1.5 rounded border p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-osrs-parchment flex items-start gap-1.5 text-sm">
                    <span aria-hidden>{bonusRuleIcon(r.type)}</span>
                    <span>{bonusRuleSentence(r, { mates: party?.mates }, t)}</span>
                  </span>
                  {!disabled && (
                    <span className="flex shrink-0 items-center gap-2">
                      {r.type === "task" && (
                        <button
                          type="button"
                          onClick={() => setEditing(editing === i ? null : i)}
                          className="text-osrs-gold-bright text-xs hover:underline"
                        >
                          {editing === i ? t("Close") : t("Edit")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => removeRule(i)}
                        className="text-osrs-parchment-dark/60 hover:text-osrs-red text-xs"
                      >
                        {t("Remove")}
                      </button>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {(r.type === "party" || r.type === "learner") && (
                    <label className="flex items-center gap-1.5">
                      {t("Pays")}
                      <select
                        value={r.scaling ?? "add"}
                        onChange={(e) => {
                          const scaling = e.target.value as "add" | "multiply";
                          setRule(i, {
                            ...r,
                            scaling,
                            ...(scaling === "multiply"
                              ? { points: 1, bonus_pct: r.bonus_pct ?? (r.type === "learner" ? 400 : 100) }
                              : { bonus_pct: undefined }),
                          });
                        }}
                        className={`${field} max-w-36`}
                      >
                        <option value="add">{t("Flat points")}</option>
                        <option value="multiply">{t("A share of the kill")}</option>
                      </select>
                    </label>
                  )}
                  {(r.type === "party" || r.type === "learner") && r.scaling === "multiply" && (
                    r.type === "learner" ? (
                      <label className="flex items-center gap-1.5">
                        {t("Kill worth")}
                        <input
                          type="number"
                          min={1.01}
                          step={0.5}
                          value={(100 + (r.bonus_pct ?? 400)) / 100}
                          onChange={(e) => {
                            const times = parseFloat(e.target.value || "2") || 2;
                            setRule(i, {
                              ...r,
                              bonus_pct: Math.min(
                                Math.max(Math.round((times - 1) * 100), 1),
                                10_000,
                              ),
                            });
                          }}
                          className={`${field} max-w-20`}
                        />
                        ×
                      </label>
                    ) : (
                      <label className="flex items-center gap-1.5">
                        {(() => {
                          const tags = {
                            input: () => (
                              <input
                                type="number"
                                min={1}
                                max={10_000}
                                value={r.bonus_pct ?? 100}
                                onChange={(e) =>
                                  setRule(i, {
                                    ...r,
                                    bonus_pct: Math.min(
                                      Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                                      10_000,
                                    ),
                                  })
                                }
                                className={`${field} max-w-20`}
                              />
                            ),
                          };
                          return party?.mates === "team"
                            ? rich(t, "+ <input/> % of the kill per teammate", tags)
                            : rich(t, "+ <input/> % of the kill per clanmate", tags);
                        })()}
                      </label>
                    )
                  )}
                  {r.type === "learner" && (
                    <label className="flex items-center gap-1.5">
                      {rich(t, "Learner: under <input/> KC", {
                        input: () => (
                          <input
                            type="number"
                            min={1}
                            value={r.max_kc ?? 100}
                            onChange={(e) =>
                              setRule(i, {
                                ...r,
                                max_kc: Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                              })
                            }
                            className={`${field} max-w-20`}
                          />
                        ),
                      })}
                    </label>
                  )}
                  {!((r.type === "party" || r.type === "learner") && r.scaling === "multiply") &&
                    !isDropRule(r) && (
                  <label className="flex items-center gap-1.5">
                    {t("Points")}
                    <input
                      type="number"
                      min={1}
                      value={r.points}
                      onChange={(e) =>
                        setRule(i, {
                          ...r,
                          points: Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                        })
                      }
                      className={`${field} max-w-20`}
                    />
                  </label>
                  )}
                  {!isDropRule(r) && (
                  <>
                  <label className="flex items-center gap-1.5">
                    {t("Max per player")}
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={r.max_awards ?? 1}
                      disabled={!!r.unlimited}
                      onChange={(e) =>
                        setRule(i, {
                          ...r,
                          max_awards: Math.min(
                            Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                            100,
                          ),
                        })
                      }
                      className={`${field} max-w-16 disabled:opacity-40`}
                    />
                  </label>
                  {/* The number above is kept while this is on, so turning it
                      back off restores what the admin had. */}
                  <label
                    className="flex cursor-pointer items-center gap-1.5"
                    title={t("Pays every time a player earns it")}
                  >
                    <input
                      type="checkbox"
                      checked={!!r.unlimited}
                      onChange={(e) =>
                        setRule(i, { ...r, unlimited: e.target.checked || undefined })
                      }
                    />
                    {t("No limit")}
                  </label>
                  </>
                  )}
                  {r.type === "pet" && (
                    <label
                      className="flex cursor-pointer items-center gap-1.5"
                      title={t("Also pays when a player gets a duplicate of a pet they already own")}
                    >
                      <input
                        type="checkbox"
                        checked={r.duplicate_pets !== false}
                        onChange={(e) =>
                          setRule(i, { ...r, duplicate_pets: e.target.checked ? undefined : false })
                        }
                      />
                      {t("Duplicates count")}
                    </label>
                  )}
                  {r.type === "time_under" && (
                    <>
                      {npcs.length > 1 && (
                        <label className="flex items-center gap-1.5">
                          {t("Boss")}
                          <select
                            value={r.npc ?? npcs[0]}
                            onChange={(e) =>
                              setRule(i, {
                                ...r,
                                npc: e.target.value,
                                threshold_ms: defaultTime(facts, e.target.value),
                              })
                            }
                            className={`${field} max-w-40`}
                          >
                            {(timedNpcs.includes(r.npc ?? "") ? timedNpcs : npcs).map((n) => (
                              <option key={n} value={n}>
                                {bossDisplayName(n)}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      {timeOptions(facts, r.npc ?? npcs[0], t).length > 0 && (
                        <label className="flex items-center gap-1.5">
                          {t("Time")}
                          <select
                            value={
                              timeOptions(facts, r.npc ?? npcs[0], t).some((o) => o.ms === r.threshold_ms)
                                ? r.threshold_ms
                                : ""
                            }
                            onChange={(e) =>
                              e.target.value && setRule(i, { ...r, threshold_ms: Number(e.target.value) })
                            }
                            title={t("The times the game's Combat Achievements ask for.")}
                            className={`${field} max-w-48`}
                          >
                            <option value="">{t("Your own time")}</option>
                            {timeOptions(facts, r.npc ?? npcs[0], t).map((o) => (
                              <option key={o.ms} value={o.ms}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="flex items-center gap-1.5">
                        {t("Kill under")}
                        <TimeInput
                          ms={r.threshold_ms ?? 60_000}
                          onChange={(ms) => setRule(i, { ...r, threshold_ms: ms })}
                        />
                      </label>
                    </>
                  )}
                  {r.type === "milestone" && (
                    <label className="flex items-center gap-1.5">
                      {(() => {
                        const tags = {
                          input: () => (
                            <input
                              type="number"
                              min={1}
                              value={r.step ?? (isBoss ? 100 : 1_000_000)}
                              onChange={(e) =>
                                setRule(i, {
                                  ...r,
                                  step: Math.max(parseInt(e.target.value || "1", 10) || 1, 1),
                                })
                              }
                              className={`${field} max-w-28`}
                            />
                          ),
                        };
                        return isBoss
                          ? rich(t, "Every <input/> kills", tags)
                          : rich(t, "Every <input/> XP", tags);
                      })()}
                    </label>
                  )}
                  {r.type === "task" && !isDropRule(r) && (
                    <label className="flex items-center gap-1.5">
                      {t("Name it")}
                      <input
                        type="text"
                        maxLength={120}
                        placeholder={t("optional")}
                        value={r.label ?? ""}
                        onChange={(e) =>
                          setRule(i, { ...r, label: e.target.value || undefined })
                        }
                        className={`${field} w-56`}
                      />
                    </label>
                  )}
                </div>
                {r.type === "task" && editing === i && !disabled && (
                  <div className="border-osrs-bronze/30 mt-2 border-t pt-2">
                    {isDropRule(r) ? (
                      <DropBonusForm
                        groupId={groupId}
                        npcs={npcs}
                        rule={r}
                        onSubmit={(rule) => commitDropRule(i, rule)}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                    <EventTaskForm
                      bonusKind
                      groupId={groupId}
                      eventId={event?.id ?? 0}
                      initial={taskFromRule(r, r.label ?? "")}
                      onDraftSubmit={(input) => commitTaskRule(i, input)}
                      onCancel={() => setEditing(null)}
                      omitTypes={omitTaskTypes}
                      hideDifficulty
                      submitLabel={t("Update bonus")}
                    />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {editing === -1 && !disabled && (
          <div className="border-osrs-bronze/30 bg-osrs-brown-dark/40 space-y-2 rounded border p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-osrs-gold text-sm font-semibold">
                {draftType === "item_collection" ? t("New drop bonus") : t("New bonus")}
              </span>
            </div>
            {draftType === "item_collection" ? (
              <DropBonusForm
                groupId={groupId}
                npcs={npcs}
                onSubmit={(rule) => commitDropRule(-1, rule)}
                onCancel={() => setEditing(null)}
              />
            ) : (
            <EventTaskForm
              bonusKind
              key={draftType}
              groupId={groupId}
              eventId={event?.id ?? 0}
              initial={
                {
                  id: -1,
                  type: draftType,
                  label: "",
                  target: null,
                  target_value: null,
                  points: DEFAULT_TASK_BONUS_POINTS,
                  requires_confirmation: false,
                  visibility: "private",
                  difficulty: null,
                  config: null,
                } as EventTask
              }
              onDraftSubmit={(input) => commitTaskRule(-1, input)}
              onCancel={() => setEditing(null)}
              omitTypes={omitTaskTypes}
              hideDifficulty
              submitLabel={t("Add bonus")}
            />
            )}
          </div>
        )}
        {isBoss && !disabled && rules.length === 0 && editing === null && facts && hasSuggestions(facts) && (
          <div className="border-osrs-gold/40 bg-osrs-gold/5 flex flex-wrap items-center justify-between gap-3 rounded border p-3">
            <p className="text-osrs-parchment-dark/80 min-w-0 flex-1 text-xs">
              {t("Start with the boss's uniques, pet and a kill time, with points set by how rare each drop is. You can change or remove any of it.")}
              {rankingMode !== "points" && ` ${t("This also ranks the race by combined points.")}`}
            </p>
            <button
              type="button"
              onClick={() => patch(withSuggestions(value, facts, t))}
              className="border-osrs-gold text-osrs-gold-bright hover:bg-osrs-gold/10 rounded border px-3 py-1.5 text-sm"
            >
              {t("Use suggested bonuses")}
            </button>
          </div>
        )}
        {!disabled && (
          <div className="flex flex-wrap gap-2">
            {!hasPetRule && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    bonus_rules: [
                      ...rules,
                      { type: "pet", points: isBoss ? 100 : 50, max_awards: 1 },
                    ],
                  })
                }
                title={
                  isBoss
                    ? t("Points when a player gets a pet the raced boss drops.")
                    : t("Points when a player gets the raced skill's pet.")
                }
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs"
              >
                {t("+ Pet")}
              </button>
            )}
            {isBoss && timedNpcs.length > 0 && rules.length < ruleCap && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    bonus_rules: [
                      ...rules,
                      {
                        type: "time_under",
                        points: 5,
                        max_awards: 3,
                        npc: timedNpcs[0],
                        threshold_ms: defaultTime(facts, timedNpcs[0]!),
                      },
                    ],
                  })
                }
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs"
              >
                {t("+ Personal best")}
              </button>
            )}
            {rules.length < ruleCap && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    bonus_rules: [
                      ...rules,
                      {
                        type: "milestone",
                        points: 10,
                        max_awards: 20,
                        step: isBoss ? 100 : 1_000_000,
                      },
                    ],
                  })
                }
                title={
                  isBoss
                    ? t("Points every N kills, on top of the race itself.")
                    : t("Points every N XP, on top of the race itself.")
                }
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs"
              >
                {t("+ Milestone")}
              </button>
            )}
            {isBoss && !soloOnly && !hasPartyRule && rules.length < ruleCap && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    bonus_rules: [
                      ...rules,
                      { type: "party", points: 1, scaling: "add", max_awards: 100, unlimited: true },
                    ],
                  })
                }
                title={t("Points for every clanmate in a kill: the bigger the clan group, the more it pays.")}
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs"
              >
                {t("+ Clanmate")}
              </button>
            )}
            {isBoss && !soloOnly && !hasLearnerRule && rules.length < ruleCap && (
              <button
                type="button"
                onClick={() =>
                  patch({
                    bonus_rules: [
                      ...rules,
                      {
                        type: "learner",
                        points: 1,
                        scaling: "multiply",
                        bonus_pct: 400,
                        max_kc: 100,
                        max_awards: 100,
                        unlimited: true,
                      },
                    ],
                  })
                }
                title={t("Extra points for everyone in a kill with a learner: someone with few kills at the boss.")}
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs"
              >
                {t("+ Learner")}
              </button>
            )}
            {TASK_BONUS_PRESETS.filter((p) => (isBoss ? p.bosses : p.skills)).map((preset) => (
              <button
                key={preset.type}
                type="button"
                disabled={rules.length >= ruleCap || (isBoss && npcs.length === 0)}
                onClick={() => startTaskRule(preset.type)}
                title={t(preset.help)}
                className="border-osrs-bronze/50 text-osrs-parchment hover:border-osrs-gold rounded border px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t(preset.label)}
              </button>
            ))}
          </div>
        )}
        {isBoss && npcs.length === 0 && (
          <p className="text-osrs-parchment-dark/40 text-xs">
            {t("Pick the boss first — bonus criteria are scoped to it.")}
          </p>
        )}
        {!isBoss && !hasPetRule && (
          <p className="text-osrs-parchment-dark/40 text-xs">
            {t("The pet bonus pays for the skill's skilling pet (when it has one). Skills without one can use an XP milestone or a level goal instead.")}
          </p>
        )}
        {!isBoss && (
          <p className="text-osrs-parchment-dark/40 text-xs">
            {t("A Skill of the Week can't pay for drops: nothing in the game says which skill an item came from, so a drop bonus would count from anywhere.")}
          </p>
        )}
      </fieldset>

      {/* ---- Format ------------------------------------------------------- */}
      <fieldset data-setting="competition-format" className="space-y-2" disabled={disabled || linked}>
        <legend className="text-osrs-gold text-sm font-semibold">{t("Individuals or teams?")}</legend>
        {linked && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("WiseOldMan can't turn an individual competition into a team one (or back) — unlink it to change this.")}
          </p>
        )}
        <div className="space-y-2" role="radiogroup">
          {COMPETITION_FORMATS.map((f) => (
            <label key={f} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="comp-format"
                checked={raceFormat === f}
                onChange={() => patch({ format: f })}
                className="mt-0.5"
              />
              <span>
                {t(COMPETITION_FORMAT_LABELS[f])}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t(COMPETITION_FORMAT_HELP[f])}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {raceFormat === "teams" ? (
        /* ---- Team scoring ---------------------------------------------- */
        <fieldset data-setting="competition-team-scoring" className="space-y-2" disabled={disabled}>
          <legend className="text-osrs-gold text-sm font-semibold">{t("How do teams score?")}</legend>
          <div className="space-y-2" role="radiogroup">
            {COMPETITION_TEAM_SCORING_MODES.map((m) => (
              <label key={m} className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="comp-team-scoring"
                  checked={teamScoring === m}
                  onChange={() => patch({ team_scoring: m })}
                  className="mt-0.5"
                />
                <span>
                  {t(TEAM_SCORING_LABELS[m])}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {t(TEAM_SCORING_HELP[m])}
                  </span>
                </span>
              </label>
            ))}
          </div>
          <p className="text-osrs-parchment-dark/50 text-xs">
            {rankingMode === "points"
              ? t("A member's score is their combined points, bonuses included.")
              : t("A member's score is what they gained; bonus points show alongside.")}{" "}
            {event
              ? t("Set up the teams — and how players get onto them — on the Teams tab.")
              : t("Set up the teams — and how players get onto them — on the Teams step.")}
          </p>
        </fieldset>
      ) : (
        /* ---- Participation (individual races) -------------------------- */
        <fieldset data-setting="competition-who" className="space-y-2" disabled={disabled}>
          <legend className="text-osrs-gold text-sm font-semibold">{t("Who competes?")}</legend>
          <div className="space-y-2" role="radiogroup">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="comp-participation"
                checked={participation === "whole_clan"}
                onChange={() => patch({ participation: "whole_clan" })}
                disabled={groupId == null}
                className="mt-0.5"
              />
              <span>
                {t("Whole clan (automatic)")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t("Every clan member is entered automatically — no sign-up needed, and the roster follows the clan as people join or leave.")}
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="comp-participation"
                checked={participation === "signup"}
                onChange={() => patch({ participation: "signup" })}
                className="mt-0.5"
              />
              <span>
                {t("Players sign up")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t("Players opt in from the event page or the Discord sign-up button.")}
                </span>
              </span>
            </label>
          </div>
        </fieldset>
      )}
    </div>
  );
}

/** mm:ss(.d) time field that round-trips ms (tick precision). */
function TimeInput({ ms, onChange }: { ms: number; onChange: (ms: number) => void }) {
  const [text, setText] = useState(formatTimeMs(ms));
  useEffect(() => setText(formatTimeMs(ms)), [ms]);
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const parsed = parseTimeToMs(text);
        if (parsed != null && parsed >= 600) onChange(parsed);
        else setText(formatTimeMs(ms));
      }}
      placeholder="1:00"
      className={`${field} max-w-20`}
    />
  );
}
