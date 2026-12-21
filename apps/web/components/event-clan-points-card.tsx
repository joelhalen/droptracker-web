"use client";

/**
 * Clan-point awards (web114a) — the public card: what an event offers in clan
 * points, and once paid, who got what. Shared by the event page and the
 * Discord Activity, so it holds no links, hooks or server actions — a native
 * <details> carries the "show everyone" expansion, which works in both.
 *
 * On an event that keeps EHE to its organisers the API already withholds
 * per-player participation (it is the hours with a multiplier on it); this
 * renders whatever it is given.
 */
import type {
  EventClanPoints,
  EventClanPointsRow,
  EventClanPointsScope,
} from "@droptracker/api-types";
import { Card } from "@/components/ui";
import { LocalTime } from "@/components/local-time";
import {
  isPublicScope,
  participationSummary,
  placeBadge,
  placementSummary,
} from "@/lib/clan-points";
import { useT } from "@/lib/i18n/areas/events";
import { rich } from "@/lib/i18n";

const ROW_PREVIEW = 8;
const fmt = (n: number) => n.toLocaleString("en-US");

function RecipientRows({ rows }: { rows: EventClanPointsRow[] }) {
  const t = useT();
  return (
    <ul className="divide-osrs-bronze/15 divide-y text-sm">
      {rows.map((r, i) => (
        <li key={`${r.player_id ?? "h"}-${i}`} className="flex items-center justify-between gap-3 py-1.5">
          <span className="min-w-0 truncate">
            {r.place ? (
              <span className="mr-1.5" aria-label={t("place {place}", { place: r.place })}>
                {placeBadge(r.place, t)}
              </span>
            ) : null}
            <span className="text-osrs-parchment">{r.player_name ?? t("Unknown")}</span>
            {r.team_name && (
              <span className="text-osrs-parchment-dark/50 ml-1.5 text-xs">{r.team_name}</span>
            )}
          </span>
          <span className="text-osrs-gold-bright shrink-0 font-semibold tabular-nums">
            +{fmt(r.total)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ScopeBlock({
  scope,
  competition,
  unit,
  eventStatus,
  showClan,
}: {
  scope: EventClanPointsScope;
  competition: boolean;
  unit: string;
  eventStatus: string;
  showClan: boolean;
}) {
  const t = useT();
  const offerPlacement = placementSummary(scope.config, t);
  const offerParticipation = participationSummary(scope.config, { ehe: !competition, unit }, t);
  const awarded = scope.status === "awarded" ? scope.awarded : null;
  const clan = scope.group_name ?? t("the clan");

  return (
    <Card className="space-y-3">
      {showClan && (
        <p className="text-osrs-parchment-dark/60 text-xs font-semibold uppercase tracking-wide">
          {clan}
        </p>
      )}
      {awarded ? (
        <>
          <div>
            <p className="text-osrs-gold-bright text-lg font-bold tabular-nums">
              {t("{points} clan points", { points: fmt(awarded.total_points) })}
            </p>
            <p className="text-osrs-parchment-dark/60 text-xs">
              {awarded.players === 1
                ? t("paid to {count} member of {clan}", { count: fmt(awarded.players), clan: scope.group_name ?? t("the clan") })
                : t("paid to {count} members of {clan}", { count: fmt(awarded.players), clan: scope.group_name ?? t("the clan") })}
              {scope.awarded_at != null && (
                <>
                  {" · "}
                  <LocalTime unix={scope.awarded_at} mode="date" />
                </>
              )}
            </p>
          </div>
          {awarded.participation_points > 0 && (
            <p className="text-osrs-parchment-dark/80 text-sm">
              {awarded.participation_players === 1
                ? rich(t, "Participation: <b>+{points}</b> across {count} member", { b: (c) => <span className="text-osrs-gold">{c}</span> }, { points: fmt(awarded.participation_points), count: fmt(awarded.participation_players) })
                : rich(t, "Participation: <b>+{points}</b> across {count} members", { b: (c) => <span className="text-osrs-gold">{c}</span> }, { points: fmt(awarded.participation_points), count: fmt(awarded.participation_players) })}
            </p>
          )}
          {awarded.rows.length > 0 && (
            <>
              <RecipientRows rows={awarded.rows.slice(0, ROW_PREVIEW)} />
              {awarded.rows.length > ROW_PREVIEW && (
                <details>
                  <summary className="text-osrs-gold-bright cursor-pointer text-xs hover:underline">
                    {t("Show all {count}", { count: fmt(awarded.rows.length) })}
                  </summary>
                  <RecipientRows rows={awarded.rows.slice(ROW_PREVIEW)} />
                </details>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <p className="text-osrs-parchment-dark/60 text-xs font-semibold uppercase tracking-wide">
            {t("Up for grabs")}
          </p>
          {offerPlacement && (
            <div className="flex flex-wrap gap-1.5">
              {scope.config.placement.map((amount, i) =>
                amount > 0 ? (
                  <span
                    key={i}
                    className="bg-osrs-surface-2/70 rounded-full px-2.5 py-1 text-sm tabular-nums"
                  >
                    {placeBadge(i + 1, t)} <span className="text-osrs-gold-bright font-semibold">+{fmt(amount)}</span>
                    {competition ? "" : ` ${t("each")}`}
                  </span>
                ) : null,
              )}
            </div>
          )}
          {offerParticipation && (
            <p className="text-osrs-parchment-dark/80 text-sm">
              {rich(t, "Participation: <b>{summary}</b>", {
                b: (c) => <span className="text-osrs-gold">{c}</span>,
              }, { summary: offerParticipation })}
            </p>
          )}
          <p className="text-osrs-parchment-dark/50 text-xs">
            {eventStatus === "past"
              ? t("Paid in {clan}'s clan points to members who take part — the organisers are finalising the results.", { clan })
              : scope.config.award_mode === "review"
                ? t("Paid in {clan}'s clan points to members who take part, once the organisers confirm the results.", { clan })
                : t("Paid in {clan}'s clan points to members who take part, as soon as the event ends.", { clan })}
          </p>
        </>
      )}
    </Card>
  );
}

/** Renders nothing when no clan offers or has paid anything. */
export function EventClanPointsCard({
  data,
  competition = false,
  unit = "XP",
  heading = true,
}: {
  data: EventClanPoints | null | undefined;
  competition?: boolean;
  /** What the race gains (XP / KC) on SOTW/BOTW; see gainUnit(). */
  unit?: string;
  heading?: boolean;
}) {
  const t = useT();
  const scopes = (data?.scopes ?? []).filter(isPublicScope);
  if (!data || scopes.length === 0) return null;
  return (
    <div>
      {heading && (
        <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
          {"\u{1FA99}"} {t("Clan points")}
        </h2>
      )}
      <div className="space-y-3">
        {scopes.map((scope) => (
          <ScopeBlock
            key={scope.group_id}
            scope={scope}
            competition={competition}
            unit={unit}
            eventStatus={data.status}
            showClan={scopes.length > 1}
          />
        ))}
      </div>
    </div>
  );
}
