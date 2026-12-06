"use client";

/**
 * Discord Activity entry — boot state machine.
 *
 *   boot → outside | authorizing → ready | error
 *
 * Flow: SDK handshake (`ready()`), then OAuth authorize/authenticate (declining
 * degrades to anonymous viewing — public data doesn't need a session), then a
 * best-effort resolve of the launch guild's registered group. Everything after
 * that is the multi-view mini-app: <ActivityShell/> with the view-stack nav
 * (home hub, leaderboards, events, profiles, me). Launching from a DM (no
 * guild) still works — global content only.
 */
import { useEffect, useState } from "react";
import {
  ActivityAuthProvider,
  type ActivityAuth,
} from "@/lib/activity/auth-context";
import { ActivityDataProvider, type ActivityData } from "@/lib/activity/data-context";
import { ActivityNavProvider, type ActivityView } from "@/lib/activity/nav";
import { StreamEndpointProvider } from "@/lib/stream-endpoint";
import { ACTIVITY_STREAM_PATH } from "@/lib/stream-key";
import { activityClientId, getDiscordSdk, inDiscordFrame } from "@/lib/activity/discord-sdk";
import { eventByChannel, exchangeAuthCode, guildGroup, launchIntent } from "@/lib/activity/api";
import { ActivityShell } from "@/components/activity/shell";
import { ActivityEmbedHost } from "@/components/activity/embed-host";
import { LocaleProvider } from "@/lib/i18n/client";
import { useActivityLocale } from "@/lib/activity/locale";
import { useT } from "@/lib/i18n/areas/activity";
import { msg } from "@/lib/i18n";

