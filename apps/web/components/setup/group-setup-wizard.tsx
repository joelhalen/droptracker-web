"use client";

/**
 * Shared guided group-setup wizard — the ONE implementation rendered by the
 * site (/groups/new) and the Discord Activity (group-setup view). Transport
 * and navigation are injected via ports.ts; see the rules there.
 *
 * Three questions: connect the clan, what to post, where it goes. Everything
 * else is left at a sensible starting value and found later from the clan's
 * admin home. What each answer writes lives in lib/group-setup-presets.ts.
 *
 * Progressive commit: the group is created on leaving the Connect step, with
 * the created id memoized so a retry never duplicates; later steps save as
 * they are left.
 *
 * In the Activity the launch guild is known from the SDK context, so the
 * server picker collapses to a confirmation card.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { VerificationCodeReveal } from "@/components/verification-code-reveal";
import { getErrorMessage } from "@/lib/errors";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import { CHANNELS_POLL_INTERVAL_MS, shouldKeepPollingChannels } from "@/lib/group-setup-channels";
import {
  DEFAULT_LAYOUT,
  DEFAULT_MINIMUM,
  DEFAULT_PRESET,
  DROPS_CHANNEL,
  LAYOUTS,
  LOOTBOARD_CHANNEL,
  MINIMUM_VALUES,
  POST_KINDS,
  PRESETS,
  channelsPatch,
  kindsFor,
  postsPatch,
  type LayoutKey,
  type PresetKey,
  type SetupStep,
} from "@/lib/group-setup-presets";
import { ChannelListDelayHint, DiscordChannelPicker } from "@/components/discord-channel-picker";
import type {
  DiscordChannel,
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

const STEPS: { key: SetupStep; label: string }[] = [
  { key: "connect", label: msg("Connect") },
  { key: "posts", label: msg("What to post") },
  { key: "where", label: msg("Where") },
];

/** Example posts for the preview, from the preset that first includes them. */
const EXAMPLE_POSTS: { from: PresetKey; title: string; detail: string }[] = [
  {
    from: "highlights",
    title: msg("Mossy Pete received a Bandos chestplate"),
    detail: "General Graardor",
  },
  { from: "highlights", title: msg("Tidecaller got a new pet"), detail: "Baby mole" },
  { from: "highlights", title: msg("Oakhelm set a new personal best"), detail: "Vorkath, 1:02" },
  {
    from: "balanced",
    title: msg("Mossy Pete filled a collection log slot"),
    detail: "Dragon pickaxe",
  },
  { from: "balanced", title: msg("Tidecaller finished a combat achievement"), detail: "Zulrah" },
  { from: "everything", title: msg("Oakhelm reached level 90"), detail: "Slayer" },
  { from: "everything", title: msg("Mossy Pete died"), detail: "Zulrah" },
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
// The bot picks up a test post within ~10s; past this something is wrong.
const TEST_POLL_INTERVAL_MS = 2_000;
const TEST_POLL_MAX = 20;

type TestState = "idle" | "sending" | "sent" | "failed" | "slow";

/** One choice out of a few: a pressed button, so it reads and tabs as one. */
function Choice({
  selected,
  onSelect,
  label,
  blurb,
}: {
  selected: boolean;
  onSelect: () => void;
  label: string;
  blurb?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex min-h-11 flex-col rounded-lg border-2 px-4 py-2.5 text-left transition-colors ${
        selected
          ? "border-osrs-gold bg-osrs-surface-3"
          : "border-osrs-bronze/40 bg-osrs-surface-2 hover:border-osrs-bronze"
      }`}
    >
      <span className="block font-semibold">{label}</span>
      {blurb && <span className="text-osrs-parchment-dark/80 block text-sm">{blurb}</span>}
    </button>
  );
}

export function GroupSetupWizard({
  client,
  env,
  launchGuild = null,
  initialGroupId = null,
  initialStep = "connect",
}: {
  client: GroupSetupClient;
  env: SetupEnv;
  /** Activity: the launch guild — collapses the server picker to a confirmation. */
  launchGuild?: { id: string; name?: string | null } | null;
  /** Site resume (?group&step): jump back into a created group's config steps. */
  initialGroupId?: number | null;
  initialStep?: SetupStep;
}) {
  const t = useT();
  const createdGroupIdRef = useRef<number | null>(initialGroupId);
  const [createdGroupId, setCreatedGroupId] = useState<number | null>(initialGroupId);
  const created = createdGroupId != null;
  // web141a: the plugin verification code, returned once by the create call.
  // Held only in memory and dropped when the owner confirms they saved it.
  const [verificationCode, setVerificationCode] = useState<string | null>(null);

  const [step, setStep] = useState<SetupStep>(initialGroupId != null ? initialStep : "connect");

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
  const [creating, setCreating] = useState(false);

  // --- What to post ---
  const [preset, setPreset] = useState<PresetKey>(DEFAULT_PRESET);
  const [minimum, setMinimum] = useState(DEFAULT_MINIMUM);
  const [saving, setSaving] = useState(false);

  // --- Where ---
  const [channels, setChannels] = useState<DiscordChannel[]>([]);
  const [channelsCached, setChannelsCached] = useState(true);
  const [channelsLoaded, setChannelsLoaded] = useState(false);
  // Re-reads of an empty list (see lib/group-setup-channels.ts): the cache
  // is usually still warming when this step opens right after the invite.
  const [channelsPolling, setChannelsPolling] = useState(false);
  const [channelsPolls, setChannelsPolls] = useState(0);
  const [layout, setLayout] = useState<LayoutKey>(DEFAULT_LAYOUT);
  const [picks, setPicks] = useState<Record<string, string>>({});
  // Per-type channels this wizard saved, so going back to a simpler layout
  // clears them (and only them).
  const savedTypeKeys = useRef<string[]>([]);
  // The drops channel is soft-required (web138a): setup can finish without
  // one, but then the finish screen says so.
  const [skippedDrops, setSkippedDrops] = useState(false);
  const [test, setTest] = useState<TestState>("idle");
  // Bumped whenever a test is superseded, so an old poll can't report on it.
  const testRun = useRef(0);

  // --- Finish ---
  const [guideChannel, setGuideChannel] = useState("");
  const [guideState, setGuideState] = useState<"idle" | "posting" | "posted">("idle");

  const [error, setError] = useState<string | null>(null);
  // POST /groups refused the server as not managed by the caller (ticket 503):
  // offer the sign-in refresh next to the error.
  const [notManagedError, setNotManagedError] = useState(false);

  const gotoStep = useCallback(
    (next: SetupStep) => {
      setError(null);
      setNotManagedError(false);
      setStep(next);
      env.persistStep?.({ groupId: createdGroupIdRef.current, step: next });
    },
    [env],
  );

  useEffect(
    () => () => {
      testRun.current += 1;
    },
    [],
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
    if (!polling || step !== "connect") return;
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
  }, [polling, pollCount, status, step, guildId, checkGuild]);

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
        getErrorMessage(
          err,
          t("Couldn't find that Wise Old Man group. Check the id and try again."),
        ),
      );
    } finally {
      setWomLoading(false);
    }
  }, [client, name, t, womInput]);

  const onCreate = useCallback(async () => {
    // Retry-safe: a created group is never created twice (events-wizard trick).
    if (createdGroupIdRef.current != null) {
      gotoStep("posts");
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
        // Asked for on the settings page, not here.
        discord_url: "",
      });
      createdGroupIdRef.current = res.id;
      setCreatedGroupId(res.id);
      setVerificationCode(res.verification_code ?? null);
      gotoStep("posts");
    } catch (err) {
      const message = getErrorMessage(err, t("Couldn't create the group. Please try again."));
      const notManaged = /do not manage/i.test(message);
      setNotManagedError(notManaged);
      setError(
        /already/i.test(message)
          ? t("{message} Pick a different server or Wise Old Man group.", { message })
          : message,
      );
    } finally {
      setCreating(false);
    }
  }, [client, gotoStep, guildId, name, status, t, wom]);

  // Fetch the channel list once the group exists, then keep
  // re-reading while it comes back empty. Every read also asks the bot to
  // refresh the cache server-side, so an empty answer is almost always "not
  // yet" — the bot joined a minute ago and the first sweep hasn't run — and
  // the pickers switch from raw-id entry to the list on their own once it
  // lands. The first read is immediate; re-reads are spaced out.
  useEffect(() => {
    if (step === "connect" || createdGroupId == null) return;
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
  }, [step, createdGroupId, client, channelsLoaded, channelsPolling, channelsPolls]);

  const retryChannels = useCallback(() => {
    setChannelsPolls(0);
    setChannelsPolling(true);
  }, []);

  const onSavePosts = useCallback(async () => {
    if (createdGroupId == null) return;
    setSaving(true);
    setError(null);
    try {
      await client.saveConfig(createdGroupId, postsPatch(preset, minimum));
      gotoStep("where");
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't save that. Please try again.")));
    } finally {
      setSaving(false);
    }
  }, [client, createdGroupId, gotoStep, minimum, preset, t]);

  const dropsChannel = picks[DROPS_CHANNEL] ?? "";

  const pickChannel = useCallback((key: string, value: string) => {
    setPicks((prev) => ({ ...prev, [key]: value }));
    if (key === DROPS_CHANNEL) {
      testRun.current += 1;
      setTest("idle");
    }
  }, []);

  const onSaveChannels = useCallback(async () => {
    if (createdGroupId == null) return;
    setSaving(true);
    setError(null);
    try {
      const patch = channelsPatch(layout, preset, picks, savedTypeKeys.current);
      if (Object.keys(patch).length > 0) await client.saveConfig(createdGroupId, patch);
      const typeKeys = new Set(POST_KINDS.map((k) => k.channelKey));
      savedTypeKeys.current = Object.keys(patch).filter((k) => typeKeys.has(k) && patch[k] != null);
      setSkippedDrops(!dropsChannel);
      if (!guideChannel) setGuideChannel(dropsChannel);
      gotoStep("done");
    } catch (err) {
      setError(
        t("{message} You can skip for now and set channels later in group settings.", {
          message: getErrorMessage(err, t("Couldn't save the channel settings.")),
        }),
      );
    } finally {
      setSaving(false);
    }
  }, [client, createdGroupId, dropsChannel, gotoStep, guideChannel, layout, picks, preset, t]);

  const onTestPost = useCallback(async () => {
    if (createdGroupId == null || !dropsChannel) return;
    const run = ++testRun.current;
    const current = () => testRun.current === run;
    setTest("sending");
    setError(null);
    try {
      const postId = await client.sendTestPost(createdGroupId, dropsChannel);
      for (let i = 0; i < TEST_POLL_MAX; i++) {
        await new Promise((r) => setTimeout(r, TEST_POLL_INTERVAL_MS));
        if (!current()) return;
        const state = await client.testPostStatus(createdGroupId, postId);
        if (!current()) return;
        if (state !== "pending") {
          setTest(state);
          return;
        }
      }
      setTest("slow");
    } catch (err) {
      if (!current()) return;
      setTest("idle");
      setError(getErrorMessage(err, t("Couldn't send the test post. Please try again.")));
    }
  }, [client, createdGroupId, dropsChannel, t]);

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

  const serverReady = Boolean(status?.bot_present && !status?.owns_group);
  const womReady = Boolean(wom && !wom.already_registered);
  const identityReady = name.trim().length >= 1 && name.trim().length <= 30;

  const groupLabel = name.trim() || t("Your group");
  const stepIdx = STEPS.findIndex((x) => x.key === step);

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
      {step !== "done" && (
        <ol className="flex flex-wrap gap-2 text-sm">
          {STEPS.map((x, i) => {
            const isCurrent = x.key === step;
            // The group is created on leaving Connect, so there is no going back to it.
            const reachable = created && x.key !== "connect" && i < stepIdx;
            return (
              <li key={x.key}>
                <button
                  type="button"
                  onClick={() => gotoStep(x.key)}
                  disabled={!reachable}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`rounded px-2.5 py-1.5 font-medium ${
                    isCurrent
                      ? "bg-osrs-bronze text-osrs-parchment"
                      : i < stepIdx
                        ? "text-osrs-green"
                        : "text-osrs-parchment-dark/70"
                  } ${reachable ? "hover:text-osrs-gold-bright" : ""}`}
                >
                  {i + 1}. {t(x.label)}
                  {i < stepIdx ? " ✓" : ""}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <Alert variant="error">
          <span className="block">{error}</span>
          {notManagedError && env.refreshGuilds && (
            <button
              type="button"
              className="text-osrs-gold-bright mt-2 underline"
              onClick={env.refreshGuilds}
            >
              {t("Refresh my server list")}
            </button>
          )}
        </Alert>
      )}

      {/* ── Connect: Discord server + Wise Old Man group ───────────────── */}
      {step === "connect" && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-osrs-gold text-lg font-semibold">{t("Your Discord server")}</h2>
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
                  <p className="text-osrs-parchment-dark/60 text-sm">
                    {t("Loading your servers…")}
                  </p>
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
                      : t(
                          "Your server list isn't available for this session. Sign out and back in, or paste your server id below.",
                        )}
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
                      <button
                        type="button"
                        className="text-osrs-gold-bright mt-2 underline"
                        onClick={env.refreshGuilds}
                      >
                        {t("Refresh my server list")}
                      </button>
                    )}
                  </Alert>
                )}
                {checkingGuild && !polling && (
                  <p className="text-osrs-parchment-dark/60 text-sm">
                    {t("Checking {server}…", { server: guildDisplayName ?? "" })}
                  </p>
                )}
                {status?.owns_group && (
                  <Alert variant="info">
                    <span>
                      {rich(
                        t,
                        "That server already runs a DropTracker group. <a>Open its admin panel</a> instead.",
                        {
                          a: (c) => (
                            <button
                              type="button"
                              className="text-osrs-gold-bright underline"
                              onClick={() =>
                                status.group_id && env.goToGroup(status.group_id, { admin: true })
                              }
                            >
                              {c}
                            </button>
                          ),
                        },
                      )}
                    </span>
                  </Alert>
                )}
                {status && !status.owns_group && status.bot_present && (
                  <p className="text-osrs-green text-sm">
                    {t("The DropTracker bot is in this server. ✓")}
                  </p>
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
          </section>

          <section className="space-y-3">
            <h2 className="text-osrs-gold text-lg font-semibold">{t("Your Wise Old Man group")}</h2>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">
                {t("Wise Old Man group id or URL")}
              </span>
              <input
                value={womInput}
                onChange={(e) => {
                  setWomInput(e.target.value);
                  // What was found no longer matches what is typed.
                  setWom(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && womInput.trim() && !womLoading) void onLookupWom();
                }}
                placeholder={t("e.g. {id} or {url}", {
                  id: "1234",
                  url: "https://wiseoldman.net/groups/1234",
                })}
                className={field}
              />
            </label>
            <p className="text-osrs-parchment-dark/60 text-xs">
              {rich(
                t,
                "No WOM group yet? <a>Create one on wiseoldman.net</a> first. It drives your member list.",
                {
                  a: (c) => (
                    <button
                      type="button"
                      className="text-osrs-gold-bright underline"
                      onClick={() => env.openLink("https://wiseoldman.net/groups/create")}
                    >
                      {c}
                    </button>
                  ),
                },
              )}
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
            {womReady && (
              <label className="block">
                <span className="mb-1 block text-sm font-medium">{t("Group name")}</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={30}
                  className={field}
                />
                <span className="text-osrs-parchment-dark/70 mt-1 block text-xs">
                  {t("{length}/30 characters", { length: name.trim().length })}
                </span>
              </label>
            )}
          </section>

          <div className="space-y-2">
            <Button
              disabled={creating || !identityReady || !womReady || !serverReady}
              onClick={onCreate}
            >
              {creating ? t("Creating…") : t("Create group & continue")}
            </Button>
            {!(serverReady && womReady) && (
              <p className="text-osrs-parchment-dark/70 text-sm">
                {!serverReady
                  ? t("Pick a server with the bot in it to continue.")
                  : t("Look up your Wise Old Man group to continue.")}
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── Plugin verification code: shown once, above whichever step ──── */}
      {verificationCode && (
        <VerificationCodeReveal code={verificationCode} onDone={() => setVerificationCode(null)} />
      )}

      {/* ── What to post ───────────────────────────────────────────────── */}
      {step === "posts" && (
        <div className="space-y-6">
          <div>
            <h2 className="text-osrs-gold text-lg font-semibold">{t("What should we post?")}</h2>
            <p className="text-osrs-parchment-dark/80 text-sm">
              {t("Pick a starting point. You can change any part of it later.")}
            </p>
          </div>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              {PRESETS.map((p) => (
                <Choice
                  key={p.key}
                  selected={preset === p.key}
                  onSelect={() => setPreset(p.key)}
                  label={
                    p.key === DEFAULT_PRESET
                      ? t("{choice} (recommended)", { choice: t(p.label) })
                      : t(p.label)
                  }
                  blurb={t(p.blurb)}
                />
              ))}
            </div>
            <div className="border-osrs-bronze/30 rounded-lg border p-4">
              <div className="mb-3 text-sm font-semibold">{t("Examples of what gets posted")}</div>
              <ul className="space-y-2">
                {EXAMPLE_POSTS.filter(
                  (p) =>
                    PRESETS.findIndex((x) => x.key === p.from) <=
                    PRESETS.findIndex((x) => x.key === preset),
                ).map((p) => (
                  <li key={p.title} className="bg-osrs-surface-2 rounded px-3 py-1.5 text-sm">
                    <span className="block font-medium">{t(p.title)}</span>
                    <span className="text-osrs-parchment-dark/70 text-xs">{p.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="space-y-2">
            <div className="font-semibold">{t("Only announce drops worth at least")}</div>
            <div className="flex flex-wrap gap-2">
              {MINIMUM_VALUES.map((m) => (
                <Choice
                  key={m.value}
                  selected={minimum === m.value}
                  onSelect={() => setMinimum(m.value)}
                  label={m.label}
                />
              ))}
            </div>
            <p className="text-osrs-parchment-dark/80 text-sm">
              {t("Smaller drops still count on your lootboard.")}
            </p>
          </div>
          <Button disabled={saving} onClick={onSavePosts}>
            {saving ? t("Saving…") : t("Continue")}
          </Button>
        </div>
      )}

      {/* ── Where ──────────────────────────────────────────────────────── */}
      {step === "where" && (
        <div className="space-y-6">
          <div>
            <h2 className="text-osrs-gold text-lg font-semibold">{t("Where should it go?")}</h2>
            <p className="text-osrs-parchment-dark/80 text-sm">
              {t("Most clans use one or two channels.")}
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {LAYOUTS.map((l) => (
              <Choice
                key={l.key}
                selected={layout === l.key}
                onSelect={() => setLayout(l.key)}
                label={t(l.label)}
                blurb={t(l.blurb)}
              />
            ))}
          </div>
          {!channelsLoaded && (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t("Loading your server's channels…")}
            </p>
          )}
          {channelsLoaded && (
            <div className="space-y-4">
              {layout === "types" && (
                <p className="text-osrs-parchment-dark/80 text-sm">
                  {t("Anything you leave blank goes to the drops channel.")}
                </p>
              )}
              <div className={layout === "types" ? "grid gap-4 sm:grid-cols-2" : "space-y-4"}>
                {[
                  {
                    key: DROPS_CHANNEL,
                    label:
                      layout === "one"
                        ? t("Channel for everything")
                        : layout === "two"
                          ? t("Channel for posts")
                          : t("Drops"),
                    placeholder: t("Pick a channel"),
                  },
                  ...(layout === "one"
                    ? []
                    : [
                        {
                          key: LOOTBOARD_CHANNEL,
                          label: t("Lootboard"),
                          placeholder: t("Pick a channel"),
                        },
                      ]),
                  ...(layout === "types"
                    ? kindsFor(preset).map((k) => ({
                        key: k.channelKey,
                        label: t(k.label),
                        placeholder: t("Same as drops"),
                      }))
                    : []),
                ].map((row) => (
                  <div key={row.key}>
                    <span className="mb-1 block text-sm font-medium">{row.label}</span>
                    <DiscordChannelPicker
                      channels={channels}
                      value={picks[row.key] ?? ""}
                      onChange={(v) => pickChannel(row.key, v)}
                      placeholder={row.placeholder}
                    />
                  </div>
                ))}
              </div>
              {channelsPolling && (
                <p className="text-osrs-parchment-dark/70 text-xs" role="status">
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
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  disabled={!dropsChannel || test === "sending"}
                  onClick={onTestPost}
                >
                  {test === "sending" ? t("Sending…") : t("Send a test post")}
                </Button>
                <span role="status" className="text-sm">
                  {test === "sent" && (
                    <span className="text-osrs-green">
                      {t("It arrived in Discord. You're ready to go.")}
                    </span>
                  )}
                  {test === "failed" && (
                    <span className="text-osrs-red">
                      {t(
                        "The bot couldn't post there. Let it view the channel and send messages, or pick another one.",
                      )}
                    </span>
                  )}
                  {test === "slow" && t("Still on its way. Check the channel in a minute.")}
                </span>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={ghostBtn} onClick={() => gotoStep("posts")}>
              {t("← Back")}
            </button>
            <Button disabled={saving || !dropsChannel} onClick={onSaveChannels}>
              {saving ? t("Saving…") : t("Finish setup")}
            </Button>
            {!dropsChannel && (
              <button
                type="button"
                className="text-osrs-parchment-dark/80 text-sm underline"
                title={t(
                  "Your group works without one, but nothing posts to Discord until you pick it.",
                )}
                onClick={() => {
                  setSkippedDrops(true);
                  gotoStep("done");
                }}
              >
                {t("Skip for now")}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Done ───────────────────────────────────────────────────────── */}
      {step === "done" && createdGroupId != null && (
        <div className="space-y-5">
          {skippedDrops ? (
            <Alert variant="info">
              <span className="block">
                {rich(
                  t,
                  "<group>{group}</group> is set up, but <b>nothing will post to Discord</b> until you pick a drops channel. Members' loot is tracked either way.",
                  { group: () => <strong>{groupLabel}</strong>, b: (c) => <strong>{c}</strong> },
                )}
              </span>
              <button
                type="button"
                className="text-osrs-gold-bright mt-2 underline"
                onClick={() => gotoStep("where")}
              >
                {t("Pick a drops channel")}
              </button>
            </Alert>
          ) : (
            <Alert variant="success">
              <span>
                {rich(t, "<group>{group}</group> is live on DropTracker!", {
                  group: () => <strong>{groupLabel}</strong>,
                })}
              </span>
            </Alert>
          )}
          <div className="border-osrs-bronze/30 space-y-3 rounded-lg border p-4">
            <div>
              <h2 className="text-osrs-gold text-lg font-semibold">
                {t("Tell your members how to join in")}
              </h2>
              <p className="text-osrs-parchment-dark/80 text-sm">
                {rich(
                  t,
                  "Loot comes from the <a>RuneLite plugin</a>, so members need to install it. We can post a short guide in Discord for you.",
                  {
                    a: (c) => (
                      <button
                        type="button"
                        className="text-osrs-gold-bright underline"
                        onClick={() => env.openLink(PLUGIN_URL)}
                      >
                        {c}
                      </button>
                    ),
                  },
                )}
              </p>
            </div>
            {guideState === "posted" ? (
              <p className="text-osrs-green text-sm" role="status">
                {t("Guide sent. It shows up in Discord within a minute.")}
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-0 flex-1 basis-56">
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
          {env.surface === "activity" && (
            <p className="text-osrs-parchment-dark/70 text-xs">
              {t("Tip: relaunch the Activity to see your new clan everywhere in the app.")}
            </p>
          )}
          <div className="space-y-2">
            <Button
              onClick={() => env.goToGroup(createdGroupId, { admin: env.surface === "site" })}
            >
              {t("Go to your group")}
            </Button>
            <p className="text-osrs-parchment-dark/80 text-sm">
              {t(
                "Clan points, events, recaps and more can be switched on there whenever you want them.",
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
