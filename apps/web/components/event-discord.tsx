"use client";

/**
 * Per-event Discord settings page body (Task 19, events-prd.md D8) — split out
 * of the event manager onto its own page
 * (`/groups/[id]/events/[eventId]/discord`).
 *
 * Guild select is scoped to servers the signed-in user may target — ones they
 * manage on Discord (owner / Manage Server) or whose DropTracker group they
 * administer — intersected with the guilds the bot is in (`bot:guilds`). This
 * still allows a dedicated event server, not just the group's home guild, but
 * not a server the user has no authority over. One channel picker per
 * notification kind. Both lists come from bot-maintained Redis caches via the
 * Web API; when a cache is stale the UI falls back to manual-id entry and the
 * backend asks the bot to warm the cache for the next attempt. The dropdown is
 * only cosmetic — the Web API re-checks guild authority on save.
 *
 * Also edits the event's message-verbosity toggles and live-leaderboard knobs
 * (`messages` on GET/PUT /events/{id}/discord — web_events.message_config).
 * Everything saves through the ONE save button at the bottom.
 *
 * Nothing here autosaves, and the form is long enough (and mounted in enough
 * places — its own page, the manager's Discord tab, the setup wizard's Discord
 * step) that admins were walking away from edits that never reached the
 * backend. So the draft is diffed against the last server copy: the save bar
 * sticks to the bottom of the viewport and turns loud while dirty, each
 * collapsed section flags itself, leaving the page or clicking a link warns,
 * and `onDirtyChange` lets the manager/wizard guard their own tab and step
 * switches.
 */
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  EVENT_CHANNEL_KINDS,
  type DiscordRole,
  type EventChannelConfig,
  type EventChannelKind,
  type EventDiscordPolicy,
  type EventMessageConfig,
  type EventMessageToggleKey,
  type EventPingKey,
  type EventScheduledEventState,
  type EventTaskProgressMode,
  type EventTeamDiscordConfig,
  type EventTeamDiscordInput,
  type EventTeamDiscordRetention,
  type TeamDiscordTeamState,
} from "@droptracker/api-types";
import type { DiscordChannel, EventDiscordGuild } from "@/lib/api";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import { Alert } from "@/components/ui";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import { CollapsibleSection } from "@/components/collapsible-section";
import {
  EventLayoutOverrides,
  saveLayoutEdits,
  type LayoutEdits,
} from "@/components/event-layout-editor";
import { DEFAULT_DISCORD_LEAD, DiscordEventLead } from "@/components/discord-event-lead";
import { RaceMessages, raceLayoutTypes } from "@/components/event-discord-race";
import { ToggleRow } from "@/components/toggle-row";
import { isCompetitionKind } from "@/lib/competition";
import { ChannelListDelayHint, DiscordChannelPicker } from "@/components/discord-channel-picker";
import { DiscordRolePicker } from "@/components/discord-role-picker";
import {
  configToDraft,
  dirtySections,
  sectionFingerprints,
  type DirtySection,
} from "@/lib/event-discord-dirty";
import { confirmDiscard, useUnsavedChanges } from "@/lib/use-unsaved-changes";
import {
  getEventDiscord,
  getEventTeamDiscord,
  listEventDiscordChannels,
  listEventDiscordGuilds,
  listEventDiscordRoles,
  saveEventDiscord,
  listDiscordCopySources,
  saveEventTeamDiscord,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";

const LEAVE_MESSAGE = msg(
  "This event's Discord settings have unsaved changes. Leave without saving them?",
);
const COPY_MESSAGE = msg(
  "You have unsaved changes to this event's Discord settings. Copying from another event replaces them. Copy anyway?",
);
const SCOPE_SWITCH_MESSAGE = msg(
  "You have unsaved changes to this scope's Discord settings. Switching clans discards them. Switch anyway?",
);

const PING_META: Record<EventPingKey, { label: string; hint: string }> = {
  event_created: {
    label: msg("Discord event created"),
    hint: msg("Pinged in Announcements with a link when the scheduled event appears on the server."),
  },
  event_started: {
    label: msg("Event started"),
    hint: msg("Pinged on the start announcement."),
  },
  event_ended: {
    label: msg("Event ended"),
    hint: msg("Pinged on the final-standings announcement."),
  },
  event_window_opened: {
    label: msg("Scoring window opens"),
    hint: msg("Pinged each time a scoring window opens on a recurring schedule — the “the weekend is live” nudge. Only fires for events that repeat."),
  },
};

const KIND_META: Record<EventChannelKind, { label: string; hint: string }> = {
  announcements: {
    label: msg("Announcements"),
    hint: msg("Event start & end. Also the fallback for every kind below."),
  },
  completions: {
    label: msg("Completions"),
    hint: msg("Task completions, bingo cells, line & blackout bonuses."),
  },
  leaderboard: {
    label: msg("Leaderboard"),
    hint: msg("Lead changes with the top-3 standings. A live standings board is posted here when the event starts and kept up to date."),
  },
  admin: {
    label: msg("Admin"),
    hint: msg("Completions awaiting review (deep-links to the Review queue)."),
  },
};

/** The channels of a Skill/Boss of the Week: no tasks, so no completions. */
const RACE_KIND_META: Partial<Record<EventChannelKind, { label: string; hint: string }>> = {
  announcements: {
    label: msg("Announcements"),
    hint: msg("The start and the results. Also used when a channel below is empty."),
  },
  leaderboard: {
    label: msg("Leaderboard"),
    hint: msg("The live standings and new leaders."),
  },
  admin: {
    label: msg("Admin"),
    hint: msg("Alerts for your staff."),
  },
  completions: {
    label: msg("Bonus awards"),
    hint: msg("A post for every bonus. Empty: Announcements."),
  },
};

/** Header chip marking a collapsed section that's holding unsaved edits. */
function UnsavedBadge() {
  const t = useT();
  return (
    <span className="border-osrs-gold/50 bg-osrs-gold/10 text-osrs-gold-bright rounded border px-1.5 py-px text-[10px] font-semibold tracking-wide uppercase">
      {t("unsaved")}
    </span>
  );
}

/** Small muted group label inside the verbosity section. */
function ToggleGroupLabel({ children }: { children: string }) {
  return (
    <p className="text-osrs-parchment-dark/50 text-xs font-medium tracking-wide uppercase">
      {children}
    </p>
  );
}

/** Provisioning-state chip for one team's row in "Team channels & roles".
 * The bot writes sync_status back as it works; nothing provisioned yet
 * (null) renders as a dash. */
function TeamSyncStatus({ team }: { team: TeamDiscordTeamState }) {
  const t = useT();
  if (team.sync_status === "failed") {
    return (
      <span
        className="border-osrs-red/40 bg-osrs-red/10 text-osrs-red rounded border px-1.5 py-px text-[10px] font-semibold"
        title={team.last_error ?? t("The bot couldn't provision this team — check its permissions and save again.")}
      >
        {t("failed")}
      </span>
    );
  }
  if (team.sync_status === "pending") {
    return <span className="text-osrs-parchment-dark/60 text-xs">{t("creating…")}</span>;
  }
  if (team.sync_status === "delete_pending") {
    return <span className="text-osrs-parchment-dark/60 text-xs">{t("removing…")}</span>;
  }
  if (team.sync_status === "synced") {
    return (
      <span className="flex flex-wrap items-center gap-x-2 text-xs">
        {team.role_id && (
          <span className="text-osrs-gold-bright whitespace-nowrap" title={t("Role id {id}", { id: team.role_id })}>
            {t("@role ✓")}
          </span>
        )}
        {team.channel_id && (
          <span
            className="text-osrs-gold-bright whitespace-nowrap"
            title={
              team.channel_kind === "thread"
                ? t("Thread id {id}", { id: team.channel_id })
                : t("Channel id {id}", { id: team.channel_id })
            }
          >
            {team.channel_kind === "thread" ? t("🧵 thread ✓") : t("#channel ✓")}
          </span>
        )}
        {!team.role_id && !team.channel_id && (
          <span className="text-osrs-gold-bright">{t("synced")}</span>
        )}
      </span>
    );
  }
  return <span className="text-osrs-parchment-dark/40 text-xs">—</span>;
}

export function EventDiscordSettings({
  groupId,
  eventId,
  hasSchedule = false,
  onDirtyChange,
  lockedScope,
  eventKind,
  reveal,
  teamRace = false,
  signups = false,
}: {
  groupId: number | null;
  eventId: number;
  /** The event's reveal fields. While a draft is hidden until its start the
   * backend provisions no team roles or channels, so the panel says so
   * instead of showing a table of blank statuses. */
  reveal?: { hide_until_start?: boolean; status: string; starts_at?: number | null };
  /** The event's format — kind-specific message toggles (Conquest) only show
   * for their own kind. */
  eventKind?: string;
  /** SOTW/BOTW only: squads race each other, so team channels make sense. */
  teamRace?: boolean;
  /** SOTW/BOTW only: players sign up, so the sign-up post is in use. */
  signups?: boolean;
  /** web119a: edit only this clan's own scope (a staff-hosted event's clan
   * panel — the shared config belongs to staff and isn't readable here). */
  lockedScope?: number;
  /** Whether the event runs on a recurring schedule (web82a). Gates the
   * scoring-window ping, which can never fire on a continuous event. */
  hasSchedule?: boolean;
  /** Lets a host that owns its own navigation (the manager's tab bar, the
   * setup wizard's step rail) block a switch away from unsaved edits. Called
   * with `false` on unmount so a stale flag can't outlive this form. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const t = useT();
  const race = isCompetitionKind(eventKind);
  const kindMeta = (kind: EventChannelKind) =>
    (race ? RACE_KIND_META[kind] : undefined) ?? KIND_META[kind];
  const heldUntilStart =
    !!reveal?.hide_until_start &&
    reveal.status === "draft" &&
    (reveal.starts_at == null || reveal.starts_at > Date.now() / 1000);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const [guilds, setGuilds] = useState<EventDiscordGuild[]>([]);
  const [guildsStale, setGuildsStale] = useState(false);
  const [guildId, setGuildId] = useState("");
  const [guildName, setGuildName] = useState<string | null>(null);
  const [channels, setChannels] = useState<Partial<Record<EventChannelKind, string>>>({});
  const [channelList, setChannelList] = useState<DiscordChannel[]>([]);
  const [channelsStale, setChannelsStale] = useState(false);
  // `null` = follow list availability; explicit choice otherwise.
  const [manualGuild, setManualGuild] = useState<boolean | null>(null);
  // Discord scheduled-event mirror state for the SAVED guild (bot-written).
  const [savedGuildId, setSavedGuildId] = useState("");
  const [scheduledEvent, setScheduledEvent] = useState<EventScheduledEventState | null>(null);
  // When the scheduled event goes live + which roles each post mentions.
  const [policy, setPolicy] = useState<EventDiscordPolicy>("on_activate");
  const [lead, setLead] = useState(DEFAULT_DISCORD_LEAD);
  const [pings, setPings] = useState<Partial<Record<EventPingKey, string[]>>>({});
  const [roleList, setRoleList] = useState<DiscordRole[] | null>(null);
  // Message verbosity + live leaderboard (always fully merged with defaults
  // by the backend; null only until the GET lands).
  const [messages, setMessages] = useState<EventMessageConfig | null>(null);
  // The last copy the backend confirmed for the current scope — the baseline
  // the dirty check diffs against, and what "Discard changes" restores.
  const [serverConfig, setServerConfig] = useState<EventChannelConfig | null>(null);

  // ── per-team channels & roles (web53a) ────────────────────────────────
  // `teamDiscord` is the editable draft; `teamDiscordBase` is the last
  // server copy, so the save can diff and only send changed keys (the PUT
  // merges — absent keys leave stored values, incl. captain toggles, alone).
  const [teamDiscord, setTeamDiscord] = useState<EventTeamDiscordConfig | null>(null);
  const [teamDiscordBase, setTeamDiscordBase] = useState<EventTeamDiscordConfig | null>(null);
  const [teamDiscordError, setTeamDiscordError] = useState<string | null>(null);

  // ── per-group scoping (web48a, clan-vs-clan) ──────────────────────────
  // scope null = the shared/host config; a group id = that clan's own
  // channels + verbosity. `meta` comes from the shared-scope GET.
  const [scope, setScope] = useState<number | null>(lockedScope ?? null);
  const [perGroup, setPerGroup] = useState(false);
  const [meta, setMeta] = useState<{
    isHostAdmin: boolean;
    myGroupIds: number[];
    groups: { group_id: number; name?: string | null; configured: boolean }[];
  } | null>(null);

  // ── copy from another event (suggestion #197) ──────────────────────────
  // The group's other events. The copy fills the form as unsaved edits, so
  // the normal save (and its server-side checks) still decides what sticks.
  const [copySources, setCopySources] = useState<
    { id: number; name: string; status: string }[] | null
  >(null);
  const [copyFrom, setCopyFrom] = useState("");
  const [copyNote, setCopyNote] = useState<string | null>(null);

  // Edited message layouts, kept here so the one save button covers them.
  const [layoutEdits, setLayoutEdits] = useState<LayoutEdits>({});
  // Bumped after a save, so the editor reloads what is stored now.
  const [layoutsVersion, setLayoutsVersion] = useState(0);
  const layoutsDirty = Object.keys(layoutEdits).length > 0;

  const loadChannels = useCallback(
    async (gid: string) => {
      if (!gid) {
        setChannelList([]);
        setChannelsStale(false);
        setRoleList([]);
        return;
      }
      try {
        const res = await listEventDiscordChannels(groupId, gid);
        setChannelList(res.channels);
        setChannelsStale(res.stale);
      } catch {
        // A channel-list failure must never block manual-id entry.
        setChannelList([]);
        setChannelsStale(true);
      }
      try {
        const roles = await listEventDiscordRoles(groupId, gid);
        setRoleList(roles.roles);
      } catch {
        setRoleList([]);
      }
    },
    [groupId],
  );

  const applyConfig = useCallback(
    (config: EventChannelConfig) => {
      setServerConfig(config);
      setGuildId(config.guild_id ?? "");
      setGuildName(config.guild_name ?? null);
      setChannels(config.channels ?? {});
      setSavedGuildId(config.guild_id ?? "");
      setScheduledEvent(config.scheduled_event ?? null);
      setPolicy(config.discord_event_policy ?? "on_activate");
      setLead(config.discord_event_lead ?? DEFAULT_DISCORD_LEAD);
      setPings(config.pings ?? {});
      setMessages(config.messages);
      if (config.guild_id) void loadChannels(config.guild_id);
      else {
        setChannelList([]);
        setChannelsStale(false);
        setRoleList([]);
      }
    },
    [loadChannels],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [config, guildList] = await Promise.all([
          getEventDiscord(groupId, eventId, lockedScope ?? null),
          listEventDiscordGuilds(groupId),
        ]);
        if (cancelled) return;
        setGuilds(guildList.guilds);
        setGuildsStale(guildList.stale);
        if (lockedScope != null) {
          setScope(lockedScope);
          applyConfig(config);
          return;
        }
        setPerGroup(config.per_group_discord ?? false);
        const myGroupIds = config.my_group_ids ?? [];
        setMeta(
          config.groups
            ? {
                isHostAdmin: config.is_host_admin ?? false,
                myGroupIds,
                groups: config.groups,
              }
            : null,
        );
        // A participating clan's admin (not host) lands on their OWN scope
        // when per-group mode is on — that's the only config they should
        // be editing day-to-day.
        if (
          config.per_group_discord &&
          config.is_host_admin === false &&
          myGroupIds.length > 0
        ) {
          const own = await getEventDiscord(groupId, eventId, myGroupIds[0]);
          if (cancelled) return;
          setScope(myGroupIds[0]!);
          applyConfig(own);
        } else {
          applyConfig(config);
        }
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, t("Couldn't load the Discord config.")));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId, loadChannels, applyConfig, lockedScope, t]);

  useEffect(() => {
    if (groupId == null || lockedScope != null) return;
    let cancelled = false;
    listDiscordCopySources(groupId, eventId)
      .then((rows) => {
        if (!cancelled) setCopySources(rows);
      })
      .catch(() => {
        // Optional helper: a failed list just hides the picker.
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId, lockedScope]);

  // Team channels & roles load is scope-aware exactly like the main config:
  // keyed on `scope` so switching pills refetches that clan's own copy.
  useEffect(() => {
    let cancelled = false;
    setTeamDiscord(null);
    setTeamDiscordBase(null);
    setTeamDiscordError(null);
    (async () => {
      try {
        const cfg = await getEventTeamDiscord(groupId, eventId, scope);
        if (cancelled) return;
        setTeamDiscord(cfg);
        setTeamDiscordBase(cfg);
      } catch (err) {
        if (!cancelled) {
          setTeamDiscordError(
            getErrorMessage(err, t("Couldn't load the team channels & roles config.")),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId, scope, t]);

  const patchTeamDiscord = (patch: Partial<EventTeamDiscordConfig>) => {
    setSaved(false);
    setTeamDiscord((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const setTeamFlag = (
    teamId: number,
    field: "role_enabled" | "channel_enabled" | "voice_enabled",
    v: boolean,
  ) => {
    setSaved(false);
    setTeamDiscord((prev) =>
      prev
        ? {
            ...prev,
            teams: prev.teams.map((tm) => (tm.team_id === teamId ? { ...tm, [field]: v } : tm)),
          }
        : prev,
    );
  };

  /** Only the keys the admin actually changed vs. the server copy — the PUT
   * merges, so untouched knobs (and captain-owned toggles) stay intact. */
  const teamDiscordDiff = (): EventTeamDiscordInput | null => {
    if (!teamDiscord || !teamDiscordBase) return null;
    const input: EventTeamDiscordInput = {};
    if (teamDiscord.channels_enabled !== teamDiscordBase.channels_enabled)
      input.channels_enabled = teamDiscord.channels_enabled;
    if (teamDiscord.roles_enabled !== teamDiscordBase.roles_enabled)
      input.roles_enabled = teamDiscord.roles_enabled;
    if (teamDiscord.voice_enabled !== teamDiscordBase.voice_enabled)
      input.voice_enabled = teamDiscord.voice_enabled;
    if (teamDiscord.forum_channel_id !== teamDiscordBase.forum_channel_id)
      input.forum_channel_id = teamDiscord.forum_channel_id;
    if (teamDiscord.category_channel_id !== teamDiscordBase.category_channel_id)
      input.category_channel_id = teamDiscord.category_channel_id;
    if (teamDiscord.retention !== teamDiscordBase.retention)
      input.retention = teamDiscord.retention;
    if (teamDiscord.captain_config !== teamDiscordBase.captain_config)
      input.captain_config = teamDiscord.captain_config;
    const baseTeams = new Map(teamDiscordBase.teams.map((tm) => [tm.team_id, tm]));
    const changedTeams: NonNullable<EventTeamDiscordInput["teams"]> = {};
    for (const tm of teamDiscord.teams) {
      const base = baseTeams.get(tm.team_id);
      const entry: { role?: boolean; channel?: boolean; voice?: boolean } = {};
      if (!base || tm.role_enabled !== base.role_enabled) entry.role = tm.role_enabled;
      if (!base || tm.channel_enabled !== base.channel_enabled) entry.channel = tm.channel_enabled;
      if (!base || tm.voice_enabled !== base.voice_enabled) entry.voice = tm.voice_enabled;
      if (Object.keys(entry).length > 0) changedTeams[String(tm.team_id)] = entry;
    }
    if (Object.keys(changedTeams).length > 0) input.teams = changedTeams;
    if (Object.keys(input).length === 0) return null;
    if (scope !== null) input.group_id = scope;
    return input;
  };

  // ── unsaved-changes state ─────────────────────────────────────────────
  // Cheap enough to recompute every render (a handful of short strings), and
  // that keeps it honest: no dependency array to fall out of date as new
  // fields land in this form.
  const changed = dirtySections(
    sectionFingerprints({ guildId, channels, policy, lead, pings, perGroup, messages }, scope),
    serverConfig ? sectionFingerprints(configToDraft(serverConfig), scope) : null,
  );
  const sectionDirty = (section: DirtySection) => changed.includes(section);
  // Team channels & roles already diff themselves for the merge-style PUT.
  const teamDirty = teamDiscordDiff() !== null;
  const dirty = teamDirty || layoutsDirty || changed.length > 0;

  // Warn on page unload / in-app link clicks; hand the flag to the manager
  // and wizard so they can guard their own tab and step switches.
  useUnsavedChanges(dirty, t(LEAVE_MESSAGE));
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  useEffect(() => {
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);
  useEffect(() => () => onDirtyChangeRef.current?.(false), []);

  /** Throw the draft away and go back to the last saved copy. */
  const onDiscard = () => {
    if (!serverConfig) return;
    if (!window.confirm(t("Discard your unsaved changes to this event's Discord settings?"))) return;
    applyConfig(serverConfig);
    setCopyNote(null);
    if (scope === null) setPerGroup(serverConfig.per_group_discord ?? false);
    setTeamDiscord(teamDiscordBase);
    setTeamDiscordError(null);
    setLayoutEdits({});
    setError(null);
    setSaved(false);
  };

  /** Swap the whole form to another scope (shared or one of my clans). */
  const switchScope = (next: number | null) => {
    if (next === scope) return;
    // Switching refetches and overwrites the form — don't silently bin edits.
    if (!confirmDiscard(dirty, t(SCOPE_SWITCH_MESSAGE))) return;
    setError(null);
    setSaved(false);
    startTransition(async () => {
      try {
        const config = await getEventDiscord(groupId, eventId, next);
        setScope(next);
        setLayoutEdits({});
        applyConfig(config);
        if (next === null) setPerGroup(config.per_group_discord ?? false);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't load that clan's Discord config.")));
      }
    });
  };

  /** Load another event's shared Discord settings into the form. Nothing is
   * stored until the admin saves, so they can review or discard the copy. */
  const onCopyFrom = () => {
    const source = copySources?.find((e) => String(e.id) === copyFrom);
    if (!source || groupId == null) return;
    if (!confirmDiscard(dirty, t(COPY_MESSAGE))) return;
    setError(null);
    setSaved(false);
    setCopyNote(null);
    startTransition(async () => {
      try {
        const [config, team] = await Promise.all([
          getEventDiscord(groupId, source.id, null),
          getEventTeamDiscord(groupId, source.id, null).catch(() => null),
        ]);
        const gid = config.guild_id ?? "";
        setGuildId(gid);
        setGuildName(config.guild_name ?? null);
        setChannels(config.channels ?? {});
        setPolicy(config.discord_event_policy ?? "on_activate");
      setLead(config.discord_event_lead ?? DEFAULT_DISCORD_LEAD);
        setPings(config.pings ?? {});
        setMessages(config.messages);
        void loadChannels(gid);
        // Event-wide team channel & role settings. Per-team switches stay as
        // they are: the teams differ from event to event.
        if (team) {
          setTeamDiscord((prev) =>
            prev
              ? {
                  ...prev,
                  channels_enabled: team.channels_enabled,
                  roles_enabled: team.roles_enabled,
                  voice_enabled: team.voice_enabled,
                  forum_channel_id: team.forum_channel_id,
                  category_channel_id: team.category_channel_id,
                  retention: team.retention,
                  captain_config: team.captain_config,
                }
              : prev,
          );
        }
        setCopyNote(
          t("Copied the settings from \"{name}\". Check them below, then save.", { name: source.name }),
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't load that event's Discord settings.")));
      }
    });
  };

  const onPickGuild = (gid: string) => {
    setGuildId(gid);
    setGuildName(guilds.find((g) => g.id === gid)?.name ?? null);
    setChannels({}); // channels belong to the previous guild
    setPings({}); // so do the ping roles
    setSaved(false);
    void loadChannels(gid);
  };

  const togglePingRole = (key: EventPingKey, roleId: string) => {
    setSaved(false);
    setPings((prev) => {
      const current = prev[key] ?? [];
      const next = current.includes(roleId)
        ? current.filter((r) => r !== roleId)
        : [...current, roleId];
      return { ...prev, [key]: next };
    });
  };

  const setKind = (kind: EventChannelKind, value: string) => {
    setSaved(false);
    setChannels((prev) => {
      const next = { ...prev };
      if (value.trim()) next[kind] = value.trim();
      else delete next[kind];
      return next;
    });
  };

  const setToggle = (key: EventMessageToggleKey, value: boolean) => {
    setSaved(false);
    setMessages((prev) =>
      prev ? { ...prev, toggles: { ...prev.toggles, [key]: value } } : prev,
    );
  };

  // The board-game keys are in EVENT_MESSAGE_TOGGLE_KEYS but not (yet) in
  // EventMessageConfigSchema's closed toggles object, so they're absent from
  // the inferred type — read them defensively with their documented defaults
  // (turn posts on, roll prompts OFF for main channels).
  const boardToggle = (
    key:
      | "event_board_turn"
      | "event_board_roll_prompt"
      | "event_board_action"
      | "event_conquest_capture"
      | "event_conquest_battle"
      | "event_conquest_region"
      | "event_conquest_summary"
      | "event_conquest_alert"
      | "event_conquest_news"
      | "event_lightning"
      | "event_starting_soon"
      | "event_ending_soon",
    fallback: boolean,
  ) =>
    (messages?.toggles as Partial<Record<EventMessageToggleKey, boolean>> | undefined)?.[key] ??
    fallback;

  const setTaskProgress = (mode: EventTaskProgressMode) => {
    setSaved(false);
    setMessages((prev) => (prev ? { ...prev, task_progress: mode } : prev));
  };

  const setItemDetails = (value: boolean) => {
    setSaved(false);
    setMessages((prev) => (prev ? { ...prev, item_details: value } : prev));
  };

  const patchLeaderboard = (patch: Partial<EventMessageConfig["leaderboard"]>) => {
    setSaved(false);
    setMessages((prev) =>
      prev ? { ...prev, leaderboard: { ...prev.leaderboard, ...patch } } : prev,
    );
  };

  const onSave = () => {
    setError(null);
    setSaved(false);
    setCopyNote(null);
    startTransition(async () => {
      try {
        const cleaned = Object.fromEntries(
          Object.entries(channels).filter(([, v]) => v && /^\d+$/.test(v)),
        );
        const cleanedPings = Object.fromEntries(
          Object.entries(pings)
            .map(([k, ids]) => [k, (ids ?? []).filter((id) => /^\d+$/.test(id))])
            .filter(([, ids]) => (ids as string[]).length > 0),
        );
        const res = await saveEventDiscord(groupId, eventId, {
          guild_id: guildId.trim() || null,
          channels: guildId.trim() ? cleaned : {},
          // Event-level knobs only exist in the shared scope; a per-group
          // save carries the clan's own channels + verbosity.
          ...(scope === null
            ? {
                discord_event_policy: policy,
                discord_event_lead: lead,
                pings: guildId.trim() ? cleanedPings : {},
                ...(meta?.isHostAdmin ? { per_group_discord: perGroup } : {}),
              }
            : { group_id: scope }),
          // Absent key = leave unchanged, so a failed initial GET can't
          // clobber the stored verbosity config with nothing.
          messages: messages ?? undefined,
        });
        const result = unwrapActionResult(res).config;
        applyConfig(result);
        if (scope === null) setPerGroup(result.per_group_discord ?? false);
        if (scope !== null && meta) {
          // Reflect "configured" on the scope pill without a refetch.
          setMeta({
            ...meta,
            groups: meta.groups.map((g) =>
              g.group_id === scope
                ? { ...g, configured: Object.keys(result.channels ?? {}).length > 0 }
                : g,
            ),
          });
        }
        // Team channels & roles ride the same save button — only PUT when
        // the section's draft actually changed (the endpoint merges).
        const teamInput = teamDiscordDiff();
        if (teamInput) {
          try {
            const teamResult = await saveEventTeamDiscord(groupId, eventId, teamInput);
            setTeamDiscord(teamResult);
            setTeamDiscordBase(teamResult);
            setTeamDiscordError(null);
          } catch (err) {
            // Typically the backend's 422: enabling roles/channels for a
            // scope with no guild configured. The main config DID save.
            setTeamDiscordError(
              getErrorMessage(
                err,
                t("Couldn't save the team channels & roles settings. Please try again."),
              ),
            );
            setError(
              t("The channel config saved, but the team channels & roles section didn't — see the note there."),
            );
            return;
          }
        }
        if (layoutsDirty) {
          const { failed, error: layoutError } = await saveLayoutEdits(
            groupId,
            eventId,
            layoutEdits,
          );
          setLayoutEdits(failed);
          setLayoutsVersion((v) => v + 1);
          if (layoutError) {
            setError(
              t("The settings saved, but a message layout didn't: {message}", {
                message: layoutError,
              }),
            );
            return;
          }
        }
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the Discord config. Please try again.")));
      }
    });
  };

  const guildIdValid = !guildId.trim() || /^\d+$/.test(guildId.trim());
  const useManualGuild = manualGuild ?? (guildsStale || guilds.length === 0);
  const hasGuild = Boolean(guildId.trim());

  if (loading) {
    return <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading Discord config…")}</p>;
  }

  const scopePills =
    meta && perGroup
      ? [
          { id: null as number | null, label: t("Shared (host)"), configured: true },
          ...meta.groups
            .filter((g) => meta.myGroupIds.includes(g.group_id))
            .map((g) => ({
              id: g.group_id as number | null,
              label: g.name ?? t("Clan {id}", { id: g.group_id }),
              configured: g.configured,
            })),
        ]
      : null;

  return (
    <div className="space-y-6">
      {/* Per-group clan-vs-clan mode (web48a): the host decides whether each
          clan runs its own channels; admins then pick which scope to edit. */}
      {meta && (meta.isHostAdmin || perGroup) && (
        <div className="border-osrs-bronze/20 space-y-3 rounded border p-3">
          {meta.isHostAdmin && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={perGroup}
                disabled={scope !== null}
                onChange={(e) => {
                  setPerGroup(e.target.checked);
                  setSaved(false);
                }}
                className="mt-0.5 size-4"
              />
              <span>
                {t("Each clan configures its own Discord")}{" "}
                {sectionDirty("scoping") && <UnsavedBadge />}
                <span className="text-osrs-parchment-dark/60 block text-xs">
                  {t("Every participating clan's admins get their own server, channels and message-verbosity settings for this event — notifications post to every configured clan. Clans without their own config fall back to the shared channels below. Saves with the button at the bottom.")}
                </span>
              </span>
            </label>
          )}
          {scopePills && (
            <div className="flex flex-wrap items-center gap-1" role="tablist">
              <span className="text-osrs-parchment-dark/60 mr-1 text-xs">{t("Configuring:")}</span>
              {scopePills.map((pill) => (
                <button
                  key={pill.id ?? "shared"}
                  type="button"
                  role="tab"
                  aria-selected={scope === pill.id}
                  onClick={() => switchScope(pill.id)}
                  disabled={pending}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    scope === pill.id
                      ? "bg-osrs-gold text-osrs-brown-dark"
                      : "text-osrs-parchment-dark/70 hover:text-osrs-gold-bright border-osrs-bronze/30 border"
                  }`}
                >
                  {pill.label}
                  {pill.id !== null && !pill.configured && (
                    <span
                      className="ml-1 opacity-70"
                      title={t("No channels configured yet — falls back to the shared config")}
                    >
                      ○
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {scope !== null && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("You're editing this clan's own destinations and verbosity. Scheduled-event and ping settings stay on the shared (host) scope.")}
            </p>
          )}
        </div>
      )}

      {scope === null && copySources && copySources.length > 0 && (
        <div className="border-osrs-bronze/20 space-y-2 rounded border p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label data-setting="discord-copy" className="block min-w-0 flex-1 text-sm sm:max-w-md">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Copy from another event")}
              </span>
              <select
                value={copyFrom}
                onChange={(e) => setCopyFrom(e.target.value)}
                className={`${field} w-full`}
              >
                <option value="">{t("Pick an event")}</option>
                {copySources.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name} ({e.status})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={onCopyFrom}
              disabled={!copyFrom || pending}
              className="border-osrs-bronze/40 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-2 text-sm disabled:opacity-50"
            >
              {t("Copy settings")}
            </button>
          </div>
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("Fills in the server, channels, pings, message settings and team channel settings from that event. Nothing changes until you save.")}
          </p>
          {copyNote && <p className="text-osrs-gold text-xs">{copyNote}</p>}
        </div>
      )}

      <CollapsibleSection
        revealKey="discord-channels"
        title={t("Server & channels")}
        hint={
          race
            ? t("Where this event posts. With no channel set, nothing is posted.")
            : t("Post this event's happenings to a Discord server you manage — including a dedicated event server you've added the bot to. Kinds without a channel fall back to Announcements; with nothing set, nothing is posted.")
        }
        defaultOpen
        badge={sectionDirty("channels") ? <UnsavedBadge /> : undefined}
      >
        <div className="space-y-4">
          <label data-setting="discord-server" className="block text-sm sm:max-w-md">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Server")}</span>
            {useManualGuild ? (
              <div className="space-y-1">
                <input
                  value={guildId}
                  onChange={(e) => {
                    setGuildId(e.target.value);
                    setSaved(false);
                  }}
                  onBlur={() => guildIdValid && guildId.trim() && void loadChannels(guildId.trim())}
                  placeholder={t("Discord server (guild) id")}
                  className={`${field} w-full`}
                />
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {guildsStale
                    ? t("The bot's server list isn't cached yet — enter the server id manually or try again in a minute.")
                    : t("Enter a server id you manage (owner / Manage Server). You must have added the bot to it.")}{" "}
                  {t("Recently added the bot to a new server? Sign out and back in to refresh your list.")}
                </p>
                {guilds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualGuild(false)}
                    className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs"
                  >
                    {t("Choose from server list instead")}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <select
                  value={guilds.some((g) => g.id === guildId) ? guildId : ""}
                  onChange={(e) => onPickGuild(e.target.value)}
                  className={`${field} w-full`}
                >
                  <option value="">{t("— no Discord posting —")}</option>
                  {guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                {guildId && !guilds.some((g) => g.id === guildId) && (
                  <p className="text-osrs-parchment-dark/50 text-xs">
                    {t("Currently set to {server} (not in the cached list).", {
                      server: guildName ?? t("server {id}", { id: guildId }),
                    })}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setManualGuild(true)}
                  className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs"
                >
                  {t("Enter a server ID manually instead")}
                </button>
              </div>
            )}
          </label>

          {hasGuild && (
            <div data-setting="discord-channel-kinds" className="grid gap-3 sm:grid-cols-2">
              {EVENT_CHANNEL_KINDS.filter(
                (kind) =>
                  !race ||
                  kind !== "completions" ||
                  messages?.toggles.event_competition_bonus === true,
              ).map((kind) => (
                <label key={kind} className="block text-sm">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t(kindMeta(kind).label)}
                  </span>
                  <DiscordChannelPicker
                    channels={channelList}
                    value={channels[kind] ?? ""}
                    onChange={(v) => setKind(kind, v)}
                    placeholder={t("{kind} channel id", { kind: t(kindMeta(kind).label) })}
                  />
                  <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                    {t(kindMeta(kind).hint)}
                  </span>
                </label>
              ))}
              {channelsStale && (
                <p className="text-osrs-parchment-dark/50 text-xs sm:col-span-2">
                  {t("This server's channel list isn't cached yet (the bot is fetching it) — paste channel ids manually or re-open this page shortly.")}
                </p>
              )}
              <ChannelListDelayHint className="sm:col-span-2" />
            </div>
          )}
        </div>
      </CollapsibleSection>

      {(!race || teamRace) && (
      <CollapsibleSection
        revealKey="discord-team-channels"
        title={t("Team channels & roles")}
        hint={t("Auto-provision a private channel and a mentionable role for every team on this event's server. The bot creates them, keeps them in sync with rosters, and can clean them up after the event. Saves with the button at the bottom.")}
        badge={teamDirty ? <UnsavedBadge /> : undefined}
      >
        {teamDiscord ? (
          <div className="space-y-4 sm:max-w-xl">
            {teamDiscordError && <Alert variant="error">{teamDiscordError}</Alert>}
            {!hasGuild && (
              <p className="text-osrs-gold-bright/80 text-xs">
                {t("Pick a server under “Server & channels” first — team roles and channels are created there.")}
              </p>
            )}
            <ToggleRow
              setting="discord-team-roles"
              label={t("Create team roles")}
              hint={t("Auto-creates one mentionable role per team (team name + color); the bot keeps membership in sync with rosters.")}
              checked={teamDiscord.roles_enabled}
              onChange={(v) => patchTeamDiscord({ roles_enabled: v })}
              disabled={!hasGuild && !teamDiscord.roles_enabled}
            />
            <ToggleRow
              setting="discord-team-text"
              label={t("Create team channels")}
              hint={t("A private text channel per team (visible to the team role) — optionally grouped under a category — or non-private threads inside a forum channel.")}
              checked={teamDiscord.channels_enabled}
              onChange={(v) => patchTeamDiscord({ channels_enabled: v })}
              disabled={!hasGuild && !teamDiscord.channels_enabled}
            />
            <ToggleRow
              setting="discord-team-voice"
              label={t("Create team voice channels")}
              hint={t("A temporary voice channel per team, restricted to the team role (with roles on) and grouped under the same category as the text channels. Cleaned up under the same after-event rules.")}
              checked={teamDiscord.voice_enabled}
              onChange={(v) => patchTeamDiscord({ voice_enabled: v })}
              disabled={!hasGuild && !teamDiscord.voice_enabled}
            />

            {teamDiscord.channels_enabled && (
              <div className="grid gap-4 pl-4 text-sm sm:max-w-md">
                {/* Category → private, role-restricted channel per team. */}
                <div className="block">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t("Channel category (recommended — private per team)")}
                  </span>
                  <DiscordChannelPicker
                    channels={channelList}
                    mode="category"
                    value={teamDiscord.category_channel_id ?? ""}
                    onChange={(v) => patchTeamDiscord({ category_channel_id: v.trim() || null })}
                    placeholder={t("Category id")}
                  />
                  <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                    {t("Each team gets its own text channel inside this category, restricted to that team's role — teams can't see each other's channels. Needs “Create team roles” on for the per-team restriction to apply.")}
                  </span>
                  {teamDiscord.category_channel_id && (
                    <button
                      type="button"
                      onClick={() => patchTeamDiscord({ category_channel_id: null })}
                      className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright mt-1 text-xs"
                    >
                      {t("Clear")}
                    </button>
                  )}
                </div>

                {/* Forum → threads. No per-thread permissions: warn loudly. */}
                <div className="block">
                  <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                    {t("Forum channel (threads — not private)")}
                  </span>
                  <DiscordChannelPicker
                    channels={channelList}
                    mode="forum"
                    value={teamDiscord.forum_channel_id ?? ""}
                    onChange={(v) => patchTeamDiscord({ forum_channel_id: v.trim() || null })}
                    placeholder={t("Forum channel id")}
                  />
                  <span className="mt-1 block rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-300/90">
                    {t("⚠️ Discord threads have no per-thread permissions — every participant can read every team's thread. For private team channels, use a category above instead. When both are set, the forum wins.")}
                  </span>
                  {teamDiscord.forum_channel_id && (
                    <button
                      type="button"
                      onClick={() => patchTeamDiscord({ forum_channel_id: null })}
                      className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright mt-1 text-xs"
                    >
                      {t("Clear")}
                    </button>
                  )}
                </div>

                {!teamDiscord.category_channel_id && !teamDiscord.forum_channel_id && (
                  <p className="text-osrs-parchment-dark/50 text-xs">
                    {t("Neither set — the bot creates a private text channel per team at the server root (still restricted to the team role). Pick a category to keep them tidy.")}
                  </p>
                )}
              </div>
            )}

            <label data-setting="discord-team-cleanup" className="block text-sm sm:max-w-md">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("After the event ends")}
              </span>
              <select
                value={teamDiscord.retention}
                onChange={(e) =>
                  patchTeamDiscord({ retention: e.target.value as EventTeamDiscordRetention })
                }
                className={`${field} w-full`}
              >
                <option value="delete_48h">{t("Delete after 48 hours (default)")}</option>
                <option value="keep">{t("Keep roles & channels")}</option>
              </select>
              <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                {t("With the default, pings stay usable for wrap-up for two days, then the bot cleans everything up.")}
              </span>
            </label>

            <ToggleRow
              setting="discord-captain-notifications"
              label={t("Team captains can configure notifications")}
              hint={t("Leaders and co-leaders can tune which notifications their team's channel receives, from their team page. Only meaningful when the leadership feature is enabled for this event.")}
              checked={teamDiscord.captain_config}
              onChange={(v) => patchTeamDiscord({ captain_config: v })}
            />

            {heldUntilStart &&
              (teamDiscord.roles_enabled ||
                teamDiscord.channels_enabled ||
                teamDiscord.voice_enabled) && (
                <p
                  role="status"
                  className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300/90"
                >
                  {t("This event is hidden until it starts, so the team roles and channels are created when it starts, not now. To create them sooner, turn off \"Hide event until it starts\" in the event settings.")}
                </p>
              )}

            {teamDiscord.teams.length > 0 && (
              <div className="border-osrs-bronze/20 overflow-hidden rounded border">
                <div className="text-osrs-parchment-dark/50 border-osrs-bronze/20 grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(5rem,auto)] items-center gap-x-4 border-b px-3 py-1.5 text-[10px] font-medium tracking-wide uppercase">
                  <span>{t("Team")}</span>
                  <span>{t("Role")}</span>
                  <span>{t("Channel")}</span>
                  <span>{t("Voice")}</span>
                  <span>{t("Status")}</span>
                </div>
                <ul className="divide-osrs-bronze/15 divide-y">
                  {teamDiscord.teams.map((tm) => (
                    <li
                      key={tm.team_id}
                      className="grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(5rem,auto)] items-center gap-x-4 px-3 py-2 text-sm"
                    >
                      <span className="truncate">{tm.name}</span>
                      <input
                        type="checkbox"
                        aria-label={t("Role for {team}", { team: tm.name })}
                        checked={tm.role_enabled}
                        onChange={(e) => setTeamFlag(tm.team_id, "role_enabled", e.target.checked)}
                        className="size-4 justify-self-center"
                      />
                      <input
                        type="checkbox"
                        aria-label={t("Channel for {team}", { team: tm.name })}
                        checked={tm.channel_enabled}
                        onChange={(e) =>
                          setTeamFlag(tm.team_id, "channel_enabled", e.target.checked)
                        }
                        className="size-4 justify-self-center"
                      />
                      <input
                        type="checkbox"
                        aria-label={t("Voice channel for {team}", { team: tm.name })}
                        checked={tm.voice_enabled}
                        onChange={(e) => setTeamFlag(tm.team_id, "voice_enabled", e.target.checked)}
                        className="size-4 justify-self-center"
                      />
                      <TeamSyncStatus team={tm} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {teamDiscord.teams.length === 0 && (
              <p className="text-osrs-parchment-dark/50 text-xs">
                {t("No teams yet — per-team switches appear here once the event has teams.")}
              </p>
            )}
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("The bot provisions roles and channels within ~30 seconds of saving — reload this page to see linked roles/channels and statuses update.")}
            </p>
          </div>
        ) : teamDiscordError ? (
          <Alert variant="error">{teamDiscordError}</Alert>
        ) : (
          <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading team channel config…")}</p>
        )}
      </CollapsibleSection>
      )}

      {hasGuild && scope === null && (
        <CollapsibleSection
          revealKey="discord-scheduled"
          title={t("Discord event")}
          hint={
            policy === "none"
              ? t("Off. The bot doesn't add this event to your server's event list.")
              : policy === "immediate"
                ? t("The bot adds this event to your server's event list right away. You can turn this off here.")
                : t("The bot adds this event to your server's event list shortly before it starts. You can turn this off here.")
          }
          badge={sectionDirty("scheduled") ? <UnsavedBadge /> : undefined}
        >
          <div className="space-y-4">
            <fieldset
              data-setting="discord-scheduled"
              className="border-osrs-bronze/20 space-y-2 rounded border p-3 sm:max-w-md"
            >
              <legend className="text-osrs-parchment-dark/70 px-1 text-xs">
                {t("Discord scheduled event")}
              </legend>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="event-discord-policy"
                  checked={policy === "on_activate"}
                  onChange={() => {
                    setPolicy("on_activate");
                    setSaved(false);
                  }}
                  className="mt-0.5"
                />
                <span>
                  {t("Shortly before it starts")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {heldUntilStart
                      ? t("This event is hidden until it starts, so this waits for the start too.")
                      : t("Shows the real start time. Without a start date, it appears when you launch the event.")}
                  </span>
                </span>
              </label>
              {policy === "on_activate" && !heldUntilStart && (
                <DiscordEventLead
                  minutes={lead}
                  onChange={(n) => {
                    setLead(n);
                    setSaved(false);
                  }}
                />
              )}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="event-discord-policy"
                  checked={policy === "immediate"}
                  onChange={() => {
                    setPolicy("immediate");
                    setSaved(false);
                  }}
                  className="mt-0.5"
                />
                <span>
                  {t("Create right away")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {heldUntilStart
                      ? t("This event is hidden until it starts, so this waits for the start too.")
                      : t("The scheduled event appears as soon as this is saved, even for a draft.")}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="radio"
                  name="event-discord-policy"
                  checked={policy === "none"}
                  onChange={() => {
                    setPolicy("none");
                    setSaved(false);
                  }}
                  className="mt-0.5"
                />
                <span>
                  {t("Don't create a Discord event")}
                  <span className="text-osrs-parchment-dark/50 block text-xs">
                    {t("The start, standings and results still post to your channels. If one exists already, it is removed.")}
                  </span>
                </span>
              </label>
            </fieldset>

            {scheduledEvent && guildId.trim() === savedGuildId && savedGuildId && (
              <>
                {scheduledEvent.status === "failed" ? (
                  <Alert variant="error">
                    {rich(
                      t,
                      "The Discord scheduled event couldn't be created or updated in {server} — make sure the bot has the <b>Manage Events</b> permission there, then save again.",
                      { b: (c) => <strong>{c}</strong> },
                      { server: guildName ?? t("this server") },
                    )}
                    {scheduledEvent.last_error && (
                      <span className="mt-1 block text-xs opacity-70">
                        {t("Last error: {error}", { error: scheduledEvent.last_error })}
                      </span>
                    )}
                  </Alert>
                ) : (
                  <p className="text-osrs-parchment-dark/50 text-xs">
                    {scheduledEvent.status === "synced"
                      ? t("A Discord scheduled event for this event is live on the server — it tracks name, description and time edits automatically.")
                      : scheduledEvent.status === "pending"
                        ? t("The bot will create (or update) this server's Discord scheduled event within a minute — once the event has a start time in the future.")
                        : t("This server's Discord scheduled event is being removed.")}
                  </p>
                )}
              </>
            )}

            {policy !== "none" && (
            <div>
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t(PING_META.event_created.label)}
                <span className="text-osrs-parchment-dark/40 ml-2">
                  {t(PING_META.event_created.hint)}
                </span>
              </span>
              <DiscordRolePicker
                roles={roleList}
                selected={pings.event_created ?? []}
                onToggle={(id) => togglePingRole("event_created", id)}
              />
            </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {hasGuild && scope === null && (
        <CollapsibleSection
          revealKey="discord-pings"
          title={t("Announcements & pings")}
          hint={t("Roles mentioned as real pings on the start and final-standings announcements (posted to the Announcements channel).")}
          badge={sectionDirty("pings") ? <UnsavedBadge /> : undefined}
        >
          <fieldset data-setting="discord-pings" className="border-osrs-bronze/20 space-y-3 rounded border p-3">
            <legend className="text-osrs-parchment-dark/70 px-1 text-xs">{t("Role pings")}</legend>
            {/* The scoring-window ping only exists for scheduled events
                (web82a) — offering it on a continuous one would advertise a
                notification that can never fire. */}
            {(hasSchedule
              ? (["event_started", "event_ended", "event_window_opened"] as const)
              : (["event_started", "event_ended"] as const)
            ).map((key) => (
              <div key={key}>
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                  {t(PING_META[key].label)}
                  <span className="text-osrs-parchment-dark/40 ml-2">{t(PING_META[key].hint)}</span>
                </span>
                <DiscordRolePicker
                  roles={roleList}
                  selected={pings[key] ?? []}
                  onToggle={(id) => togglePingRole(key, id)}
                />
              </div>
            ))}
          </fieldset>
        </CollapsibleSection>
      )}

      {messages && race && (
        <CollapsibleSection
          revealKey="discord-verbosity"
          title={t("Messages")}
          defaultOpen
          badge={
            sectionDirty("verbosity") || sectionDirty("leaderboard") ? <UnsavedBadge /> : undefined
          }
        >
          <RaceMessages
            groupId={groupId}
            eventId={eventId}
            messages={messages}
            channels={channels}
            teamRace={teamRace}
            onToggle={setToggle}
            onLeaderboard={patchLeaderboard}
          />
        </CollapsibleSection>
      )}

      {messages && !race && (
        <CollapsibleSection
          revealKey="discord-verbosity"
          title={t("Message verbosity")}
          hint={t("Choose which notifications this event posts. Applies to this event. Messages post to the channels configured above.")}
          badge={sectionDirty("verbosity") ? <UnsavedBadge /> : undefined}
        >
          <div className="space-y-4 sm:max-w-xl">
            <div className="space-y-2">
              <ToggleGroupLabel>{t("Lifecycle")}</ToggleGroupLabel>
              <ToggleRow
                setting="msg-started"
                label={t("Event started announcement")}
                checked={messages.toggles.event_started}
                onChange={(v) => setToggle("event_started", v)}
              />
              <ToggleRow
                setting="msg-ended"
                label={t("Event ended + final standings")}
                checked={messages.toggles.event_ended}
                onChange={(v) => setToggle("event_ended", v)}
              />
              <ToggleRow
                setting="msg-starting-soon"
                label={t("Starting soon reminder")}
                hint={t("A heads-up shortly before the event starts.")}
                checked={boardToggle("event_starting_soon", true)}
                onChange={(v) => setToggle("event_starting_soon", v)}
              />
              <ToggleRow
                setting="msg-ending-soon"
                label={t("Ending soon reminder")}
                hint={t("A heads-up shortly before the event ends, with the top 3 so far.")}
                checked={boardToggle("event_ending_soon", true)}
                onChange={(v) => setToggle("event_ending_soon", v)}
              />
              <ToggleRow
                setting="msg-lightning"
                label={t("Lightning rounds")}
                hint={t("A lightning round starts, or someone claims its first-team bonus. Off means players only hear about it in game.")}
                checked={boardToggle("event_lightning", true)}
                onChange={(v) => setToggle("event_lightning", v)}
              />
            </div>

            <div className="space-y-2">
              <ToggleGroupLabel>{t("Progress")}</ToggleGroupLabel>
              <ToggleRow
                setting="msg-completions"
                label={t("Task completions")}
                hint={t("One post per completed task, including which bingo tile it marked (Completions channel).")}
                checked={messages.toggles.event_completion}
                onChange={(v) => setToggle("event_completion", v)}
              />
              <ToggleRow
                setting="msg-item-details"
                label={t("Item & contribution details")}
                hint={t("On completion posts, name the item that finished the task and how much of the requirement it filled. Contributors are always listed.")}
                checked={messages.item_details}
                onChange={setItemDetails}
                disabled={!messages.toggles.event_completion}
              />
              <ToggleRow
                setting="msg-progress"
                label={t("Task progress updates")}
                hint={t("Posts while a task is still in progress — pick how often below.")}
                checked={messages.toggles.event_task_progress}
                onChange={(v) => setToggle("event_task_progress", v)}
              />
              <label className="block pl-4 text-sm sm:max-w-xs">
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                  {t("Progress update frequency")}
                </span>
                <select
                  value={messages.task_progress}
                  onChange={(e) => setTaskProgress(e.target.value as EventTaskProgressMode)}
                  disabled={!messages.toggles.event_task_progress}
                  className={`${field} w-full disabled:opacity-50`}
                >
                  <option value="off">{t("Off")}</option>
                  <option value="milestones">{t("Milestones (25/50/75%)")}</option>
                  <option value="all">{t("Every update")}</option>
                </select>
              </label>
            </div>

            <div className="space-y-2">
              <ToggleGroupLabel>{t("Bingo & board")}</ToggleGroupLabel>
              <ToggleRow
                setting="msg-lines"
                label={t("Line bonuses")}
                checked={messages.toggles.event_line}
                onChange={(v) => setToggle("event_line", v)}
              />
              <ToggleRow
                setting="msg-blackout"
                label={t("Blackout")}
                checked={messages.toggles.event_blackout}
                onChange={(v) => setToggle("event_blackout", v)}
              />
              <ToggleRow
                setting="msg-board"
                label={t("Board: dice rolls")}
                hint={t("Board-game events: a post whenever a team rolls and moves.")}
                checked={boardToggle("event_board_turn", true)}
                onChange={(v) => setToggle("event_board_turn", v)}
              />
              <ToggleRow
                label={t("Board: roll prompts")}
                hint={t("Nudge when a team finishes its task and can roll — off by default here; team channels carry it by default.")}
                checked={boardToggle("event_board_roll_prompt", false)}
                onChange={(v) => setToggle("event_board_roll_prompt", v)}
              />
              <ToggleRow
                label={t("Board: items & attacks")}
                hint={t("Board-game events: a post whenever a team uses an item, picks a task, or runs out of time on one, naming any new task.")}
                checked={boardToggle("event_board_action", true)}
                onChange={(v) => setToggle("event_board_action", v)}
              />
            </div>

            {eventKind === "conquest" && (
              <div className="space-y-2">
                <ToggleGroupLabel>{t("Conquest")}</ToggleGroupLabel>
                <ToggleRow
                  setting="msg-conquest"
                  label={t("Tiles taken")}
                  hint={t("A team claimed an empty tile or captured a rival's.")}
                  checked={boardToggle("event_conquest_capture", true)}
                  onChange={(v) => setToggle("event_conquest_capture", v)}
                />
                <ToggleRow
                  label={t("Region control")}
                  hint={t("A team took (or lost) a whole region.")}
                  checked={boardToggle("event_conquest_region", true)}
                  onChange={(v) => setToggle("event_conquest_region", v)}
                />
                <ToggleRow
                  label={t("Dice battles")}
                  hint={t("Every attack on a defended tile, with the dice. Off by default: busy events roll a lot.")}
                  checked={boardToggle("event_conquest_battle", false)}
                  onChange={(v) => setToggle("event_conquest_battle", v)}
                />
                <ToggleRow
                  label={t("Map updates")}
                  hint={t("The standings post, posted to the Leaderboard channel on the cadence set in the map's rules.")}
                  checked={boardToggle("event_conquest_summary", true)}
                  onChange={(v) => setToggle("event_conquest_summary", v)}
                />
                <ToggleRow
                  label={t("News")}
                  hint={t("A new phase begins, or a region becomes a hot zone.")}
                  checked={boardToggle("event_conquest_news", true)}
                  onChange={(v) => setToggle("event_conquest_news", v)}
                />
                <ToggleRow
                  label={t("Attack alerts here too")}
                  hint={t("Alerts always go to the defending team's own channel. Turn this on to post them in this channel as well.")}
                  checked={boardToggle("event_conquest_alert", false)}
                  onChange={(v) => setToggle("event_conquest_alert", v)}
                />
              </div>
            )}

            <div className="space-y-2">
              <ToggleGroupLabel>{t("Leaderboard")}</ToggleGroupLabel>
              <ToggleRow
                setting="msg-lead-change"
                label={t("Lead changes")}
                hint={t("Posted to the Leaderboard channel when a new team takes first place.")}
                checked={messages.toggles.event_lead_change}
                onChange={(v) => setToggle("event_lead_change", v)}
              />
            </div>

            <div className="space-y-2">
              <ToggleGroupLabel>{t("Admin")}</ToggleGroupLabel>
              <ToggleRow
                setting="msg-pending"
                label={t("Pending review alerts")}
                hint={t("Completions awaiting review, posted to the Admin channel.")}
                checked={messages.toggles.event_pending}
                onChange={(v) => setToggle("event_pending", v)}
              />
              <ToggleRow
                setting="msg-activation-failed"
                label={t("Activation failure alerts")}
                checked={messages.toggles.event_activation_failed}
                onChange={(v) => setToggle("event_activation_failed", v)}
              />
            </div>
          </div>
        </CollapsibleSection>
      )}

      {messages && !race && (
        <CollapsibleSection
          revealKey="discord-live"
          title={t("Live leaderboard")}
          hint={t("A standings board posted to the Leaderboard channel when the event starts and edited in place as scores change.")}
          badge={sectionDirty("leaderboard") ? <UnsavedBadge /> : undefined}
        >
          <div className="space-y-3 sm:max-w-xl">
            <ToggleRow
              setting="discord-live-board"
              label={t("Post a live standings board")}
              hint={t("Requires a Leaderboard channel above (falls back to Announcements).")}
              checked={messages.leaderboard.live}
              onChange={(v) => patchLeaderboard({ live: v })}
            />
            {messages.leaderboard.live && !channels.leaderboard && (
              <p className="text-osrs-gold-bright/80 text-xs">
                {channels.announcements
                  ? t("No Leaderboard channel is set — the live board will post to Announcements instead.")
                  : t("No Leaderboard (or Announcements) channel is set — the live board has nowhere to post.")}
              </p>
            )}
            <label className="block text-sm sm:max-w-xs">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Teams shown")}</span>
              <select
                value={messages.leaderboard.top_n}
                onChange={(e) => patchLeaderboard({ top_n: Number(e.target.value) })}
                className={`${field} w-full`}
              >
                {Array.from({ length: 23 }, (_, i) => i + 3).map((n) => (
                  <option key={n} value={n}>
                    {t("Top {n}", { n })}
                  </option>
                ))}
              </select>
              <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                {t("How many teams the board lists (default 10).")}
              </span>
            </label>
            <ToggleRow
              label={t("Include task/bingo progress summary")}
              checked={messages.leaderboard.show_tasks}
              onChange={(v) => patchLeaderboard({ show_tasks: v })}
            />
            <ToggleRow
              label={t("Post the event lootboard")}
              hint={t("An image under the board with every player's loot, KC and EHE for the event. Redrawn about once an hour.")}
              checked={messages.leaderboard.lootboard}
              onChange={(v) => patchLeaderboard({ lootboard: v })}
            />
            <ToggleRow
              label={t("Attach the board picture")}
              hint={t("The bingo grid, game board or race standings image shown on the live board and the start and end posts. Off posts the text standings only.")}
              checked={messages.leaderboard.board_image}
              onChange={(v) => patchLeaderboard({ board_image: v })}
            />
          </div>
        </CollapsibleSection>
      )}

      {scope === null && (
        <CollapsibleSection
          revealKey="discord-layouts"
          title={t("Message layouts")}
          hint={t("Change how this event's messages look. Only this event is affected, and changes save with the button at the bottom.")}
          badge={layoutsDirty ? <UnsavedBadge /> : undefined}
        >
          <EventLayoutOverrides
            key={layoutsVersion}
            groupId={groupId}
            eventId={eventId}
            types={race && messages ? raceLayoutTypes(messages, signups) : undefined}
            edits={layoutEdits}
            onEditsChange={(next) => {
              setSaved(false);
              setLayoutEdits(next);
            }}
          />
        </CollapsibleSection>
      )}

      {/* Pinned save bar — follows the group-config editor's pattern, and
          carries the save error so a failure lands next to the button that
          caused it rather than off-screen at the top of a long form.
          Stays enabled when clean on purpose: a failed scheduled event or
          team provisioning is retried by saving again, unchanged. */}
      <div
        className={`save-bar glass sticky bottom-0 z-30 -mx-1 space-y-2 rounded-lg border px-4 py-3 shadow-lg ${
          dirty ? "border-osrs-gold/60" : "border-osrs-bronze/30"
        }`}
      >
        {error && <Alert variant="error">{error}</Alert>}
        {dirty && (
          <p className="text-osrs-gold-bright text-xs font-medium">
            {t("You have unsaved changes — they only take effect once you save.")}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={onSave}
            disabled={pending || !guildIdValid || !serverConfig}
            className={`rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
              dirty
                ? "bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold-bright"
                : "bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark"
            }`}
          >
            {pending ? t("Saving…") : dirty ? t("Save changes") : t("Save Discord config")}
          </button>
          {dirty && !pending && (
            <button
              type="button"
              onClick={onDiscard}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
            >
              {t("Discard changes")}
            </button>
          )}
          {!guildIdValid && (
            <span className="text-osrs-red text-xs">{t("Server id must be numeric.")}</span>
          )}
          {/* Without a loaded copy the form holds nothing but defaults, and
              saving would PUT a null guild + empty channels over the stored
              config. Reload instead. */}
          {!serverConfig && (
            <span className="text-osrs-red text-xs">
              {t("The current settings didn't load — reload the page before saving.")}
            </span>
          )}
          {saved && !dirty && <span className="text-osrs-green text-sm">{t("Saved.")}</span>}
        </div>
      </div>
    </div>
  );
}