type Stage =
  | { kind: "boot" }
  | { kind: "outside" } // rendered in a plain browser tab, not Discord
  | { kind: "authorizing" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

function Splash({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
      {children}
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <Splash>
      <span
        aria-hidden
        className="border-osrs-bronze/40 border-t-osrs-gold size-8 animate-spin rounded-full border-2"
      />
      <p className="text-osrs-parchment-dark/70 text-sm">{label}</p>
    </Splash>
  );
}

export function ActivityApp() {
  // Client-rendered surface: the language is known once mounted.
  const locale = useActivityLocale();
  return (
    <LocaleProvider locale={locale}>
      <ActivityStages />
    </LocaleProvider>
  );
}

function ActivityStages() {
  const t = useT();
  const [stage, setStage] = useState<Stage>({ kind: "boot" });
  const [auth, setAuth] = useState<ActivityAuth>({ sessionToken: null, user: null });
  const [data, setData] = useState<ActivityData>({ guildId: null, group: null });
  const [initialView, setInitialView] = useState<ActivityView | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      // Dev-only escape hatch: `/activity?preview=1` renders the shell in a
      // plain browser tab (anonymous, no guild) so layout work doesn't need a
      // Discord launch. Compiled out of production builds.
      if (
        process.env.NODE_ENV !== "production" &&
        new URLSearchParams(window.location.search).has("preview")
      ) {
        setStage({ kind: "ready" });
        return;
      }
      if (!inDiscordFrame()) {
        setStage({ kind: "outside" });
        return;
      }
      const sdk = getDiscordSdk();
      const clientId = activityClientId();
      if (!sdk || !clientId) {
        setStage({ kind: "outside" });
        return;
      }

      try {
        await sdk.ready();
        if (cancelled) return;

        // --- OAuth: declining consent is fine — continue anonymously. ------
        setStage({ kind: "authorizing" });
        let nextAuth: ActivityAuth = { sessionToken: null, user: null };
        try {
          const { code } = await sdk.commands.authorize({
            client_id: clientId,
            response_type: "code",
            state: "",
            prompt: "none",
            scope: ["identify", "guilds"],
          });
          const result = await exchangeAuthCode(clientId, code);
          await sdk.commands.authenticate({ access_token: result.access_token });
          nextAuth = { sessionToken: result.session_token, user: result.user };
        } catch (err) {
          console.warn("[activity] auth declined/failed — anonymous mode", err);
        }
        if (cancelled) return;
        setAuth(nextAuth);

        // --- Launch context: resolve the guild's registered group. ---------
        const guildId = sdk.guildId ?? null;
        let group = null;
        if (guildId) {
          group = await guildGroup(guildId).catch(() => null);
        }

        // --- Deep-link: open straight to the event a launch button targeted.
        // Activity Link custom_id first (`e:<event_id>[:review]`, carried by
        // the URL buttons rendered where LAUNCH_ACTIVITY is refused — threads
        // etc.), then the claimed intent (needs a session), then the anonymous
        // channel fallback. A `review` view opens the event's pending-
        // completions queue (the "Review in app" button on event_pending
        // messages). All best-effort — a miss just lands on the hub.
        let target: ActivityView | undefined;
        const customEvent = /^e:(\d+)(?::(review))?$/.exec(sdk.customId ?? "");
        if (customEvent) {
          const id = Number(customEvent[1]);
          target = customEvent[2] === "review" ? { name: "event-review", id } : { name: "event", id };
        }
        if (!target && nextAuth.sessionToken) {
          const intent = await launchIntent(nextAuth.sessionToken).catch(() => null);
          if (intent) {
            target =
              intent.view === "review"
                ? { name: "event-review", id: intent.eventId }
                : { name: "event", id: intent.eventId };
          }
        }
        if (!target && sdk.channelId) {
          const eid = await eventByChannel(sdk.channelId).catch(() => null);
          if (eid) target = { name: "event", id: eid };
        }

        if (cancelled) return;
        setData({ guildId, group });
        setInitialView(target);
        setStage({ kind: "ready" });
      } catch (err) {
        console.error("[activity] boot failed", err);
        if (!cancelled) {
          setStage({ kind: "error", message: msg("Couldn't start the activity. Try relaunching it.") });
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  switch (stage.kind) {
    case "boot":
      return <Spinner label={t("Connecting to Discord…")} />;
    case "authorizing":
      return <Spinner label={t("Signing you in…")} />;
    case "outside":
      return (
        <Splash>
          <h1 className="text-osrs-gold font-serif text-2xl font-bold">DropTracker</h1>
          <p className="text-osrs-parchment-dark/80 max-w-sm text-sm">
            {t(
              "This page is the DropTracker Discord Activity — launch it from a Discord server to see your clan's live boards, leaderboards, and profiles.",
            )}
          </p>
          <a
            href="https://www.droptracker.io"
            className="text-osrs-gold-bright text-sm hover:underline"
          >
            {t("Browse DropTracker on the website →")}
          </a>
        </Splash>
      );
    case "error":
      return (
        <Splash>
          <h1 className="text-osrs-gold font-serif text-xl font-bold">{t("Something went wrong")}</h1>
          <p className="text-osrs-parchment-dark/80 max-w-sm text-sm">{t(stage.message)}</p>
        </Splash>
      );
    case "ready":
      return (
        <ActivityAuthProvider value={auth}>
          {/* Every SSE subscriber below here — including shared components
              like the board view and loot-sweep matrix, which have no idea
              they're in an iframe — streams through the activity proxy with
              this session. Without it the cookie-less iframe is anonymous to
              the Web API, which then refuses session-gated scopes without
              saying so. */}
          <StreamEndpointProvider path={ACTIVITY_STREAM_PATH} token={auth.sessionToken}>
            <ActivityDataProvider value={data}>
              <ActivityNavProvider initial={initialView}>
                <ActivityEmbedHost>
                  <ActivityShell />
                </ActivityEmbedHost>
              </ActivityNavProvider>
            </ActivityDataProvider>
          </StreamEndpointProvider>
        </ActivityAuthProvider>
      );
  }
}
