"use client";

/**
 * Shared guided group-setup wizard — the ONE implementation rendered by the
 * site (/groups/new) and the Discord Activity (group-setup view). Transport
 * and navigation are injected via ports.ts; see the rules there.
 *
 * Step shape follows the events setup wizard: an explicit STEPS array,
 * progressive commit (the group is created on leaving the Identity step, with
 * the created id memoized so a retry never duplicates), and post-create
 * configuration steps that write immediately.
 *
 * In the Activity the launch guild is known from the SDK context, so the
 * Server step collapses to a confirmation card.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { VerificationCodeReveal } from "@/components/verification-code-reveal";
import { getErrorMessage } from "@/lib/errors";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import { CHANNELS_POLL_INTERVAL_MS, shouldKeepPollingChannels } from "@/lib/group-setup-channels";
import {
  ChannelListDelayHint,
  DiscordChannelPicker,
} from "@/components/discord-channel-picker";
import type {
  DiscordChannel,
  GroupFeatures,
  GroupSetupClient,
  GuildStatus,
  ManageableGuild,
  SetupEnv,
  WomGroupPreview,
} from "./ports";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";
const ghostBtn =
  "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-4 py-2 text-sm disabled:opacity-50";

const INVITE_FALLBACK_URL = "https://www.droptracker.io/invite";
const SITE_URL = "https://www.droptracker.io";
const PLUGIN_URL = `${SITE_URL}/runelite`;
const DOCS_URL = `${SITE_URL}/docs`;

type StepKey = "server" | "wom" | "identity" | "channels" | "features" | "finish";

const STEPS: { key: StepKey; label: string; blurb: string }[] = [
  {
    key: "server",
    label: msg("Discord server"),
    blurb: msg("Pick the server your clan lives in and make sure the DropTracker bot is inside."),
  },
  {
    key: "wom",
    label: msg("WOM group"),
    blurb: msg("Link your Wise Old Man group so we can sync your member list automatically."),
  },
  {
    key: "identity",
    label: msg("Identity"),
    blurb: msg("Name your group. This creates it, and everything after is configuration."),
  },
  {
    key: "channels",
    label: msg("Channels"),
    blurb: msg("Choose where drop notifications and the lootboard post. Nothing posts to Discord until you pick a drops channel."),
  },
  {
    key: "features",
    label: msg("Turn things on"),
    blurb: msg("Everything without a lock is free. Switch on what your clan wants; you can change it all later."),
  },
  { key: "finish", label: msg("Finish"), blurb: msg("What's left, and what to tell your members.") },
];

/** Accept a bare id or a pasted wise-old-man.net group URL. */
function parseWomId(raw: string): number | null {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/wise-?old-?man\.net\/groups\/(\d+)/i);
  const digits = urlMatch ? urlMatch[1] : trimmed.replace(/\D/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Invite-poll cadence: ~2 minutes of 5s probes before offering a manual retry.
const POLL_INTERVAL_MS = 5_000;
const POLL_MAX = 24;

export function GroupSetupWizard({
  client,
  env,
  launchGuild = null,
  initialGroupId = null,
  initialStep = 0,
}: {
  client: GroupSetupClient;
  env: SetupEnv;
  /** Activity: the launch guild — collapses the Server step to a confirmation. */
  launchGuild?: { id: string; name?: string | null } | null;
  /** Site resume (?group&step): jump back into a created group's config steps. */
  initialGroupId?: number | null;
  initialStep?: number;
}) {
  const t = useT();
  const createdGroupIdRef = useRef<number | null>(initialGroupId);
  const [createdGroupId, setCreatedGroupId] = useState<number | null>(initialGroupId);
  const created = createdGroupId != null;
  // web141a: the plugin verification code, returned once by the create call.
  // Held only in memory and dropped when the owner confirms they saved it.
  const [verificationCode, setVerificationCode] = useState<string | null>(null);

  const clampStep = useCallback(
    (idx: number) => {
      const max = createdGroupIdRef.current != null ? STEPS.length - 1 : 2;
      return Math.max(0, Math.min(idx, max));
    },
    [],
  );
  const [stepIdx, setStepIdx] = useState(() =>
    Math.max(0, Math.min(initialGroupId != null ? initialStep : Math.min(initialStep, 2), STEPS.length - 1)),
  );
  const step = STEPS[stepIdx] ?? STEPS[0]!;

  // --- Server step state ---
  const [guilds, setGuilds] = useState<ManageableGuild[] | null>(null);
  const [guildsCached, setGuildsCached] = useState(true);
  const [guildId, setGuildId] = useState(launchGuild?.id ?? "");
  const [manualGuildId, setManualGuildId] = useState("");
  const [status, setStatus] = useState<GuildStatus | null>(null);
  const [checkingGuild, setCheckingGuild] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const [polling, setPolling] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);

  // --- WOM step state ---
  const [womInput, setWomInput] = useState("");
  const [wom, setWom] = useState<WomGroupPreview | null>(null);
  const [womLoading, setWomLoading] = useState(false);

  // --- Identity step state ---
  const [name, setName] = useState("");
  const [discordUrl, setDiscordUrl] = useState("");
  const [creating, setCreating] = useState(false);

  // --- Channels step state ---
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [channelsCached, setChannelsCached] = useState(true);
  const [channelsLoaded, setChannelsLoaded] = useState(false);
  // Re-reads of an empty list (see lib/group-setup-channels.ts): the cache
  // is usually still warming when this step opens right after the invite.
  const [channelsPolling, setChannelsPolling] = useState(false);
  const [channelsPolls, setChannelsPolls] = useState(0);
  const [lootboardChannel, setLootboardChannel] = useState("");
  const [dropsChannel, setDropsChannel] = useState("");
  // The drops channel is soft-required (web138a): setup can finish without
  // one, but then the rail and the finish screen say so.
  const [dropsSaved, setDropsSaved] = useState(false);
  const [skippedDrops, setSkippedDrops] = useState(false);
  const [savingChannels, setSavingChannels] = useState(false);

  // --- Features step state ---
  const [features, setFeatures] = useState<GroupFeatures["features"] | null>(null);
  const [featureChannel, setFeatureChannel] = useState<Record<string, string>>({});
  const [enabling, setEnabling] = useState<string | null>(null);

  // --- Finish step state ---
  const [guideChannel, setGuideChannel] = useState("");
  const [guideState, setGuideState] = useState<"idle" | "posting" | "posted">("idle");

  const [error, setError] = useState<string | null>(null);
  // POST /groups refused the server as not managed by the caller (ticket 503):
  // offer the sign-in refresh next to the error.
  const [notManagedError, setNotManagedError] = useState(false);

  const persist = useCallback(
    (idx: number) => env.persistStep?.({ groupId: createdGroupIdRef.current, step: idx }),
    [env],
  );

  const gotoStep = useCallback(
    (idx: number) => {
      const next = clampStep(idx);
      setError(null);
      setNotManagedError(false);
      setStepIdx(next);
      persist(next);
    },
    [clampStep, persist],
  );

  // Load the server picker (site only — the Activity knows its guild).
  useEffect(() => {
    if (launchGuild) return;
    let alive = true;
    client
      .manageableGuilds()
      .then((res) => {
        if (!alive) return;
        setGuilds(res.guilds);
        setGuildsCached(res.cached);
      })
      .catch(() => {
        if (!alive) return;
        setGuilds([]);
        setGuildsCached(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkGuild = useCallback(
    async (gid: string, opts?: { refresh?: boolean }) => {
      if (!gid) return null;
      setCheckingGuild(true);
      try {
        const s = await client.guildStatus(gid, opts);
        setStatus(s);
        return s;
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't check that Discord server. Please try again.")));
        return null;
      } finally {
        setCheckingGuild(false);
      }
    },
    [client, t],
  );

  // Auto-check the launch guild (Activity) or a resumed selection once.
  useEffect(() => {
    if (guildId && !status && !created) void checkGuild(guildId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guildId]);

  // Poll-until-present after "Invite the bot" (refresh=1 busts the 5-min
  // presence cache server-side). Stops on success, step change, or cap.
  useEffect(() => {
    if (!polling || step.key !== "server") return;
    if (status?.bot_present) {
      setPolling(false);
      return;
    }
    if (pollCount >= POLL_MAX) {
      setPolling(false);
      return;
    }
    const timer = setTimeout(async () => {
      setPollCount((c) => c + 1);
      await checkGuild(guildId, { refresh: true });
    }, POLL_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [polling, pollCount, status, step.key, guildId, checkGuild]);

  const onInviteBot = useCallback(async () => {
    let base = INVITE_FALLBACK_URL;
    try {
      const invite = inviteUrl ?? (await client.botInvite()).invite_url;
      setInviteUrl(invite);
      base = invite;
    } catch {
      // Fallback keeps the button working even if the meta endpoint is down.
    }
    const url = base.includes("client_id")
      ? `${base}&guild_id=${encodeURIComponent(guildId)}&disable_guild_select=true`
      : base;
    env.openLink(url);
    setPollCount(0);
    setPolling(true);
  }, [client, env, guildId, inviteUrl]);

  const selectGuild = useCallback(
    (gid: string) => {
      setGuildId(gid);
      setStatus(null);
      setPolling(false);
      setPollCount(0);
      setError(null);
      void checkGuild(gid);
    },
    [checkGuild],
  );

  const onLookupWom = useCallback(async () => {
    const womId = parseWomId(womInput);
    if (!womId) {
      setError(t("Enter your Wise Old Man group id (or paste its group page URL)."));
      return;
    }
    setWomLoading(true);
    setError(null);
    try {
      const preview = await client.lookupWom(womId);
      setWom(preview);
      if (!name) setName(preview.name.slice(0, 30));
      if (preview.already_registered) {
        setError(t("This WOM group is already registered with DropTracker."));
      }
    } catch (err) {
      setError(
        getErrorMessage(err, t("Couldn't find that Wise Old Man group. Check the id and try again.")),
      );
    } finally {
      setWomLoading(false);
    }
  }, [client, name, t, womInput]);

  const onCreate = useCallback(async () => {
    // Retry-safe: a created group is never created twice (events-wizard trick).
    if (createdGroupIdRef.current != null) {
      gotoStep(3);
      return;
    }
    if (!wom || !status) return;
    setCreating(true);
    setError(null);
    try {
      const res = await client.createGroup({
        name: name.trim(),
        wom_id: wom.wom_id,
        guild_id: guildId,
        discord_url: discordUrl.trim(),
      });
      createdGroupIdRef.current = res.id;
      setCreatedGroupId(res.id);
      setVerificationCode(res.verification_code ?? null);
      setStepIdx(3);
      env.persistStep?.({ groupId: res.id, step: 3 });
    } catch (err) {
      const message = getErrorMessage(err, t("Couldn't create the group. Please try again."));
      const notManaged = /do not manage/i.test(message);
      setNotManagedError(notManaged);
      setError(
        /already/i.test(message)
          ? t("{message} Use Back to pick a different server or Wise Old Man group.", { message })
          : message,
      );
    } finally {
      setCreating(false);
    }
  }, [client, discordUrl, env, gotoStep, guildId, name, status, t, wom]);

  // Fetch the channel list when entering the Channels step, then keep
  // re-reading while it comes back empty. Every read also asks the bot to
  // refresh the cache server-side, so an empty answer is almost always "not
  // yet" — the bot joined a minute ago and the first sweep hasn't run — and
  // the pickers switch from raw-id entry to the list on their own once it
  // lands. The first read is immediate; re-reads are spaced out.
  useEffect(() => {
    if (!(step.key === "channels" || step.key === "features" || step.key === "finish") || createdGroupId == null) return;
    if (channelsLoaded && !channelsPolling) return;
    let alive = true;
    const timer = setTimeout(
      () => {
        client
          .listChannels(createdGroupId)
          .then((res) => {
            if (!alive) return;
            setChannels(res.channels);
            setChannelsCached(res.cached);
            setChannelsLoaded(true);
            const again = shouldKeepPollingChannels(res.channels.length, channelsPolls);
            setChannelsPolling(again);
            if (again) setChannelsPolls((n) => n + 1);
          })
          .catch(() => {
            if (!alive) return;
            setChannels([]);
            setChannelsCached(false);
            setChannelsLoaded(true);
            setChannelsPolling(false);
          });
      },
      channelsLoaded ? CHANNELS_POLL_INTERVAL_MS : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [step.key, createdGroupId, client, channelsLoaded, channelsPolling, channelsPolls]);

  const retryChannels = useCallback(() => {
    setChannelsPolls(0);
    setChannelsPolling(true);
  }, []);

  const onSaveChannels = useCallback(async () => {
    if (createdGroupId == null) return;
    const patch: Record<string, string | null> = {};
    if (lootboardChannel) patch.lootboard_channel_id = lootboardChannel;
    if (dropsChannel) patch.channel_id_to_post_loot = dropsChannel;
    if (Object.keys(patch).length === 0) {
      setSkippedDrops(true);
      gotoStep(4);
      return;
    }
    setSavingChannels(true);
    setError(null);
    try {
      await client.saveConfig(createdGroupId, patch);
      setDropsSaved(Boolean(dropsChannel));
      setSkippedDrops(!dropsChannel);
      gotoStep(4);
    } catch (err) {
      setError(
        t("{message} You can skip for now and set channels later in group settings.", {
          message: getErrorMessage(err, t("Couldn't save the channel settings.")),
        }),
      );
    } finally {
      setSavingChannels(false);
    }
  }, [client, createdGroupId, dropsChannel, gotoStep, lootboardChannel, t]);

  // Load the feature catalog when entering the features step.
  useEffect(() => {
    if (step.key !== "features" || createdGroupId == null || features) return;
    let alive = true;
    client
      .listFeatures(createdGroupId)
      .then((res) => alive && setFeatures(res.features))
      .catch((err) => alive && setError(getErrorMessage(err, t("Couldn't load the feature list."))));
    return () => {
      alive = false;
    };
  }, [step.key, createdGroupId, client, features, t]);

  const onEnableFeature = useCallback(
    async (key: string) => {
      if (createdGroupId == null) return;
      setEnabling(key);
      setError(null);
      try {
        const res = await client.enableFeature(createdGroupId, key, featureChannel[key] || null);
        setFeatures((prev) =>
          prev ? prev.map((f) => (f.key === key ? (res.feature ?? { ...f, status: "on" }) : f)) : prev,
        );
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't switch that on. Please try again.")));
      } finally {
        setEnabling(null);
      }
    },
    [client, createdGroupId, featureChannel, t],
  );

  const onPostGuide = useCallback(async () => {
    if (createdGroupId == null || !guideChannel) return;
    setGuideState("posting");
    setError(null);
    try {
      await client.postMemberGuide(createdGroupId, guideChannel);
      setGuideState("posted");
    } catch (err) {
      setGuideState("idle");
      setError(getErrorMessage(err, t("Couldn't post the guide. Please try again.")));
    }
  }, [client, createdGroupId, guideChannel, t]);

  const featuresOn = features?.filter((f) => f.status === "on").length ?? 0;

  const serverReady = Boolean(status?.bot_present && !status?.owns_group);
  const womReady = Boolean(wom && !wom.already_registered);
  const identityReady = name.trim().length >= 1 && name.trim().length <= 30;

  const stepDone = useMemo(
    () => [serverReady, womReady, created, dropsSaved, featuresOn > 0, false],
    [serverReady, womReady, created, dropsSaved, featuresOn],
  );

  // A pasted server id that isn't in the caller's server list. POST /groups
  // will refuse it (unless they're staff): the list is captured at Discord
  // sign-in, so a server created or joined since is missing until they sign in
  // again (ticket 503).
  const guildNotInList =
    !launchGuild && guilds !== null && Boolean(guildId) && !guilds.some((g) => g.id === guildId);

  const guildDisplayName =
    launchGuild?.name ??
    guilds?.find((g) => g.id === guildId)?.name ??
    (guildId ? t("Server {id}", { id: guildId }) : null);

  return (
    <div className="space-y-6">
      {/* Step rail */}
      <ol className="flex flex-wrap gap-2 text-xs">
        {STEPS.map((s, i) => {
          const reachable = i <= 2 ? !created : created;
          const isCurrent = i === stepIdx;
          return (
            <li key={s.key}>
              <button
                type="button"
                onClick={() => reachable && gotoStep(i)}
                disabled={!reachable && !isCurrent}
                className={`rounded px-2 py-1 ${
                  isCurrent
                    ? "bg-osrs-bronze text-osrs-parchment"
                    : stepDone[i]
                      ? "text-osrs-green"
                      : "text-osrs-parchment-dark/50"
                } ${reachable && !isCurrent ? "hover:text-osrs-gold-bright" : ""}`}
              >
                {i + 1}. {t(s.label)}
                {stepDone[i] && !isCurrent ? " ✓" : ""}
              </button>
            </li>
          );
        })}
      </ol>

      <p className="text-osrs-parchment-dark/70 text-sm">{t(step.blurb)}</p>

      {error && (
        <Alert variant="error">
          <span className="block">{error}</span>
          {notManagedError && env.refreshGuilds && (
            <button type="button" className="text-osrs-gold-bright mt-2 underline" onClick={env.refreshGuilds}>
              {t("Refresh my server list")}
            </button>
          )}
        </Alert>
      )}

      {/* ── Step 1: Discord server ─────────────────────────────────────── */}
      {step.key === "server" && (
        <div className="space-y-4">
          {launchGuild ? (
            <div className="border-osrs-bronze/40 bg-osrs-brown-dark/40 rounded border p-3">
              <p className="text-sm">
                {rich(t, "Setting up DropTracker for <b>{server}</b>.", {
                  b: () => <strong>{launchGuild?.name ?? t("this server")}</strong>,
                })}
              </p>
              <p className="text-osrs-parchment-dark/60 mt-1 text-xs">
                {t("Detected from where you launched the app.")}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {guilds === null && (
                <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading your servers…")}</p>
              )}
              {guilds !== null && guilds.length > 0 && (
                <div className="space-y-2">
                  {guilds.map((g) => (
                    <label
                      key={g.id}
                      className={`border-osrs-bronze/40 hover:border-osrs-gold flex cursor-pointer items-center gap-3 rounded border p-2 ${
                        guildId === g.id ? "border-osrs-gold bg-osrs-brown-dark/40" : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="guild"
                        checked={guildId === g.id}
                        onChange={() => selectGuild(g.id)}
                      />
                      {g.icon_url ? (
                        <img src={g.icon_url} alt="" className="h-6 w-6 rounded-full" />
                      ) : (
                        <span className="bg-osrs-bronze/30 flex h-6 w-6 items-center justify-center rounded-full text-[10px]">
                          {g.name.slice(0, 2)}
                        </span>
                      )}
                      <span className="flex-1 text-sm">{g.name}</span>
                      {g.has_group && (
                        <span className="text-osrs-gold-bright text-xs">{t("has a group")}</span>
                      )}
                    </label>
                  ))}
                </div>
              )}
              {guilds !== null && guilds.length === 0 && (
                <Alert variant="info">
                  {guildsCached
                    ? t("We couldn't find any Discord servers you manage.")
                    : t("Your server list isn't available for this session. Sign out and back in, or paste your server id below.")}
                </Alert>
              )}
              <details className="text-sm" open={guilds !== null && guilds.length === 0}>
                <summary className="text-osrs-parchment-dark/70 cursor-pointer">
                  {t("Paste a server id instead")}
                </summary>
                <div className="mt-2 flex gap-2">
                  <input
                    value={manualGuildId}
                    onChange={(e) => setManualGuildId(e.target.value.replace(/\D/g, ""))}
                    placeholder={t("e.g. {example}", { example: "207526562331885568" })}
                    inputMode="numeric"
                    className={field}
                  />
                  <button
                    type="button"
                    className={ghostBtn}
                    disabled={!manualGuildId}
                    onClick={() => selectGuild(manualGuildId)}
                  >
                    {t("Use")}
                  </button>
                </div>
              </details>
            </div>
          )}

          {guildId && (
            <div className="space-y-2">
              {guildNotInList && (
                <Alert variant="info">
                  <span className="block">
                    {t(
                      "This server isn't in your server list, so we can't confirm you can manage it. If you created it or got Manage Server after signing in, refresh your list.",
                    )}
                  </span>
                  {env.refreshGuilds && (
                    <button type="button" className="text-osrs-gold-bright mt-2 underline" onClick={env.refreshGuilds}>
                      {t("Refresh my server list")}
                    </button>
                  )}
                </Alert>
              )}
              {checkingGuild && !polling && (
                <p className="text-osrs-parchment-dark/60 text-sm">{t("Checking {server}…", { server: guildDisplayName ?? "" })}</p>
              )}
              {status?.owns_group && (
                <Alert variant="info">
                  <span>
                    {rich(t, "That server already runs a DropTracker group. <a>Open its admin panel</a> instead.", {
                      a: (c) => (
                        <button
                          type="button"
                          className="text-osrs-gold-bright underline"
                          onClick={() => status.group_id && env.goToGroup(status.group_id, { admin: true })}
                        >
                          {c}
                        </button>
                      ),
                    })}
                  </span>
                </Alert>
              )}
              {status && !status.owns_group && status.bot_present && (
                <p className="text-osrs-green text-sm">{t("The DropTracker bot is in this server. ✓")}</p>
              )}
              {status && !status.owns_group && !status.bot_present && (
                <div className="space-y-2">
                  <Alert variant="info">
                    {t(
                      "The DropTracker bot isn't in this server yet. Invite it, then come back here. We'll detect it automatically.",
                    )}
                  </Alert>
                  <div className="flex items-center gap-3">
                    <Button variant="secondary" onClick={onInviteBot}>
                      {t("Invite the DropTracker bot")}
                    </Button>
                    {polling && (
                      <span className="text-osrs-parchment-dark/60 text-xs">
                        {t("Watching for the bot to join…")}
                      </span>
                    )}
                    {!polling && pollCount >= POLL_MAX && (
                      <button
                        type="button"
                        className={ghostBtn}
                        onClick={() => {
                          setPollCount(0);
                          setPolling(true);
                        }}
                      >
                        {t("Still not seeing it? Retry")}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <Button
              variant="secondary"
              disabled={!serverReady}
              onClick={() => gotoStep(1)}
            >
              {t("Continue")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: WOM group ──────────────────────────────────────────── */}
      {step.key === "wom" && (
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t("Wise Old Man group id or URL")}</span>
            <input
              value={womInput}
              onChange={(e) => setWomInput(e.target.value)}
              placeholder={t("e.g. {id} or {url}", { id: "1234", url: "https://wiseoldman.net/groups/1234" })}
              className={field}
            />
          </label>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {rich(t, "No WOM group yet? <a>Create one on wiseoldman.net</a> first. It drives your member list.", {
              a: (c) => (
                <button
                  type="button"
                  className="text-osrs-gold-bright underline"
                  onClick={() => env.openLink("https://wiseoldman.net/groups/create")}
                >
                  {c}
                </button>
              ),
            })}
          </p>
          <Button
            variant="secondary"
            onClick={onLookupWom}
            disabled={womLoading || !womInput.trim()}
          >
            {womLoading ? t("Looking up…") : t("Look up")}
          </Button>
          {wom && !wom.already_registered && (
            <p className="text-osrs-green text-sm">
              {rich(
                t,
                "Found <b>{name}</b> · {members} ✓",
                { b: () => <strong>{wom.name}</strong> },
                { members: t.plural(wom.member_count, "{count} member", "{count} members") },
              )}
            </p>
          )}
          <div className="flex justify-between">
            <button type="button" className={ghostBtn} onClick={() => gotoStep(0)}>
              {t("← Back")}
            </button>
            <Button
              variant="secondary"
              disabled={!womReady}
              onClick={() => gotoStep(2)}
            >
              {t("Continue")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 3: Identity (creates the group) ───────────────────────── */}
      {step.key === "identity" && (
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t("Group name")}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              className={field}
            />
            <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
              {t("{length}/30 characters", { length: name.trim().length })}
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t("Discord invite URL (optional)")}</span>
            <input
              value={discordUrl}
              onChange={(e) => setDiscordUrl(e.target.value)}
              placeholder="https://discord.gg/…"
              className={field}
            />
          </label>
          <div className="border-osrs-bronze/40 bg-osrs-brown-dark/40 rounded border p-3 text-sm">
            <p>
              {rich(
                t,
                "Creating <group>{group}</group> for <server>{server}</server>, linked to WOM group <wom>{wom}</wom> ({members}).",
                {
                  group: () => <strong>{name.trim() || t("your group")}</strong>,
                  server: () => <strong>{guildDisplayName ?? t("your server")}</strong>,
                  wom: () => <strong>{wom?.name ?? "—"}</strong>,
                },
                { members: t.plural(wom?.member_count ?? 0, "{count} member", "{count} members") },
              )}
            </p>
            <p className="text-osrs-parchment-dark/60 mt-1 text-xs">
              {t("We'll start syncing your member list right away.")}
            </p>
          </div>
          <div className="flex justify-between">
            <button type="button" className={ghostBtn} onClick={() => gotoStep(1)}>
              {t("← Back")}
            </button>
            <Button
              variant="secondary"
              disabled={creating || !identityReady || !womReady || !serverReady}
              onClick={onCreate}
            >
              {creating ? t("Creating…") : t("Create group & continue")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Plugin verification code: shown once, over whichever step ──── */}
      {verificationCode && (
        <VerificationCodeReveal
          code={verificationCode}
          onDone={() => setVerificationCode(null)}
        />
      )}

      {/* ── Step 4: Channels ───────────────────────────────────────────── */}
      {step.key === "channels" && (
        <div className="space-y-4">
          {!channelsLoaded && (
            <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading your server's channels…")}</p>
          )}
          {channelsLoaded && (
            <>
              <div>
                <span className="mb-1 block text-sm font-medium">{t("Lootboard channel")}</span>
                <DiscordChannelPicker
                  channels={channels}
                  value={lootboardChannel}
                  onChange={setLootboardChannel}
                  placeholder={t("Where the lootboard image posts")}
                />
              </div>
              <div>
                <span className="mb-1 block text-sm font-medium">{t("Drop notifications channel")}</span>
                <DiscordChannelPicker
                  channels={channels}
                  value={dropsChannel}
                  onChange={setDropsChannel}
                  placeholder={t("Where drop embeds post")}
                />
              </div>
              {channelsPolling && (
                <p className="text-osrs-parchment-dark/60 text-xs" role="status">
                  {t(
                    "Fetching your server's channel list from Discord… this takes a few seconds right after the bot joins. You can also paste a channel id meanwhile.",
                  )}
                </p>
              )}
              {!channelsPolling && channels.length === 0 && (
                <div className="space-y-2">
                  <p className="text-osrs-parchment-dark/70 text-sm">
                    {t("We couldn't list this server's channels yet.")}
                  </p>
                  <button type="button" className={ghostBtn} onClick={retryChannels}>
                    {t("Refresh channel list")}
                  </button>
                  <ChannelListDelayHint />
                </div>
              )}
              {!channelsPolling && channels.length > 0 && !channelsCached && (
                <ChannelListDelayHint />
              )}
            </>
          )}
          <div className="flex justify-between">
            <button
              type="button"
              className={ghostBtn}
              title={t("Your group works without one, but nothing posts to Discord until you pick it.")}
              onClick={() => {
                setSkippedDrops(!dropsSaved);
                gotoStep(4);
              }}
            >
              {t("Skip for now")}
            </button>
            <Button
              variant="secondary"
              disabled={savingChannels || !channelsLoaded}
              onClick={onSaveChannels}
            >
              {savingChannels ? t("Saving…") : t("Save & continue")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 5: Turn things on ─────────────────────────────────────── */}
      {step.key === "features" && createdGroupId != null && (
        <div className="space-y-4">
          {!features && <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading features…")}</p>}
          {features && (
            <ul className="space-y-2">
              {features.map((f) => (
                <li key={f.key} className="border-osrs-bronze/30 rounded border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">
                        {f.title}
                        {f.status === "on" && <span className="text-osrs-green ml-2 text-xs">{t("On ✓")}</span>}
                        {f.status === "locked" && (
                          <span className="text-osrs-gold ml-2 text-xs">{f.tier ?? t("Paid plans")}</span>
                        )}
                      </div>
                      <p className="text-osrs-parchment-dark/70 text-xs">{f.blurb}</p>
                    </div>
                    {f.status === "locked" && (
                      <button type="button" className={ghostBtn} onClick={() => env.openLink(`${SITE_URL}/premium`)}>
                        {t("See plans")}
                      </button>
                    )}
                    {f.status === "off" && f.kind === "toggle" && (
                      <Button variant="secondary" disabled={enabling != null} onClick={() => onEnableFeature(f.key)}>
                        {enabling === f.key ? t("Turning on…") : t("Turn on")}
                      </Button>
                    )}
                    {f.status === "off" && f.kind === "link" && (
                      <button type="button" className={ghostBtn} onClick={() => env.openLink(`${SITE_URL}${f.path}`)}>
                        {t("Set up ↗")}
                      </button>
                    )}
                  </div>
                  {f.status === "off" && f.kind === "channel" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <DiscordChannelPicker
                          channels={channels}
                          value={featureChannel[f.key] ?? ""}
                          onChange={(v) => setFeatureChannel((prev) => ({ ...prev, [f.key]: v }))}
                          placeholder={t("Pick a channel")}
                        />
                      </div>
                      <Button
                        variant="secondary"
                        disabled={enabling != null || !featureChannel[f.key]}
                        onClick={() => onEnableFeature(f.key)}
                      >
                        {enabling === f.key ? t("Turning on…") : t("Turn on")}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-between">
            <button type="button" className={ghostBtn} onClick={() => gotoStep(3)}>
              {t("← Back")}
            </button>
            <Button variant="secondary" onClick={() => gotoStep(5)}>
              {t("Continue")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 6: Finish ─────────────────────────────────────────────── */}
      {step.key === "finish" && createdGroupId != null && (
        <div className="space-y-4">
          {skippedDrops ? (
            <Alert variant="info">
              <span className="block">
                {rich(
                  t,
                  "<group>{group}</group> is set up, but <b>nothing will post to Discord</b> until you pick a drops channel. Members' loot is tracked either way.",
                  {
                    group: () => <strong>{name.trim() || t("Your group")}</strong>,
                    b: (c) => <strong>{c}</strong>,
                  },
                )}
              </span>
              <button type="button" className="text-osrs-gold-bright mt-2 underline" onClick={() => gotoStep(3)}>
                {t("Pick a drops channel")}
              </button>
            </Alert>
          ) : (
            <Alert variant="success">
              <span>
                {rich(t, "<group>{group}</group> is live on DropTracker!", {
                  group: () => <strong>{name.trim() || t("Your group")}</strong>,
                })}
              </span>
            </Alert>
          )}
          <div className="border-osrs-bronze/30 space-y-2 rounded border p-3">
            <div className="text-sm font-medium">{t("Tell your members how to join in")}</div>
            <p className="text-osrs-parchment-dark/70 text-xs">
              {t(
                "We'll post a short guide in Discord: install the plugin, link their account, join the Wise Old Man group.",
              )}
            </p>
            {guideState === "posted" ? (
              <p className="text-osrs-green text-sm" role="status">
                {t("Guide sent. It shows up in Discord within a minute.")}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1">
                  <DiscordChannelPicker
                    channels={channels}
                    value={guideChannel}
                    onChange={setGuideChannel}
                    placeholder={t("Channel for the guide")}
                  />
                </div>
                <Button
                  variant="secondary"
                  disabled={!guideChannel || guideState === "posting"}
                  onClick={onPostGuide}
                >
                  {guideState === "posting" ? t("Posting…") : t("Post guide")}
                </Button>
              </div>
            )}
          </div>
          <ul className="space-y-2 text-sm">
            <li>
              ✅{" "}
              {rich(t, "Members install the <a>DropTracker RuneLite plugin</a>. That's where the loot comes from.", {
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.openLink(PLUGIN_URL)}
                  >
                    {c}
                  </button>
                ),
              })}
            </li>
            <li>
              ✅{" "}
              {rich(
                t,
                "Optional: members turn on <b>Use API</b> in the plugin's settings for live boards and in-game event updates.",
                { b: (c) => <strong>{c}</strong> },
              )}
            </li>
            <li>
              ✅{" "}
              {rich(
                t,
                "Members claim their RSNs (on the website dashboard or with <code>/claim-rsn</code> in your server) so drops link to their Discord.",
                { code: (c) => <code>{c}</code> },
              )}
            </li>
            <li>
              ✅ {t("Members are in your Wise Old Man group: that's how their drops count for the clan.")}
            </li>
            <li>
              ✅{" "}
              {featuresOn > 0
                ? `${t.plural(featuresOn, "{count} feature is on.", "{count} features are on.")} `
                : ""}
              {rich(t, "Fine-tune notifications, minimum values, and more in <a>group settings</a>.", {
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.goToGroup(createdGroupId, { admin: true })}
                  >
                    {c}
                  </button>
                ),
              })}
            </li>
            <li>
              ✅{" "}
              {rich(t, "Read the <a>docs</a> for events, points, and everything else.", {
                a: (c) => (
                  <button
                    type="button"
                    className="text-osrs-gold-bright underline"
                    onClick={() => env.openLink(DOCS_URL)}
                  >
                    {c}
                  </button>
                ),
              })}
            </li>
          </ul>
          {env.surface === "activity" && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("Tip: relaunch the Activity to see your new clan everywhere in the app.")}
            </p>
          )}
          <Button
            variant="secondary"
            onClick={() => env.goToGroup(createdGroupId)}
          >
            {t("Go to your group")}
          </Button>
        </div>
      )}
    </div>
  );
}
