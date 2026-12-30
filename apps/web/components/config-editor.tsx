"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  GROUP_CONFIG_FIELDS,
  comingSoonNote,
  pluginIsOut,
  getConfigField,
  type ConfigField,
  type DiscordRole,
  type GroupSubscription,
  type SubscriptionTier,
} from "@droptracker/api-types";
import {
  saveGroupConfig,
  fetchGroupDiscordChannels,
  fetchGroupPbBosses,
  fetchLootboardStyles,
} from "@/app/(site)/(admin)/groups/[id]/settings/actions";
import { getErrorMessage, isStaleDeploymentError, STALE_DEPLOYMENT_MESSAGE } from "@/lib/errors";
import { hasEntitlement } from "@/lib/entitlements";
import {
  SEASONAL_FIELDS,
  blockLayout,
  fieldBlocks,
  navGroups,
  isFieldShown,
  seasonalKey,
  sectionAnchor,
  sectionForKey,
  settingsView,
  differsFromStart,
  resettableKeys,
  startingValue,
  type SettingsInsertId,
  type SettingsPanelId,
  type SettingsSectionId,
  type VisibleSection,
} from "@/lib/group-settings-sections";
import { collidingVoiceCounters, type VoiceCounter } from "@/lib/voice-counter";
import { broadcastRosterPrompt, type BroadcastRosterPrompt } from "@/lib/clan-broadcast";
import { viewerZone } from "@/components/local-time";
import { Alert, Badge, Button, Card, controlClass, EmptyState, Input, Select, Textarea } from "@/components/ui";
import { GpInput } from "@/components/gp-input";
import { ChannelListDelayHint, DiscordChannelPicker, VoiceChannelListPicker } from "@/components/discord-channel-picker";
import { DiscordRolePicker } from "@/components/discord-role-picker";
import { fetchDiscordRoles } from "@/app/(site)/(admin)/groups/[id]/announcements/actions";
import { BossListPicker } from "@/components/boss-list-picker";
import { MultiSelectOptions } from "@/components/multi-select-options";
import { BoardStylePicker } from "@/components/board-style-picker";
import { DeathMessageListEditor } from "@/components/death-message-list-editor";
import { messageKindForKey } from "@/lib/message-kinds";
import { PetListField } from "@/components/pet-list-field";
import { ClanLogSectionPicker } from "@/components/clan-log-section-picker";
import { SettingsBlock, SettingsSectionShell, SettingsSubheading } from "@/components/settings-section";
import type { DiscordChannel, LootboardStyle } from "@/lib/api";
import { useT } from "@/lib/i18n/areas/groups";
import { rich } from "@/lib/i18n";

type ConfigValue = string | number | boolean | null;
type ConfigMap = Record<string, ConfigValue>;

/**
 * Coerce a raw config value (which the backend may serialize as a string, e.g.
 * "1"/"true"/"120000") into the type its field expects. Prevents footguns like
 * `Boolean("false") === true` when rendering checkbox/number inputs.
 */
function coerce(key: string, raw: ConfigValue): ConfigValue {
  const field = getConfigField(key);
  if (!field || raw == null) return raw ?? null;
  switch (field.type) {
    case "boolean":
      if (typeof raw === "boolean") return raw;
      return ["1", "true", "yes", "on"].includes(String(raw).toLowerCase());
    case "int": {
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }
    default:
      return typeof raw === "string" ? raw : String(raw);
  }
}

function normalize(map: ConfigMap): ConfigMap {
  const out: ConfigMap = {};
  for (const f of GROUP_CONFIG_FIELDS) {
    out[f.key] = coerce(f.key, map[f.key] ?? null);
  }
  for (const f of SEASONAL_FIELDS) {
    const k = seasonalKey(f.key);
    out[k] = coerce(k, map[k] ?? null);
  }
  return out;
}

/* --- Unsaved-edit stash (deploy-skew recovery) -------------------------------
   Admins routinely stage dozens of config edits before pressing Save. If a
   deploy lands in that window the Server Action id goes stale (see
   lib/errors.isStaleDeploymentError) and the only cure is a reload — which,
   unaided, throws the whole batch away. So on that specific failure we park the
   pending patch in sessionStorage (per-tab, dies with the tab) and re-apply it
   after the reload. Written only on that failure, never on every keystroke: a
   draft resurfacing after an ordinary reload would be its own surprise. */
const draftKey = (groupId: number) => `dt:config-draft:${groupId}`;

/** Read and consume this tab's stashed patch, if any. */
function takeDraft(groupId: number): ConfigMap | null {
  try {
    const raw = sessionStorage.getItem(draftKey(groupId));
    if (!raw) return null;
    sessionStorage.removeItem(draftKey(groupId));
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as ConfigMap;
  } catch {
    // Storage disabled/full, or a malformed entry — recover as if there were none.
    return null;
  }
}

/** Stash a patch for the post-reload restore. False when storage is unavailable. */
function stashDraft(groupId: number, patch: ConfigMap): boolean {
  try {
    sessionStorage.setItem(draftKey(groupId), JSON.stringify(patch));
    return true;
  } catch {
    return false;
  }
}

function clearDraft(groupId: number) {
  try {
    sessionStorage.removeItem(draftKey(groupId));
  } catch {
    /* nothing to clear if storage is unavailable */
  }
}

