"use client";

/** "How points work" card for a SOTW/BOTW event page (web105a): the ranking
 * rule in one line, then every bonus rule exactly as Discord words it —
 * scoring must never be a surprise. Server component (pure props). */

import type { EventCompetitionBoard } from "@droptracker/api-types";
import { rich, type RichTags } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import {
  bonusRuleIcon,
  bonusRuleSentence,
  isTeamRace,
  metricSummary,
  partySummary,
  rateSentence,
} from "@/lib/competition";

export function CompetitionBonusRulesCard({
  board,
  openLink,
  wide = false,
}: {
  board: EventCompetitionBoard;
  /** Site event page: the card spans a wide column, so the rules flow in
   * two columns instead of one tall list. */
  wide?: boolean;
  /** Discord Activity: opens WiseOldMan through the SDK (a `target="_blank"`
   * link does nothing inside the iframe). Site: unset. */
  openLink?: (url: string) => void;
}) {
  const t = useT();
  const { competition, totals } = board;
  const metricKind = competition.metric.kind;
  const summary = metricSummary(competition, t);
  const party = partySummary(competition.party, t);
  const pointsMode = competition.ranking.mode === "points";
  const teams = isTeamRace(competition);
  const unit = metricKind === "skill" ? "XP" : "KC";
  const womLink: RichTags = {
    a: (c) =>
      openLink ? (
        <button
          type="button"
          onClick={() => openLink(competition.wom!.url)}
          className="text-osrs-gold-bright hover:underline"
        >
          {c}
        </button>
      ) : (
        <a
          href={competition.wom?.url}
          target="_blank"
          rel="noreferrer"
          className="text-osrs-gold-bright hover:underline"
        >
          {c}
        </a>
      ),
  };

  return (
    <div className="border-osrs-bronze/30 bg-osrs-brown-dark/30 space-y-2.5 rounded border p-3 text-sm">
      <h3 className="text-osrs-gold font-semibold">{t("How the race is scored")}</h3>
      {summary && <p className="text-osrs-parchment">{summary}</p>}
      {party && (
        <p className="text-osrs-parchment text-xs">
          <span aria-hidden>👥 </span>
          {t(
            "{party} Kills are counted from the DropTracker plugin, which sees who you were with.",
            { party },
          )}
        </p>
      )}
      {teams && (
        <p className="text-osrs-parchment-dark/70 text-xs">
          {competition.team_scoring === "average"
            ? t(
                "A team scores its members' total divided by everyone who has been on the team. Players still rank individually below the teams.",
              )
            : t(
                "A team scores everything its members gain. Players still rank individually below the teams.",
              )}
        </p>
      )}
      <p className="text-osrs-parchment-dark/70 text-xs">
        {pointsMode
          ? t("{rate}; bonus points stack on top for one combined ranking.", {
              rate: rateSentence(competition.ranking.gained_per_point, metricKind, t),
            })
          : competition.bonus_rules.length
            ? t(
                "Ranked by raw {unit} gained. Bonus points show in their own column and never change the order.",
                { unit },
              )
            : t("Ranked by raw {unit} gained.", { unit })}
      </p>
      {competition.bonus_rules.length > 0 && (
        <ul className={wide ? "grid gap-x-6 gap-y-1.5 sm:grid-cols-2" : "space-y-1.5"}>
          {competition.bonus_rules.map((r) => (
            <li key={r.id} className="flex items-start gap-2 text-xs">
              <span aria-hidden className="mt-px">
                {bonusRuleIcon(r.type)}
              </span>
              <span className="text-osrs-parchment-dark/85">
                {bonusRuleSentence(r, { mates: competition.party?.mates }, t)}
                {/* What "the listed drops" actually are. A player shouldn't
                    have to guess what they're racing for. */}
                {r.drops && r.item_points?.length ? (
                  <span className="text-osrs-parchment-dark/55 block">
                    {r.item_points.map((i) => `${i.name} ${i.points.toLocaleString("en-US")}`).join(", ")}
                    {r.item_count && r.item_count > r.item_points.length
                      ? ` ${t("(+{count} more)", { count: r.item_count - r.item_points.length })}`
                      : ""}
                  </span>
                ) : r.items_preview?.length ? (
                  <span className="text-osrs-parchment-dark/55 block">
                    {r.items_preview.join(", ")}
                    {r.item_count && r.item_count > r.items_preview.length
                      ? ` ${t("(+{count} more)", { count: r.item_count - r.items_preview.length })}`
                      : ""}
                  </span>
                ) : null}
                {r.task_kind === "ca_target" && r.item_count ? (
                  <span className="text-osrs-parchment-dark/55 block">
                    {t.plural(
                      r.item_count,
                      "{count} qualifying achievement",
                      "{count} qualifying achievements",
                    )}
                    {r.tiers?.length
                      ? ` · ${t("{tiers} tier", { tiers: r.tiers.join(", ") })}`
                      : ""}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {competition.bonus_rules.length > 0 && totals.bonus_points > 0 && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t("{points} bonus points awarded so far.", {
            points: totals.bonus_points.toLocaleString("en-US"),
          })}
        </p>
      )}
      {competition.wom && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          {competition.source_mode === "created"
            ? rich(t, "Also live on <a>WiseOldMan ↗</a>", womLink)
            : rich(t, "Mirrors <a>WiseOldMan ↗</a>", womLink)}
          {competition.wom.sync_error
            ? t(". Sync problem: {error}", { error: competition.wom.sync_error })
            : competition.wom.synced_at
              ? t(". Synced {time}", {
                  time: new Date(competition.wom.synced_at * 1000).toLocaleTimeString(),
                })
              : ""}
        </p>
      )}
    </div>
  );
}
