/**
 * Lightning rounds (suggestion #306): what a round does, in words. The
 * scoring rules live in the API (services/event_lightning.py); this only
 * phrases them for the event's kind. Pure: no React.
 */
// i18n-area: events
import type { EventDetail, LightningEffect, LightningRound } from "@droptracker/api-types";
import { isCompetitionKind } from "@/lib/competition";
import type { Translator } from "@/lib/i18n";

type Kind = Pick<EventDetail, "kind" | "competition">;

/** What each multiplier or bonus is called on this kind of event. */
export function effectLabel(effect: LightningEffect, event: Kind, t: Translator): string {
  if (effect === "credit_multiplier") {
    return event.competition?.metric.kind === "skill" ? t("XP counts") : t("Kills and items count");
  }
  if (effect === "points_multiplier") {
    if (event.kind === "loot_rush") return t("Loot is worth");
    if (event.kind === "conquest") return t("Troops count");
    if (event.kind === "board_game") return t("Points and coins are worth");
    return t("Points are worth");
  }
  return event.kind === "board_game" ? t("Coins for the first team") : t("Points for the first team");
}

export function effectLines(
  round: Pick<LightningRound, "credit_multiplier" | "points_multiplier" | "first_points">,
  event: Kind,
  t: Translator,
): string[] {
  const lines: string[] = [];
  for (const effect of ["credit_multiplier", "points_multiplier"] as const) {
    if (round[effect] > 1) lines.push(`${effectLabel(effect, event, t)} ${round[effect]}x`);
  }
  if (round.first_points > 0) {
    lines.push(`${effectLabel("first_points", event, t)}: +${round.first_points.toLocaleString("en-US")}`);
  }
  return lines;
}

/** The one multiplier a SOTW/BOTW round is about, or null when the full form
 * is needed: another kind of event, or a round that already does more. */
export function simpleRaceEffect(
  event: Kind,
  effects: readonly LightningEffect[],
  round?: Pick<LightningRound, "credit_multiplier" | "points_multiplier" | "first_points" | "task_labels" | "targets">,
): "points_multiplier" | "credit_multiplier" | null {
  if (!isCompetitionKind(event.kind)) return null;
  const effect = effects.includes("points_multiplier") ? "points_multiplier" : "credit_multiplier";
  if (!effects.includes(effect)) return null;
  const other = effect === "points_multiplier" ? "credit_multiplier" : "points_multiplier";
  if (round && (round[other] > 1 || round.first_points > 0 || scopeText(round))) return null;
  return effect;
}

/** What a race's multiplier does to an ordinary score, in one line. */
export function raceExample(event: Kind, times: number, t: Translator): string {
  if (event.competition?.ranking.mode === "points") {
    return t("The race's own rules stay the same, bonuses included. Example: 10 points become {n}.", {
      n: 10 * times,
    });
  }
  return event.competition?.metric.kind === "skill"
    ? t("Example: 1,000 XP counts as {n}.", { n: (1000 * times).toLocaleString("en-US") })
    : t("Example: 1 kill counts as {n}.", { n: times });
}

/** What the round is about: its tasks and bosses/items, or null for everything. */
export function scopeText(round: Pick<LightningRound, "task_labels" | "targets">): string | null {
  const names = [...round.task_labels, ...round.targets.map((x) => x.name)];
  return names.length ? names.join(", ") : null;
}

/** The round's phase by the viewer's clock, so a page left open stays right. */
export function phaseAt(round: Pick<LightningRound, "starts_at" | "ends_at">, nowSec: number) {
  if (nowSec < round.starts_at) return "upcoming" as const;
  return nowSec < round.ends_at ? ("active" as const) : ("ended" as const);
}