function scrollToSection(id: SettingsSectionId) {
  document.getElementById(sectionAnchor(id))?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * Editors on the settings page that aren't config keys, already bound to
 * their data by the page. The two panels are sections of their own; the
 * inserts render inside a registry section (lib/group-settings-sections.ts
 * says which). They save themselves — nothing here goes through Save.
 */
export type ConfigEditorExtras = Record<SettingsPanelId | SettingsInsertId, ReactNode>;

/**
 * The group settings page: one column of sections with a grouped sidebar, a
 * filter box, a scroll-spy and one Save for every registry field. Not a
 * `<form>` — the list editors and the timeframe board nest inside it with
 * their own inputs, and an Enter in one of those must never save eighty
 * unrelated settings. Save is the button, nothing else.
 */
export function ConfigEditor({
  groupId,
  initial,
  subscription = null,
  tiers: _tiers = [],
  isSuperadmin = false,
  seasonalActive = true,
  startingValues = null,
  pluginVersion = null,
  panelsWithContent,
  hiddenSections,
  extras,
}: {
  groupId: number;
  initial: ConfigMap;
  subscription?: GroupSubscription | null;
  tiers?: SubscriptionTier[];
  isSuperadmin?: boolean;
  /** Global seasonal-processing switch state (from GET /seasonal-status). */
  seasonalActive?: boolean;
  /** What a brand-new group starts with, per key (GET …/config/starting-values).
   * Null when it couldn't be fetched: the registry defaults stand in. */
  startingValues?: Record<string, ConfigValue> | null;
  /** The released plugin version (GET /plugin-release), for `minPlugin`. */
  pluginVersion?: string | null;
  /** List editors that hold entries, for the "changed only" view. */
  panelsWithContent?: Partial<Record<SettingsPanelId, boolean>>;
  /** Sections this group doesn't get (e.g. a feature not rolled out to it). */
  hiddenSections?: readonly SettingsSectionId[];
  extras: ConfigEditorExtras;
}) {
  const t = useT();
  const normalized = useMemo(() => normalize(initial), [initial]);
  const [baseline, setBaseline] = useState<ConfigMap>(normalized);
  const [values, setValues] = useState<ConfigMap>(normalized);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* Set when a save failed purely because this tab predates the running build.
     Retrying can only fail again, so the form pivots to offering a reload. */
  const [staleDeploy, setStaleDeploy] = useState(false);
  /* How many edits were carried across that reload, for the confirmation notice. */
  const [restoredCount, setRestoredCount] = useState(0);

  // Re-apply edits stashed by a deploy-skew failure before the reload. Merged
  // over `values` and not `baseline`, so they read as unsaved changes exactly
  // as they did pre-reload — and any key the server meanwhile already agrees
  // with simply drops out of `changed`.
  useEffect(() => {
    const draft = takeDraft(groupId);
    if (!draft) return;
    setValues((v) => ({ ...v, ...draft }));
    setRestoredCount(Object.keys(draft).length);
  }, [groupId]);

  /* Seed the clan's recap timezone from the first admin to open this page, so
     "post at hour 0" means their midnight instead of UTC's. Written once and
     only when unset: a second admin in another country must not move an already
     configured clan's post time out from under the first. Saved directly rather
     than dropped into the form, so it can't surprise an admin by riding along
     with an unrelated edit — and silently ignored on failure, since the sender
     treats an empty zone as UTC. */
  useEffect(() => {
    if (values.recap_timezone) return;
    const detected = viewerZone();
    if (!detected) return;
    setBaseline((b) => ({ ...b, recap_timezone: detected }));
    setValues((v) => (v.recap_timezone ? v : { ...v, recap_timezone: detected }));
    saveGroupConfig(groupId, { recap_timezone: detected }).catch(() => {});
    // Once per mount: `values` is deliberately not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  // Fetched once here (not per-field) since up to 9 fields share this same list.
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  // Boss names with stored PBs, for the Hall of Fame "bosslist" picker.
  const [bosses, setBosses] = useState<string[]>([]);
  // Lootboard style catalog for the "boardstyle" preview picker.
  const [boardStyles, setBoardStyles] = useState<LootboardStyle[]>([]);
  useEffect(() => {
    let active = true;
    fetchGroupDiscordChannels(groupId)
      .then((res) => {
        if (active) setChannels(res.channels);
      })
      .catch(() => {
        /* picker falls back to manual entry when the list is empty */
      });
    fetchGroupPbBosses(groupId)
      .then((res) => {
        if (active) setBosses(res.bosses);
      })
      .catch(() => {
        /* boss picker falls back to manual entry when the list is empty */
      });
    fetchLootboardStyles(groupId)
      .then((res) => {
        if (active) setBoardStyles(res.styles);
      })
      .catch(() => {
        /* style picker falls back to a numeric input when the list is empty */
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  /* The filter box narrows the page to matching settings — sections and
     fields alike. Purely a view: hidden fields keep their values and still
     count as unsaved changes, so narrowing to one setting, editing it and
     pressing Save behaves exactly like scrolling to it would. */
  const [filter, setFilter] = useState("");

  /* Advanced settings (ConfigField.advanced) stay out of the way until asked
     for: page-wide with the switch (remembered per browser), or one section at
     a time. A setting the group has changed always shows, advanced or not. */
  const [showAdvanced, setShowAdvanced] = useState(false);
  useEffect(() => {
    try {
      setShowAdvanced(window.localStorage.getItem(SHOW_ADVANCED_KEY) === "1");
    } catch {
      /* storage unavailable: start with advanced settings hidden */
    }
  }, []);
  const toggleShowAdvanced = () => {
    setShowAdvanced((on) => {
      const next = !on;
      try {
        window.localStorage.setItem(SHOW_ADVANCED_KEY, next ? "1" : "0");
      } catch {
        /* not remembered, still applied */
      }
      return next;
    });
  };
  const [expanded, setExpanded] = useState<ReadonlySet<SettingsSectionId>>(() => new Set());
  const setSectionExpanded = (id: SettingsSectionId, open: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  const [changedOnly, setChangedOnly] = useState(false);

  /* "Changed" = differs from what a new group starts with, in either the saved
     value or the unsaved draft, so a setting never vanishes mid-edit. */
  const isChanged = useMemo(
    () => (field: ConfigField, key: string) =>
      differsFromStart(field, key, baseline[key], startingValues) ||
      differsFromStart(field, key, values[key], startingValues),
    [baseline, values, startingValues],
  );
  const panelSet = useMemo(
    () =>
      new Set(
        (Object.entries(panelsWithContent ?? {}) as [SettingsPanelId, boolean | undefined][])
          .filter(([, has]) => has)
          .map(([id]) => id),
      ),
    [panelsWithContent],
  );
  const hiddenKey = (hiddenSections ?? []).join(",");
  const hiddenSet = useMemo(
    () => new Set(hiddenKey ? (hiddenKey.split(",") as SettingsSectionId[]) : []),
    [hiddenKey],
  );
  const view = useMemo(
    () =>
      settingsView(filter, {
        showAdvanced,
        expanded,
        changedOnly,
        isChanged,
        panelsWithContent: panelSet,
        hiddenSections: hiddenSet,
      }),
    [filter, showAdvanced, expanded, changedOnly, isChanged, panelSet, hiddenSet],
  );
  const sections = view.sections;
  const groups = useMemo(() => navGroups(sections), [sections]);
  const changedTotal = useMemo(() => {
    let n = 0;
    for (const f of GROUP_CONFIG_FIELDS) if (!f.managed && isChanged(f, f.key)) n++;
    for (const f of SEASONAL_FIELDS) if (isChanged(f, seasonalKey(f.key))) n++;
    return n;
  }, [isChanged]);

  /* Put a section's changed settings back to what a new group starts with.
     Into the draft only: nothing is saved until Save, and Discard undoes it. */
  const [restoredNote, setRestoredNote] = useState<{ section: SettingsSectionId; count: number } | null>(null);
  const restoreSection = (id: SettingsSectionId) => {
    const pairs = resettableKeys(id, isChanged).filter(({ field }) => !isFieldLocked(field));
    if (!pairs.length) return;
    setValues((prev) => {
      const next = { ...prev };
      for (const { field, key } of pairs) next[key] = coerce(key, startingValue(field, key, startingValues) ?? null);
      return next;
    });
    setRestoredNote({ section: id, count: pairs.length });
  };

  // Scroll-spy: highlight whichever section is currently in view.
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(
    sections[0]?.section.id ?? "profile",
  );
  useEffect(() => {
    // The observer only reports sections whose intersection CHANGED, so keep
    // the full set that is inside the band and re-pick the topmost of all of
    // them every time. Picking from the changed entries alone left the old
    // highlight in place whenever a section merely scrolled out of the band.
    const inBand = new Map<string, Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) inBand.set(e.target.id, e.target);
          else inBand.delete(e.target.id);
        }
        let topMost: Element | null = null;
        let topMostY = Infinity;
        for (const el of inBand.values()) {
          const y = el.getBoundingClientRect().top;
          if (y < topMostY) {
            topMostY = y;
            topMost = el;
          }
        }
        if (topMost) setActiveSection(topMost.id.replace(/^cfg-/, "") as SettingsSectionId);
      },
      { rootMargin: "-96px 0px -70% 0px", threshold: 0 },
    );
    for (const s of sections) {
      const el = document.getElementById(sectionAnchor(s.section.id));
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  // Waiting for a plugin release. One that is already on can be turned off.
  const awaitsPlugin = (field: ConfigField) =>
    Boolean(field.minPlugin && !pluginIsOut(field.minPlugin, pluginVersion) && !baseline[field.key]);

  const isFieldLocked = (field: ConfigField) =>
    awaitsPlugin(field) ||
    Boolean(
      field.entitlement &&
        !hasEntitlement(subscription, field.entitlement as "events" | "hall_of_fame", {
          isSuperadmin,
        }),
    );

  // Only send keys whose value changed (FRONTEND_PLAN.md §11.2 bulk upsert).
  const changed = useMemo(() => {
    const patch: ConfigMap = {};
    for (const f of GROUP_CONFIG_FIELDS) {
      if (f.managed || isFieldLocked(f)) continue;
      const v = values[f.key] ?? null;
      if (v !== (baseline[f.key] ?? null)) patch[f.key] = v;
    }
    for (const f of SEASONAL_FIELDS) {
      if (isFieldLocked(f)) continue;
      const k = seasonalKey(f.key);
      const v = values[k] ?? null;
      if (v !== (baseline[k] ?? null)) patch[k] = v;
    }
    return patch;
  }, [values, baseline, subscription, isSuperadmin]);

  const dirtyCount = Object.keys(changed).length;
  const changedBySection = useMemo(() => {
    const counts: Partial<Record<SettingsSectionId, number>> = {};
    for (const key of Object.keys(changed)) {
      const field = getConfigField(key);
      if (!field) continue;
      const id = sectionForKey(key, field);
      counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [changed]);

  /* Two voice counters aimed at one channel (loot, members, clan bank): the bot
     renames them in that order each cycle; e.g. its member-count loop runs
     after its loot loop, so it overwrites the loot name every ten minutes and
     the channel shows nothing but the member count. Silent — no error, and
     Discord logs no audit entry for a rename that changes nothing. Derived from
     the unsaved `values` so the warning appears as the second picker lands on
     the first's channel, not after a save. */
  const voiceCounterCollision = useMemo(() => collidingVoiceCounters(values), [values]);

  const set = (key: string, v: ConfigValue) => setValues((s) => ({ ...s, [key]: v }));

  const onReset = () => {
    setValues(baseline);
    setRestoredNote(null);
    setError(null);
    setStaleDeploy(false);
    setRestoredCount(0);
    clearDraft(groupId);
  };

  const onSave = () => {
    if (!dirtyCount) return;
    setError(null);
    startTransition(async () => {
      try {
        await saveGroupConfig(groupId, changed);
        // Adopt the saved values as the new baseline.
        setBaseline({ ...baseline, ...changed });
        setRestoredCount(0);
        clearDraft(groupId);
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } catch (err) {
        if (isStaleDeploymentError(err)) {
          // Nothing reached the backend — park the batch and send them to a reload.
          const kept = stashDraft(groupId, changed);
          setStaleDeploy(true);
          setError(
            kept
              ? `${t(STALE_DEPLOYMENT_MESSAGE)} ${t.plural(
                  dirtyCount,
                  "Your {count} unsaved change will be restored automatically.",
                  "Your {count} unsaved changes will be restored automatically.",
                )}`
              : t(STALE_DEPLOYMENT_MESSAGE),
          );
          return;
        }
        setError(getErrorMessage(err, t("Couldn't save configuration. Please try again.")));
      }
    });
  };

  /* Broadcast tracking only records clanmates who already have a profile in
     the group, and auto-add is what creates them for players without the
     plugin (lib/clan-broadcast.ts). Prompt for it from the unsaved draft, so it
     shows the moment tracking is switched on. */
  const rosterPrompt = useMemo(() => broadcastRosterPrompt(values, baseline), [values, baseline]);

  /** Callouts that belong above one block of one section. */
  const calloutFor = (sectionId: SettingsSectionId, group: string | null): ReactNode => {
    if (sectionId === "pbs" && group === "Hall of Fame") return <HallOfFameBotCallout groupId={groupId} />;
    if (sectionId === "clan_chat" && group === "Broadcast tracking" && rosterPrompt) {
      return (
        <BroadcastRosterCallout
          state={rosterPrompt}
          onEnable={() => set("auto_provision_members", true)}
        />
      );
    }
    if (sectionId === "voice" && group === null && voiceCounterCollision) {
      return (
        <VoiceCounterCollisionCallout
          channelId={voiceCounterCollision.channelId}
          counters={voiceCounterCollision.counters}
          channelName={channels.find((c) => c.id === voiceCounterCollision.channelId)?.name ?? null}
        />
      );
    }
    return null;
  };

  const filterBox = (
    <Input
      type="search"
      value={filter}
      onChange={(e) => setFilter(e.target.value)}
      placeholder={t("Find a setting…")}
      aria-label={t("Find a setting")}
      className="w-full"
    />
  );

  const viewControls = (
    <div className="space-y-1.5">
      <ViewSwitch
        label={t("Show advanced settings")}
        hint={
          showAdvanced
            ? t("Every setting is showing.")
            : view.hiddenAdvanced > 0
              ? t.plural(
                  view.hiddenAdvanced,
                  "{count} rarely used setting is hidden. Search finds them too.",
                  "{count} rarely used settings are hidden. Search finds them too.",
                )
              : t("Rarely used settings are hidden until you change them.")
        }
        checked={showAdvanced}
        onChange={toggleShowAdvanced}
      />
      <ViewSwitch
        label={t("Only what you've changed")}
        hint={t.plural(
          changedTotal,
          "{count} setting differs from what a new group starts with.",
          "{count} settings differ from what a new group starts with.",
        )}
        checked={changedOnly}
        onChange={() => setChangedOnly((v) => !v)}
      />
    </div>
  );

  /** The line under a section: its hidden advanced settings, and restoring defaults. */
  const sectionFooter = ({ section, hiddenAdvanced, hasAdvanced }: VisibleSection): ReactNode => {
    const openHere = expanded.has(section.id);
    const restorable = changedOnly || filter.trim() ? 0 : resettableKeys(section.id, isChanged).length;
    const note = restoredNote?.section === section.id ? restoredNote.count : 0;
    const showMore = hiddenAdvanced > 0;
    const showLess = !showAdvanced && openHere && hasAdvanced && hiddenAdvanced === 0 && !filter.trim();
    if (!showMore && !showLess && !restorable && !note) return null;
    return (
      <div className="border-osrs-bronze/15 mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-xs">
        {showMore && (
          <button
            type="button"
            className="text-osrs-gold-bright hover:underline"
            onClick={() => setSectionExpanded(section.id, true)}
          >
            {t.plural(hiddenAdvanced, "Show {count} advanced setting", "Show {count} advanced settings")}
          </button>
        )}
        {showLess && (
          <button
            type="button"
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
            onClick={() => setSectionExpanded(section.id, false)}
          >
            {t("Hide advanced settings")}
          </button>
        )}
        {note > 0 ? (
          <span className="text-osrs-parchment-dark/70 ml-auto">
            {t.plural(
              note,
              "Restored {count} setting to the defaults. Save to keep it, or Discard changes.",
              "Restored {count} settings to the defaults. Save to keep it, or Discard changes.",
            )}
          </span>
        ) : restorable > 0 ? (
          <button
            type="button"
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright ml-auto"
            title={t(
              "Puts this section's changed settings back to what a new group starts with. Nothing is saved until you press Save.",
            )}
            onClick={() => restoreSection(section.id)}
          >
            {t("Restore defaults ({count})", { count: restorable })}
          </button>
        ) : null}
      </div>
    );
  };

  const renderFields = (
    sectionId: SettingsSectionId,
    fields: ConfigField[],
    keyFor: (field: ConfigField) => string,
    startIndex: number,
  ) =>
    fieldBlocks(fields).map((block, i) => (
      <SettingsBlock key={block.group ?? "_"} first={startIndex + i === 0}>
        {block.group && <SettingsSubheading>{t(block.group)}</SettingsSubheading>}
        {calloutFor(sectionId, block.group)}
        <FieldGrid
          fields={block.fields}
          keyFor={keyFor}
          values={values}
          set={set}
          channels={channels}
          bosses={bosses}
          boardStyles={boardStyles}
          isFieldLocked={isFieldLocked}
          groupId={groupId}
        />
      </SettingsBlock>
    ));

  const renderSection = (visible: VisibleSection) => {
    const { section, fields, inserts } = visible;
    const id = sectionAnchor(section.id);
    const count = changedBySection[section.id];
    const badge = count ? <UnsavedBadge count={count} /> : null;

    if (section.kind === "panel") {
      return (
        <SettingsSectionShell key={section.id} id={id} label={t(section.label)} blurb={section.blurb ? t(section.blurb) : section.blurb}>
          {extras[section.id as SettingsPanelId]}
        </SettingsSectionShell>
      );
    }

    if (section.kind === "seasonal") {
      return (
        <SettingsSectionShell key={section.id} id={id} label={t(section.label)} blurb={section.blurb ? t(section.blurb) : section.blurb} badge={badge}>
          {!seasonalActive && (
            <div className="mb-4">
              <Alert variant="info">
                {t(
                  "Seasonal processing is currently disabled globally — these settings will take effect again when the next seasonal game mode goes live.",
                )}
              </Alert>
            </div>
          )}
          {renderFields(section.id, fields, (f) => seasonalKey(f.key), 0)}
          {sectionFooter(visible)}
        </SettingsSectionShell>
      );
    }

    // Registry section: its inserts around its field blocks, in one stack of
    // hairline-separated blocks so an insert reads as part of the section.
    const top = inserts.filter((i) => i.position === "top");
    const bottom = inserts.filter((i) => i.position === "bottom");
    const blockCount = fieldBlocks(fields).length;
    return (
      <SettingsSectionShell key={section.id} id={id} label={t(section.label)} blurb={section.blurb ? t(section.blurb) : section.blurb} badge={badge}>
        {/* Once, where the routing lives — nine sections carry a channel
            picker now, and every picker already offers manual id entry. */}
        {section.id === "channels" && <ChannelListDelayHint className="mb-4" />}
        {top.map((insert, i) => (
          <SettingsBlock key={insert.id} first={i === 0}>
            {extras[insert.id]}
          </SettingsBlock>
        ))}
        {renderFields(section.id, fields, (f) => f.key, top.length)}
        {bottom.map((insert, i) => (
          <SettingsBlock key={insert.id} first={top.length + blockCount + i === 0}>
            {extras[insert.id]}
          </SettingsBlock>
        ))}
        {sectionFooter(visible)}
      </SettingsSectionShell>
    );
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-4">
          {filterBox}
          {viewControls}
          <nav className="space-y-3 text-sm" aria-label={t("Settings sections")}>
            {groups.map((group) => (
              <div key={group.nav}>
                <div className="text-osrs-parchment-dark/50 mb-1 px-3 text-[10px] font-semibold tracking-wide uppercase">
                  {t(group.nav)}
                </div>
                <div className="space-y-0.5">
                  {group.sections.map(({ section }) => {
                    const active = activeSection === section.id;
                    const count = changedBySection[section.id];
                    return (
                      <a
                        key={section.id}
                        href={`#${sectionAnchor(section.id)}`}
                        aria-current={active ? "location" : undefined}
                        onClick={(e) => {
                          e.preventDefault();
                          scrollToSection(section.id);
                        }}
                        className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 transition-colors ${
                          active
                            ? "bg-osrs-bronze text-osrs-parchment"
                            : "text-osrs-parchment-dark/80 hover:bg-osrs-surface-2"
                        }`}
                      >
                        <span className="truncate">{t(section.label)}</span>
                        {count ? <UnsavedBadge count={count} /> : null}
                      </a>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>
      </aside>

      <div className="min-w-0 space-y-6 pb-24">
        <div className="space-y-2 lg:hidden">
          {filterBox}
          {viewControls}
        </div>

        {sections.length === 0 && (
          <Card padding="p-6">
            {changedOnly && !filter.trim() ? (
              <EmptyState
                title={t("Nothing changed yet")}
                hint={t("Every setting is still at what a new group starts with.")}
              />
            ) : (
              <EmptyState
                title={t("No settings match “{filter}”", { filter: filter.trim() })}
                hint={
                  changedOnly
                    ? t("Only settings you've changed are showing. Turn that off to search everything.")
                    : t("Try another word — settings match on their name, description and section.")
                }
              />
            )}
            <div className="mt-3 text-center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFilter("");
                  setChangedOnly(false);
                }}
              >
                {t("Show all settings")}
              </Button>
            </div>
          </Card>
        )}

        {sections.map(renderSection)}

        <div className="save-bar glass border-osrs-bronze/30 sticky bottom-0 -mx-1 space-y-2 rounded-lg border px-4 py-3 shadow-lg">
          {restoredCount > 0 && (
            <Alert variant="info">
              {t.plural(
                restoredCount,
                "Restored {count} unsaved change from before the site updated — review them and save.",
                "Restored {count} unsaved changes from before the site updated — review them and save.",
              )}
            </Alert>
          )}
          {error && (
            <Alert variant="error">
              {error}
              {staleDeploy && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="bg-osrs-red/20 hover:bg-osrs-red/30 ml-2 rounded px-2 py-0.5 font-medium underline underline-offset-2"
                >
                  {t("Reload now")}
                </button>
              )}
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={onSave}
              // Once the build has moved on, another Save can only fail the same
              // way — the reload above is the only path forward.
              disabled={!dirtyCount || pending || staleDeploy}
              className="rounded-lg"
            >
              {pending
                ? t("Saving…")
                : dirtyCount
                  ? t.plural(dirtyCount, "Save {count} change", "Save {count} changes")
                  : t("Save changes")}
            </Button>
            {dirtyCount > 0 && !pending && (
              <button
                type="button"
                onClick={onReset}
                className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
              >
                {t("Discard changes")}
              </button>
            )}
            {saved && <span className="text-osrs-green text-sm">{t("Saved.")}</span>}
            {/* No sidebar below lg: the jump menu rides in the bar that is
                always on screen instead. */}
            <div className="ml-auto lg:hidden">
              <Select
                value=""
                aria-label={t("Jump to section")}
                onChange={(e) => {
                  if (e.target.value) scrollToSection(e.target.value as SettingsSectionId);
                }}
                className="max-w-[12rem]"
              >
                <option value="">{t("Jump to…")}</option>
                {groups.map((group) => (
                  <optgroup key={group.nav} label={t(group.nav)}>
                    {group.sections.map(({ section }) => {
                      const count = changedBySection[section.id];
                      return (
                        <option key={section.id} value={section.id}>
                          {t(section.label)}
                          {count ? ` (${count})` : ""}
                        </option>
                      );
                    })}
                  </optgroup>
                ))}
              </Select>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const SHOW_ADVANCED_KEY = "dt:settings-show-advanced";

/** A small labelled switch for how the page is shown (not a setting). */
function ViewSwitch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      title={hint}
      className="hover:bg-osrs-surface-2 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-sm transition-colors"
    >
      <span className="min-w-0">
        <span className="block">{label}</span>
        <span className="text-osrs-parchment-dark/55 block text-[11px] leading-snug">{hint}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
          checked ? "bg-osrs-gold" : "bg-osrs-stone/50"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-3" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function UnsavedBadge({ count }: { count: number }) {
  const t = useT();
  return (
    <span
      className="bg-osrs-gold text-osrs-brown-dark rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
      title={t.plural(count, "{count} unsaved change", "{count} unsaved changes")}
    >
      {count}
    </span>
  );
}

/**
 * One block of fields. Toggles sit two to a row, inputs two to a row, wide
 * inputs (textarea, lists, the message editor) on a row of their own. A block
 * whose first field is a toggle — usually a master "Notify X" switch — shows
 * its toggles first so the switch reads as the heading of what follows;
 * otherwise inputs come first (Drop notifications opens on the minimum value).
 */
function FieldGrid({
  fields,
  keyFor,
  values,
  set,
  channels,
  bosses,
  boardStyles,
  isFieldLocked,
  groupId,
}: {
  fields: ConfigField[];
  keyFor: (field: ConfigField) => string;
  values: ConfigMap;
  set: (key: string, v: ConfigValue) => void;
  channels: DiscordChannel[];
  bosses: string[];
  boardStyles: LootboardStyle[];
  isFieldLocked: (field: ConfigField) => boolean;
  groupId: number;
}) {
  const { leadWithToggles, toggles, compact, wide } = blockLayout(
    fields.filter((f) => isFieldShown(f, keyFor, values)),
  );
  const hasInputs = compact.length > 0 || wide.length > 0;
  const divider = "border-osrs-bronze/20 mt-5 border-t pt-5";

  const inputs = hasInputs ? (
    <div className={leadWithToggles && toggles.length > 0 ? divider : ""}>
      {compact.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {compact.map((f) => (
            <InputField
              key={keyFor(f)}
              field={f}
              value={values[keyFor(f)] ?? f.default}
              onChange={(v) => set(keyFor(f), v)}
              channels={channels}
              bosses={bosses}
              boardStyles={boardStyles}
              locked={isFieldLocked(f)}
              groupId={groupId}
            />
          ))}
        </div>
      )}
      {wide.length > 0 && (
        <div className={`space-y-4 ${compact.length > 0 ? "mt-4" : ""}`}>
          {wide.map((f) => (
            <InputField
              key={keyFor(f)}
              field={f}
              value={values[keyFor(f)] ?? f.default}
              onChange={(v) => set(keyFor(f), v)}
              channels={channels}
              bosses={bosses}
              boardStyles={boardStyles}
              locked={isFieldLocked(f)}
              groupId={groupId}
              // Unsaved checkbox state, so a message list's preview flips
              // placement instantly with its toggle.
              deathAsEmbed={Boolean(
                values[`${messageKindForKey(f.key)}_message_as_embed_description`] ?? false,
              )}
            />
          ))}
        </div>
      )}
    </div>
  ) : null;

  const switches =
    toggles.length > 0 ? (
      <div className={`grid gap-3 sm:grid-cols-2 ${!leadWithToggles && hasInputs ? divider : ""}`}>
        {toggles.map((f) => (
          <ToggleField
            key={keyFor(f)}
            field={f}
            value={Boolean(values[keyFor(f)] ?? f.default)}
            onChange={(v) => set(keyFor(f), v)}
            locked={isFieldLocked(f)}
            groupId={groupId}
          />
        ))}
      </div>
    ) : null;

  return leadWithToggles ? (
    <>
      {switches}
      {inputs}
    </>
  ) : (
    <>
      {inputs}
      {switches}
    </>
  );
}

/** WAI-ARIA switch pattern — a single focusable element, not a checkbox + separate label. */
function ToggleField({
  field,
  value,
  onChange,
  locked = false,
  groupId,
}: {
  field: ConfigField;
  value: boolean;
  onChange: (v: boolean) => void;
  locked?: boolean;
  groupId: number;
}) {
  const t = useT();
  const pendingNote = comingSoonNote(field);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-disabled={locked}
      disabled={locked}
      onClick={() => !locked && onChange(!value)}
      className="border-osrs-bronze/15 hover:border-osrs-gold/40 bg-osrs-surface-2/50 flex w-full items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium">
          {t(field.label)}
          {locked && !field.minPlugin ? (
            <span className="text-osrs-parchment-dark/50 ml-1 text-xs">🔒 Premium</span>
          ) : null}
          {pendingNote || (locked && field.minPlugin) ? <ComingSoonBadge /> : null}
        </span>
        <span className="text-osrs-parchment-dark/60 mt-0.5 block text-xs">{t(field.help)}</span>
        {pendingNote ? <ComingSoonHint note={pendingNote} /> : null}
        {locked && field.minPlugin ? (
          <span className="mt-1 block text-xs text-sky-400/90">
            {t("Available once plugin version {version} is out.", { version: field.minPlugin })}
          </span>
        ) : locked ? (
          <LockedFieldHint groupId={groupId} />
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
          value ? "bg-osrs-gold" : "bg-osrs-stone/50"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-5 transform rounded-full bg-white shadow transition-transform ${
            value ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function InputField({
  field,
  value,
  onChange,
  channels,
  bosses,
  boardStyles = [],
  locked = false,
  groupId,
  deathAsEmbed = false,
}: {
  field: ConfigField;
  value: ConfigValue;
  onChange: (v: ConfigValue) => void;
  channels: DiscordChannel[];
  bosses: string[];
  boardStyles?: LootboardStyle[];
  locked?: boolean;
  groupId: number;
  deathAsEmbed?: boolean;
}) {
  const t = useT();
  const disabled = locked;
  const pendingNote = comingSoonNote(field);
  // A checkbox list labels each of its own boxes, and labels can't nest.
  // A role picker is a row of buttons, and a <label> would forward every
  // click on it to the first one.
  const Wrapper =
    field.type === "multiselect" ||
    field.type === "role" ||
    field.type === "petlist" ||
    field.type === "sectionlist"
      ? "div"
      : "label";
  return (
    <Wrapper className={`block ${disabled ? "opacity-60" : ""}`}>
      <span className="block text-sm font-medium">
        {t(field.label)}
        {locked ? <span className="text-osrs-parchment-dark/50 ml-1 text-xs">🔒 Premium</span> : null}
        {pendingNote ? <ComingSoonBadge /> : null}
      </span>
      <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">{t(field.help)}</span>
      {pendingNote ? <ComingSoonHint note={pendingNote} /> : null}
      {locked ? <LockedFieldHint groupId={groupId} /> : null}
      {field.type === "select" ? (
        <Select
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full disabled:cursor-not-allowed"
        >
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.label)}
            </option>
          ))}
        </Select>
      ) : field.type === "text" ? (
        <Textarea
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full disabled:cursor-not-allowed"
          rows={2}
        />
      ) : field.type === "int" && field.unit ? (
        // Amounts with six-plus zeros in them: typed as shorthand, shown back
        // resolved. `emptyAs` is the field's own floor, so clearing the box
        // means "no threshold" rather than sending a null the backend rejects.
        <GpInput
          min={field.min}
          max={field.max}
          value={Number(value ?? field.default ?? 0)}
          emptyAs={field.min ?? 0}
          unit={field.unit}
          hint={t("Empty saves as {value}", { value: field.min ?? 0 })}
          onChange={onChange}
          disabled={disabled}
          className={controlClass("md", "default", "w-full disabled:cursor-not-allowed")}
        />
      ) : field.type === "int" ? (
        <Input
          type="number"
          min={field.min}
          max={field.max}
          value={value == null ? "" : Number(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          disabled={disabled}
          className="w-full disabled:cursor-not-allowed"
        />
      ) : field.type === "role" ? (
        <RoleFieldPicker
          groupId={groupId}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "channel" ? (
        <DiscordChannelPicker
          channels={channels}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
          // The vc_to_display_* stat displays want a voice channel; everything
          // else wants somewhere postable.
          mode={field.channelKind === "voice" ? "voice" : "sendable"}
        />
      ) : field.type === "csv" && field.channelKind === "voice" ? (
        <VoiceChannelListPicker
          channels={channels}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "multiselect" ? (
        <MultiSelectOptions
          field={field}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "bosslist" ? (
        <BossListPicker
          bosses={bosses}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "petlist" ? (
        <PetListField
          groupId={groupId}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "sectionlist" ? (
        <ClanLogSectionPicker
          groupId={groupId}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "messagelist" ? (
        <DeathMessageListEditor
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          asEmbedDescription={deathAsEmbed}
          kind={messageKindForKey(field.key)}
          disabled={disabled}
        />
      ) : field.type === "boardstyle" ? (
        <BoardStylePicker
          styles={boardStyles}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : field.type === "password" ? (
        <PasswordInput
          name={field.key}
          value={String(value ?? "")}
          onChange={(v) => onChange(v)}
          disabled={disabled}
        />
      ) : (
        <Input
          type="text"
          value={String(value ?? "")}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          maxLength={field.maxLength}
          className="w-full disabled:cursor-not-allowed"
          placeholder={field.type === "csv" ? t("comma,separated") : ""}
        />
      )}
      {field.templateTokens ? (
        <TemplatePreview tokens={field.templateTokens} template={String(value ?? "")} fallback={String(field.default ?? "")} />
      ) : null}
    </Wrapper>
  );
}

/** Live preview of a name template, plus a warning when the value token is missing.
 *
 * Mirrors `render_channel_name` in the bot's `services/channel_name_render.py`:
 * blank template falls back to the default, tokens substitute, and a template
 * with no required token gets the value APPENDED rather than dropped. Keep the
 * two in step — the whole point is that what an admin sees here is what the
 * channel is named ten minutes later.
 */
function TemplatePreview({
  tokens,
  template,
  fallback,
}: {
  tokens: NonNullable<ConfigField["templateTokens"]>;
  template: string;
  fallback: string;
}) {
  const t = useT();
  const source = template.trim() === "" ? fallback : template;
  const missing = tokens.filter((tok) => tok.required && !source.includes(tok.token));
  let rendered = source;
  for (const tok of tokens) rendered = rendered.split(tok.token).join(tok.sample);
  for (const tok of missing) rendered = `${rendered.trimEnd()} ${tok.sample}`.trim();
  rendered = rendered.slice(0, 100);

  return (
    <div className="mt-1 space-y-1">
      <div className="text-osrs-parchment-dark/60 text-xs">
        {rich(
          t,
          "Preview: <preview/>",
          { preview: () => <span className="text-osrs-gold-bright font-mono">{rendered || "\u00a0"}</span> },
        )}
      </div>
      {missing.length > 0 ? (
        <div className="text-osrs-parchment-dark/70 text-xs">
          {rich(
            t,
            "<b>Heads up:</b> your template has no <tokens/>, so the number is added on the end. Put the placeholder where you want it to control the position.",
            {
              b: (c) => <span className="text-osrs-gold-bright">{c}</span>,
              tokens: () =>
                missing.map((tok) => (
                  <code key={tok.token} className="font-mono">
                    {tok.token}
                  </code>
                )),
            },
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Masked input for secret config values (e.g. the WOM verification code),
 * with a reveal toggle. `autoComplete="off"` is not honored by Chrome/Safari
 * on type="password" inputs (they autofill saved site passwords into any
 * password field regardless), so we use `autoComplete="new-password"`
 * instead — the one value browsers actually respect for "don't offer a
 * saved credential here", since these values aren't login passwords. */
function PasswordInput({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="relative">
      <Input
        type={revealed ? "text" : "password"}
        autoComplete="new-password"
        // A per-field name (not "password"/"code") keeps autofill heuristics,
        // which sniff the name as well as the type, from treating this as a
        // login field. Unique per key, so two secret fields never collide.
        name={`dt-cfg-${name}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="w-full pr-16 disabled:cursor-not-allowed"
      />
      <button
        type="button"
        onClick={() => setRevealed((r) => !r)}
        disabled={disabled}
        className="text-osrs-parchment-dark/60 hover:text-osrs-parchment-dark absolute inset-y-0 right-2 my-auto text-xs disabled:cursor-not-allowed"
        aria-label={revealed ? t("Hide value") : t("Show value")}
      >
        {revealed ? t("Hide") : t("Show")}
      </button>
    </div>
  );
}

/**
 * The Hall of Fame used to be posted by its own Discord application, so groups
 * had to invite a second bot and kept enabling these settings while nothing
 * posted. The main bot now runs the Hall of Fame itself, and a group moves
 * across by REMOVING the old bot: services/hall_of_fame.py notices it is gone,
 * deletes the boards it left behind and takes the channel over permanently.
 * That is why this tells people to kick a bot rather than invite one — and why
 * the old invite link is gone.
 */
function HallOfFameBotCallout({ groupId }: { groupId: number }) {
  const t = useT();
  const strong = (c: ReactNode) => <strong>{c}</strong>;
  return (
    <div className="border-osrs-gold/30 bg-osrs-brown-dark/40 mb-4 rounded-lg border p-4">
      <p className="text-osrs-gold-bright text-sm font-medium">
        {t("Still have the old Hall of Fame bot? You can remove it")}
      </p>
      <p className="text-osrs-parchment-dark/80 mt-1 text-xs leading-relaxed">
        {rich(
          t,
          "The main DropTracker bot now posts Hall of Fame leaderboards itself. If <b>DropTracker Hall of Fame</b> (the separate bot) is still in your server, kick it — the main bot will clean up the messages it left behind and rebuild the board within about 10 minutes. No invite, and no second bot, is needed any more.",
          { b: strong },
        )}
      </p>
      <p className="text-osrs-parchment-dark/80 mt-2 text-xs leading-relaxed">
        {rich(
          t,
          "The main bot needs <b>View Channel</b>, <b>Send Messages</b>, <b>Embed Links</b> and <b>Read Message History</b> in the Hall of Fame channel you pick below. Granting it <b>Manage Messages</b> as well lets it delete the retired bot's old leaderboards for you; without that they stay until someone removes them by hand. If the channel is private, add the bot (or its role) to the channel's permissions.",
          { b: strong },
        )}
      </p>
      <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
        {t(
          "Never had the separate bot? Nothing to do — leaderboards are rebuilt automatically and can take up to ~10 minutes to first appear.",
        )}
      </p>
      <p className="text-osrs-parchment-dark/80 mt-2 text-xs">
        {rich(
          t,
          "Want to change what each boss message shows, like the highest kill count, top looters or icons? <a>Design your Hall of Fame layout</a>.",
          {
            a: (c) => (
              <Link href={`/groups/${groupId}/hall-of-fame` as Route} className="text-osrs-gold-bright underline">
                {c}
              </Link>
            ),
          },
        )}
      </p>
    </div>
  );
}

/** Shown when both voice counters resolve to the same channel.
 *
 * Not a save-blocker: the pair is only broken once both are set, and an admin
 * mid-edit (having picked the channel for one counter and not yet moved the
 * other) shouldn't be locked out of saving the rest of the page. It explains
 * the fix — a second voice channel — because "it stopped working" is how this
 * reaches support otherwise. */
function BroadcastRosterCallout({
  state,
  onEnable,
}: {
  state: BroadcastRosterPrompt;
  onEnable: () => void;
}) {
  const t = useT();
  if (state === "pending") {
    return (
      <div className="border-osrs-gold/30 bg-osrs-brown-dark/40 mb-4 rounded-lg border p-4">
        <p className="text-osrs-gold-bright text-sm font-medium">{t("Auto-add will turn on when you save")}</p>
        <p className="text-osrs-parchment-dark/80 mt-1 text-xs leading-relaxed">
          {t(
            "After saving, everyone in your WiseOldMan group gets a DropTracker profile within about an hour, and their broadcasts start being tracked.",
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="border-osrs-gold/30 bg-osrs-brown-dark/40 mb-4 rounded-lg border p-4">
      <p className="text-osrs-gold-bright text-sm font-medium">{t("Turn on Auto-add WiseOldMan members too")}</p>
      <p className="text-osrs-parchment-dark/80 mt-1 text-xs leading-relaxed">
        {rich(
          t,
          "Broadcasts can only be tracked for players who already have a DropTracker profile in your group. Clanmates who don't use the plugin usually don't have one, so their drops are skipped. <b>Auto-add WiseOldMan members</b> creates a profile for everyone in your WiseOldMan group.",
          { b: (c) => <strong>{c}</strong> },
        )}
      </p>
      <Button type="button" size="sm" className="mt-3" onClick={onEnable}>
        {t("Turn on Auto-add")}
      </Button>
    </div>
  );
}

function VoiceCounterCollisionCallout({
  channelId,
  channelName,
  counters,
}: {
  channelId: string;
  channelName: string | null;
  counters: readonly VoiceCounter[];
}) {
  const t = useT();
  // The bot renames in VOICE_COUNTERS order, so the last one here wins.
  const winner = counters[counters.length - 1];
  if (!winner) return null;
  const losers = counters.slice(0, -1);
  const join = (items: string[]) =>
    items.length <= 1
      ? items.join("")
      : t("{list} and {last}", { list: items.slice(0, -1).join(", "), last: items[items.length - 1] });
  const labels = counters.map((c) => t(c.label));
  const tags = {
    b: (c: ReactNode) => <strong>{c}</strong>,
    code: (c: ReactNode) => <code className="font-mono">{c}</code>,
  };
  const vars = {
    labels: join(labels),
    channel: channelName ? `#${channelName}` : channelId,
    shows: t(winner.shows),
    others: join(losers.map((c) => t(c.shows))),
  };
  return (
    <div className="border-osrs-red/40 bg-osrs-red/10 mb-4 rounded-lg border p-4">
      <p className="text-osrs-red text-sm font-medium">
        {counters.length === 2
          ? t("Two voice counters point at the same channel")
          : t("Several voice counters point at the same channel")}
      </p>
      <p className="text-osrs-parchment-dark/80 mt-1 text-xs leading-relaxed">
        {counters.length === 2
          ? rich(
              t,
              "<b>{labels}</b> are both set to <code>{channel}</code>. A channel can only have one name, and the {shows} is written last — so that channel will show the {shows} and your <b>{others} will never appear</b>.",
              tags,
              vars,
            )
          : rich(
              t,
              "<b>{labels}</b> are all set to <code>{channel}</code>. A channel can only have one name, and the {shows} is written last — so that channel will show the {shows} and your <b>{others} will never appear</b>.",
              tags,
              vars,
            )}
      </p>
      <p className="text-osrs-parchment-dark/80 mt-2 text-xs leading-relaxed">
        {t(
          "Make a separate voice channel for each counter, or clear the ones you don't want. Leaving them as they are is not an error the bot can report — the other names are simply overwritten every ten minutes.",
        )}
      </p>
    </div>
  );
}

/* --- "Coming soon" fields ----------------------------------------------------
   Settings routinely ship here before the RuneLite plugin update that actually
   feeds them clears the Plugin Hub. Left unmarked, that gap reads as a bug —
   admins turn the setting on, see nothing happen, and open a ticket. So a field
   flagged `comingSoon` in the registry wears a badge and states what it is
   waiting on, while staying editable: configure it once now, and it starts
   working when the release lands. */

function ComingSoonBadge() {
  const t = useT();
  return (
    <Badge variant="sky" className="ml-2 align-middle" title={t("Not live yet")}>
      <span aria-hidden>⏳</span>
      {t("Coming soon")}
    </Badge>
  );
}

function ComingSoonHint({ note }: { note: string }) {
  const t = useT();
  return <span className="mt-1 block text-xs text-sky-400/90">{t(note)}</span>;
}

function LockedFieldHint({ groupId }: { groupId: number }) {
  const t = useT();
  return (
    <a
      href={`/groups/${groupId}/subscription`}
      className="text-osrs-gold-bright mt-1 block text-xs hover:underline"
    >
      {t("Upgrade subscription to unlock →")}
    </a>
  );
}


/** One Discord role from the group's guild, or none. Roles load on first
 *  render (most groups never open a settings page that has one). Clicking the
 *  chosen role again clears it. */
function RoleFieldPicker({
  groupId,
  value,
  onChange,
  disabled,
}: {
  groupId: number;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [roles, setRoles] = useState<DiscordRole[] | null>(null);
  useEffect(() => {
    let active = true;
    fetchDiscordRoles(groupId)
      .then((res) => {
        if (active) setRoles(res.roles);
      })
      .catch(() => {
        if (active) setRoles([]);
      });
    return () => {
      active = false;
    };
  }, [groupId]);
  return (
    <fieldset disabled={disabled} className="disabled:cursor-not-allowed">
      <DiscordRolePicker
        roles={roles}
        selected={value ? [value] : []}
        onToggle={(id) => onChange(id === value ? "" : id)}
      />
    </fieldset>
  );
}
