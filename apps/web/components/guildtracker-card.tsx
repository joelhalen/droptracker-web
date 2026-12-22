"use client";

import { useEffect, useState, useTransition } from "react";
import {
  GUILDTRACKER_ISSUE_KINDS,
  type GuildTrackerCard,
  type GuildTrackerIssueKind,
} from "@droptracker/api-types";
import { Badge, Button, buttonVariants } from "@/components/ui";
import { LocalTime } from "@/components/local-time";
import { getErrorMessage } from "@/lib/errors";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import {
  fetchGuildTrackerCard,
  resyncGuildTrackerNames,
  setGuildTrackerNamesClan,
} from "@/app/(site)/(admin)/groups/[id]/settings/actions";

/**
 * GuildTracker section of the group settings page (dev-tracker #47 t508):
 * connect link, what is on, the names clan on a shared server, problems the
 * nickname sync ran into, and a re-sync button. The voice time rules below it
 * are ordinary registry fields.
 *
 * Wording rule: describe features only. Nothing here says API, app, key,
 * webhook or developer, and no em-dashes.
 */
const GT_PRIVACY_URL = "https://guildtracker.app/privacy";
const GT_TERMS_URL = "https://guildtracker.app/terms";

export function GuildTrackerPanel({
  groupId,
  initial,
}: {
  groupId: number;
  initial: GuildTrackerCard;
}) {
  const t = useT();
  const [card, setCard] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // While the admin connects it (or changes something) in GuildTracker's tab,
  // keep asking until this side has seen it. Ten minutes at most.
  const [watching, setWatching] = useState(false);
  useEffect(() => {
    if (!watching) return;
    let live = true;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 10 * 60_000) return setWatching(false);
      if (document.hidden) return;
      const next = await fetchGuildTrackerCard(groupId).catch(() => null);
      if (!live || !next?.available) return;
      setCard(next);
      if (next.connected) setWatching(false);
    }, 8000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [watching, groupId]);

  if (!card.available) return null;

  const blurb = t(
    "Keep members' Discord nicknames matched to their accounts and award clan points for voice time.",
  );

  if (!card.guild_id) {
    return (
      <div className="text-sm">
        <p className="text-osrs-parchment-dark/70">{blurb}</p>
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
          {t("Set your clan's Discord server first, then come back here.")}
        </p>
      </div>
    );
  }

  const connectLink = card.connect_url ? (
    <a
      href={card.connect_url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        if (!card.connected) setWatching(true);
      }}
      className={
        card.connected
          ? "text-osrs-gold text-sm underline underline-offset-2"
          : buttonVariants({ variant: "primary", size: "sm" })
      }
    >
      {card.connected ? t("Open GuildTracker") : t("Connect GuildTracker")}
    </a>
  ) : null;

  if (!card.connected) {
    return (
      <div className="text-sm">
        <p className="text-osrs-parchment-dark/70">{blurb}</p>
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
          {card.disconnected_at
            ? t(
                "GuildTracker was disconnected from your Discord server. Connect it again to carry on.",
              )
            : t(
                "GuildTracker is a free Discord bot from the same team. Add it to your Discord server, then press Connect next to The DropTracker.",
              )}
        </p>
        <div className="mt-3">{connectLink}</div>
        {watching && (
          <p className="text-osrs-parchment-dark/70 mt-2 text-xs" role="status">
            {t("Waiting for GuildTracker. This page updates by itself once it's connected.")}
          </p>
        )}
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
          {rich(
            t,
            "By connecting GuildTracker, you accept GuildTracker's <privacy>privacy policy</privacy> and <terms>terms of service</terms>.",
            {
              privacy: (chunks) => (
                <a
                  href={GT_PRIVACY_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  {chunks}
                </a>
              ),
              terms: (chunks) => (
                <a
                  href={GT_TERMS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  {chunks}
                </a>
              ),
            },
          )}
        </p>
      </div>
    );
  }

  const names = card.names;
  const voice = card.voice;
  const namesClan = card.shared_with.find((g) => g.names_clan);
  const issues = card.issues ?? {};
  const issueCount = GUILDTRACKER_ISSUE_KINDS.reduce((n, k) => n + (issues[k]?.length ?? 0), 0);
  const toUnix = (iso: string | null | undefined) =>
    iso ? Math.floor(Date.parse(iso) / 1000) : null;

  function run(
    fn: () => Promise<{ card: GuildTrackerCard; previous_group_name?: string | null }>,
    done: string,
  ) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const res = await fn();
        setCard(res.card);
        setNotice(done);
      } catch (err) {
        setError(getErrorMessage(err, t("That didn't work. Please try again.")));
      }
    });
  }

  function onTakeNames() {
    const other = namesClan?.group_name ?? t("the other clan");
    if (
      !window.confirm(
        t(
          "Set Discord nicknames from this clan's accounts? {clan} stops setting nicknames on this server.",
          { clan: other },
        ),
      )
    )
      return;
    run(
      () => setGuildTrackerNamesClan(groupId),
      t("Done. Nicknames on this server now come from this clan's accounts."),
    );
  }

  function onResync() {
    run(
      () => resyncGuildTrackerNames(groupId),
      t("Re-sync queued. Nicknames update within a few minutes."),
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="green">{t("Connected")}</Badge>
        {card.connected_at && (
          <span className="text-osrs-parchment-dark/60 text-xs">
            {t("since")} <LocalTime unix={toUnix(card.connected_at)} mode="date" />
          </span>
        )}
        <span className="ml-auto">{connectLink}</span>
      </div>
      {card.bot_present === false && (
        <p className="text-osrs-red text-xs">
          {t(
            "GuildTracker is no longer in your Discord server. Add it back to keep things working.",
          )}
        </p>
      )}

      <div>
        <span className="block font-medium">{t("Discord nicknames")}</span>
        <span className="text-osrs-parchment-dark/60 block text-xs">
          {!names?.allowed
            ? t("Turned off in GuildTracker. Allow The DropTracker to set names there to use this.")
            : names.switched_off
              ? t("In-game names are off in GuildTracker, so nicknames are left alone.")
              : names.this_clan
                ? t("Members' nicknames follow their main account in this clan.")
                : t("Nicknames on this server come from {clan}.", {
                    clan: namesClan?.group_name ?? t("another clan"),
                  })}
        </span>
        {names?.allowed && names.switched_off && names.settings_url && (
          <a
            href={names.settings_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-osrs-gold text-xs underline underline-offset-2"
          >
            {t("Turn on nicknames in GuildTracker")}
          </a>
        )}
        {names?.allowed && names.this_clan && !names.switched_off && names.last_full_sync_at && (
          <span className="text-osrs-parchment-dark/50 block text-xs">
            {t("Last full check")} <LocalTime unix={toUnix(names.last_full_sync_at)} />
          </span>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {names?.allowed && !names.this_clan && card.shared_with.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              type="button"
              disabled={pending}
              onClick={onTakeNames}
            >
              {t("Set Discord nicknames from this clan's accounts")}
            </Button>
          )}
          {names?.allowed && names.this_clan && !names.switched_off && (
            <Button
              variant="secondary"
              size="sm"
              type="button"
              disabled={pending || names.resync_pending}
              onClick={onResync}
            >
              {names.resync_pending ? t("Re-sync queued") : t("Re-sync nicknames now")}
            </Button>
          )}
        </div>
      </div>

      <div>
        <span className="block font-medium">{t("Voice time points")}</span>
        <span className="text-osrs-parchment-dark/60 block text-xs">
          {!voice?.allowed
            ? t(
                "Turned off in GuildTracker. Allow The DropTracker to see voice time there to use this.",
              )
            : !voice.points_active
              ? t("Clan points are off for this clan, so voice time isn't awarded.")
              : voice.awarding
                ? t("Members earn clan points for time in voice, using the rules below.")
                : t("Turn on voice time points below to start awarding.")}
        </span>
      </div>

      {issueCount > 0 && (
        <div>
          <span className="block font-medium">{t("Nickname problems")}</span>
          <div className="mt-1 space-y-3">
            {GUILDTRACKER_ISSUE_KINDS.map((kind) => {
              const rows = issues[kind] ?? [];
              if (rows.length === 0) return null;
              return (
                <div key={kind}>
                  <span className="text-osrs-parchment-dark/70 block text-xs">
                    {issueLabel(t, kind)}
                  </span>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {rows.map((r) => (
                      <li key={r.discord_id}>
                        <Badge variant="neutral" size="sm" title={r.discord_id}>
                          {(kind === "unclaimed_name" ? r.detail : r.name) ??
                            t("Discord member {id}", { id: r.discord_id })}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {notice && <p className="text-osrs-green text-sm">{notice}</p>}
      {error && <p className="text-osrs-red text-sm">{error}</p>}
    </div>
  );
}

function issueLabel(t: ReturnType<typeof useT>, kind: GuildTrackerIssueKind): string {
  switch (kind) {
    case "nickname_failed":
      return t(
        "Couldn't change their nickname. Usually their Discord role is above GuildTracker's, or they own the server.",
      );
    case "name_taken":
      return t("Someone else on the server already uses this name.");
    case "member_owned":
      return t("They set their own name in GuildTracker, so it's left as is.");
    case "blocked_name":
      return t("The server's name rules blocked this name.");
    case "unclaimed_name":
      return t("Their Discord name isn't an account claimed on The DropTracker.");
  }
}
