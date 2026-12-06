"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { EventDetail } from "@droptracker/api-types";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Button } from "@/components/ui";
import {
  joinEvent as joinEventAction,
  leaveEvent as leaveEventAction,
} from "@/app/(site)/(public)/events/[id]/actions";
import { rich, type RichTags } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";

type LinkedPlayer = { id: number; name: string };

/** Rich-text tags for "<name> is on <team>" lines: the name in gold, the rest dimmed. */
const DIM: RichTags = {
  n: (c) => <span className="text-osrs-gold-bright">{c}</span>,
  d: (c) => <span className="text-osrs-parchment-dark/60">{c}</span>,
};

type JoinFn = (
  eventId: number,
  input: { player_id: number; team_id?: number; join_code?: string },
) => Promise<unknown>;
type LeaveFn = (eventId: number, playerId: number) => Promise<unknown>;

/**
 * Public join panel (Task 16): lets a signed-in user put one of their linked
 * players on a team, per the event's formation mode (events-prd.md D4).
 * Clan-vs-clan events constrain team selection to the viewer's own clan(s).
 */
export function EventJoinPanel({
  event,
  players,
  viewerGroupIds = [],
  join = joinEventAction,
  leave = leaveEventAction,
  onChanged,
}: {
  event: EventDetail;
  players: LinkedPlayer[] | null;
  /** Group ids the signed-in viewer belongs to (from GET /me). */
  viewerGroupIds?: number[];
  /** Transport overrides — the Discord Activity injects bearer-token BFF
   * calls here; the site keeps the cookie-based server actions. */
  join?: JoinFn;
  leave?: LeaveFn;
  /** Called after a successful join/leave; defaults to router.refresh(). */
  onChanged?: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const isClanVsClan = event.mode === "clan_vs_clan";
  const viewerGids = useMemo(() => new Set(viewerGroupIds), [viewerGroupIds]);

  /** Teams the viewer may join on clan-vs-clan events (their clan's teams only). */
  const eligibleTeams = useMemo(() => {
    if (!isClanVsClan) return event.teams;
    return event.teams.filter((tm) => tm.group_id != null && viewerGids.has(tm.group_id));
  }, [event.teams, isClanVsClan, viewerGids]);

  // Which of the viewer's players are already on a team (derived from the
  // public roster; the API's viewer block agrees but isn't cached with ISR).
  const memberships = useMemo(() => {
    const mine = new Map<number, { teamId: number; teamName: string }>();
    for (const team of event.teams) {
      for (const m of team.members ?? []) {
        if (players?.some((p) => p.id === m.player_id)) {
          mine.set(m.player_id, { teamId: team.id, teamName: team.name });
        }
      }
    }
    return mine;
  }, [event.teams, players]);

  // Sign-up-pool opt-ins that aren't on a team yet (signup_pool mode).
  const pooledIds = useMemo(
    () => new Set(event.viewer?.signed_up_player_ids ?? []),
    [event.viewer],
  );

  const freePlayers = (players ?? []).filter(
    (p) => !memberships.has(p.id) && !pooledIds.has(p.id),
  );

  const [playerChoice, setPlayerChoice] = useState<number | "">("");
  const [teamId, setTeamId] = useState<number | "">(eligibleTeams[0]?.id ?? "");
  const [joinCode, setJoinCode] = useState("");
  // The roster refreshes under us after joins/leaves; fall back to the first
  // still-free player when the chosen one is no longer available.
  const playerId = freePlayers.some((p) => p.id === playerChoice)
    ? playerChoice
    : (freePlayers[0]?.id ?? "");

  if (event.status === "past") return null;

  const selfJoin = event.formation_mode === "self_join";
  const autoAssign = event.formation_mode === "auto_assign";
  const pool = event.formation_mode === "signup_pool";
  // Free-for-all: joining makes the player a team of their own.
  const solo = event.formation_mode === "solo";
  const selfSignupMode = selfJoin || autoAssign || pool || solo;
  // web70a: the API is the authority on the window — it refuses joins on this
  // same answer, and the Discord sign-up post drops its button at the same
  // moment. Defaults open for payloads predating the field.
  const signupsOpen = event.signups_open ?? true;
  const canSelfSignup = selfSignupMode && signupsOpen;
  // The new sign-up surfaces (the pool, and clan-vs-clan) enter one account per
  // person; legacy standard self_join/auto_assign keep multi-account behavior.
  const oneAccount = pool || solo || isClanVsClan;
  const hasEntry = memberships.size > 0 || pooledIds.size > 0;

  if (!selfSignupMode && memberships.size === 0) {
    return (
      <p className="text-osrs-parchment-dark/60 text-sm">
        {t("Teams for this event are assigned by the event admins.")}
      </p>
    );
  }

  // The window shut (normally at the start) and the viewer never entered.
  if (!signupsOpen && memberships.size === 0 && pooledIds.size === 0) {
    return (
      <p className="text-osrs-parchment-dark/60 text-sm">
        {t("Sign-ups closed when this event began. Ask an event admin if you still want in.")}
      </p>
    );
  }

  if (!players) {
    return (
      <p className="text-osrs-parchment-dark/70 text-sm">
        {rich(t, "<a>Sign in</a> to join this event.", {
          a: (c) => (
            <Link
              href={`/api/auth/login?redirect=${encodeURIComponent(`/events/${event.id}`)}`}
              className="text-osrs-gold-bright hover:underline"
            >
              {c}
            </Link>
          ),
        })}
      </p>
    );
  }

  if (players.length === 0) {
    return (
      <p className="text-osrs-parchment-dark/60 text-sm">
        {t("Link an OSRS account to your profile to join this event.")}
      </p>
    );
  }

  const onJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (playerId === "") return;
    setError(null);
    startTransition(async () => {
      try {
        await join(event.id, {
          player_id: playerId,
          ...(selfJoin && teamId !== "" ? { team_id: teamId } : {}),
          ...(event.join_requires_code && joinCode ? { join_code: joinCode } : {}),
        });
        if (onChanged) onChanged();
        else router.refresh();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't join the event. Please try again.")));
      }
    });
  };

  const onLeave = (pid: number) => {
    setError(null);
    startTransition(async () => {
      try {
        await leave(event.id, pid);
        if (onChanged) onChanged();
        else router.refresh();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't leave the event. Please try again.")));
      }
    });
  };

  const clanRecruiting =
    isClanVsClan &&
    (selfJoin || autoAssign) &&
    memberships.size === 0 &&
    eligibleTeams.length > 0;

  const noEligibleTeams =
    isClanVsClan &&
    (selfJoin || autoAssign) &&
    memberships.size === 0 &&
    freePlayers.length > 0 &&
    eligibleTeams.length === 0;

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}

      {clanRecruiting && (
        <p className="text-osrs-gold-bright/90 text-sm">
          {t("Your clan is recruiting for this event — opt in below to join your clan's team.")}
        </p>
      )}

      {noEligibleTeams && (
        <p className="text-osrs-parchment-dark/60 text-sm">
          {t("None of your clans have a team on this event yet. Ask an event admin to create one for your clan.")}
        </p>
      )}

      {[...memberships.entries()].map(([pid, m]) => {
        const player = players.find((p) => p.id === pid);
        return (
          <div
            key={pid}
            className="border-osrs-bronze/20 flex items-center justify-between rounded border px-3 py-2 text-sm"
          >
            <span>
              {solo
                ? rich(t, "<n>{name}</n><d> is entered — competing on their own</d>", DIM, {
                    name: player?.name ?? t("Player {id}", { id: pid }),
                  })
                : rich(t, "<n>{name}</n><d> is on {team}</d>", DIM, {
                    name: player?.name ?? t("Player {id}", { id: pid }),
                    team: m.teamName,
                  })}
            </span>
            <button
              onClick={() => onLeave(pid)}
              disabled={pending}
              className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
            >
              {t("Leave")}
            </button>
          </div>
        );
      })}

      {/* Pool opt-ins awaiting team assignment (signup_pool). */}
      {[...pooledIds].map((pid) => {
        const player = players.find((p) => p.id === pid);
        return (
          <div
            key={`pool-${pid}`}
            className="border-osrs-bronze/20 flex items-center justify-between rounded border px-3 py-2 text-sm"
          >
            <span>
              {rich(t, "<n>{name}</n><d> is in the sign-up pool — teams are assigned later.</d>", DIM, {
                name: player?.name ?? t("Player {id}", { id: pid }),
              })}
            </span>
            <button
              onClick={() => onLeave(pid)}
              disabled={pending}
              className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
            >
              {t("Withdraw")}
            </button>
          </div>
        );
      })}

      {oneAccount && hasEntry && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t("One account per person takes part — you're in!")}
        </p>
      )}

      {canSelfSignup &&
        (!oneAccount || !hasEntry) &&
        freePlayers.length > 0 &&
        (pool || solo || eligibleTeams.length > 0) && (
        <form onSubmit={onJoin} className="space-y-2">
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {oneAccount
                ? rich(t, "Enter with <b>one account</b>", { b: (c) => <strong>{c}</strong> })
                : t("Enter with an account")}
            </span>
            <select
              value={playerId}
              onChange={(e) => setPlayerChoice(e.target.value ? Number(e.target.value) : "")}
              className={`${field} w-full`}
            >
              {freePlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {oneAccount && (
              <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
                {t("You take part with a single account — choose which one.")}
              </span>
            )}
          </label>

          {selfJoin && eligibleTeams.length > 1 && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Team")}</span>
              <select
                value={teamId}
                onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : "")}
                className={`${field} w-full`}
              >
                {eligibleTeams.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {t("{team} ({count} players)", { team: tm.name, count: tm.member_count })}
                  </option>
                ))}
              </select>
            </label>
          )}

          {autoAssign && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {isClanVsClan
                ? t("You'll be placed on your clan's smallest team automatically.")
                : t("You'll be placed on the smallest team automatically.")}
            </p>
          )}

          {solo && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t("It's a free-for-all — you compete on your own, ranked against every other player.")}
            </p>
          )}

          {pool && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t("You'll join the sign-up pool. Admins build the teams once sign-ups close — keep an eye on this page.")}
            </p>
          )}

          {event.join_requires_code && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Join code")}</span>
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder={t("Code from your event admin")}
                className={`${field} w-full`}
              />
            </label>
          )}

          <Button
            type="submit"
            variant="secondary"
            disabled={pending || playerId === "" || (event.join_requires_code && !joinCode.trim())}
            className="w-full"
          >
            {pending ? t("Signing up…") : t("Sign up!")}
          </Button>
        </form>
      )}
    </div>
  );
}
