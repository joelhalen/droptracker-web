/**
 * Clan-point awards (web114a) — pure display helpers shared by the manager
 * tab, the setup wizard, the public event card and the Activity. The rules
 * themselves live server-side (services/event_point_awards.py); these only
 * describe a config and its outcome in words, so every surface says the same
 * thing about the same payout.
 */
import type {
  EventClanPointsConfig,
  EventClanPointsScope,
  EventPointStatus,
} from "@droptracker/api-types";
import { msg, type Translator } from "@/lib/i18n";
import { makeTranslator } from "@/lib/i18n/core";
// i18n-area: events

/** English fallback for the helpers below that take an optional translator. */
const EN = makeTranslator("en", null);

const ORDINAL_TH = msg("{n}th");
const ORDINAL_SUFFIX: Record<number, string> = { 1: msg("{n}st"), 2: msg("{n}nd"), 3: msg("{n}rd") };

/** "1st", "12th", "23rd" — Dutch "1e", "12e", "23e" through `t`. */
export function ordinal(n: number, t: Translator = EN): string {
  // Also used point-free (`.map(ordinal)`), where the second argument is an index.
  if (typeof t !== "function") t = EN;
  const mod100 = n % 100;
  if (mod100 >= 10 && mod100 <= 20) return t(ORDINAL_TH, { n });
  return t(ORDINAL_SUFFIX[n % 10] ?? ORDINAL_TH, { n });
}

const MEDALS = ["\u{1F947}", "\u{1F948}", "\u{1F949}"];

/** 🥇/🥈/🥉 for the podium, "4th" etc. after. */
export function placeBadge(place: number, t: Translator = EN): string {
  return place >= 1 && place <= 3 ? MEDALS[place - 1]! : ordinal(place, t);
}

/** Trailing zero places pay nothing and are dropped (the backend trims them
 * too), so the editor and the stored config agree. */
export function trimPlacement(amounts: number[]): number[] {
  const out = amounts.map((a) => (Number.isFinite(a) && a > 0 ? Math.floor(a) : 0));
  while (out.length && out[out.length - 1] === 0) out.pop();
  return out;
}

/** Whether an enabled config could pay a single point. */
export function paysAnything(config: EventClanPointsConfig): boolean {
  const p = config.participation;
  return (
    config.enabled &&
    (config.placement.some((a) => a > 0) ||
      p.per_hour > 0 ||
      p.flat > 0 ||
      (p.per_gained > 0 && p.gained_step > 0))
  );
}

/** What a SOTW/BOTW race gains: XP on a Skill of the Week, KC on a Boss of
 * the Week. */
export function gainUnit(kind: string | null | undefined): "XP" | "KC" {
  return kind === "sotw" ? "XP" : "KC";
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** "1st +100 · 2nd +50 · 3rd +25" — the placement offer, or null. */
export function placementSummary(config: EventClanPointsConfig, t: Translator = EN): string | null {
  const parts = config.placement
    .map((amount, i) => (amount > 0 ? `${ordinal(i + 1, t)} +${fmt(amount)}` : null))
    .filter((x): x is string => x != null);
  return parts.length ? parts.join(" · ") : null;
}

/** The participation offer in one line, or null when it pays nothing.
 * `ehe` false = SOTW/BOTW, priced from the race gain (`unit`: XP or KC)
 * instead of EHE hours. */
export function participationSummary(
  config: EventClanPointsConfig,
  { ehe = true, unit = "XP" }: { ehe?: boolean; unit?: string } = {},
  t: Translator = EN,
): string | null {
  const p = config.participation;
  const perHour = ehe && p.per_hour > 0;
  const perGain = !ehe && p.per_gained > 0 && p.gained_step > 0;
  const rated = perHour || perGain;
  if (!rated && p.flat <= 0) return null;
  const parts: string[] = [];
  if (perHour) parts.push(t("{n} per EHE hour", { n: p.per_hour.toLocaleString("en-US") }));
  if (perGain)
    parts.push(t("{n} per {step} {unit}", { n: fmt(p.per_gained), step: fmt(p.gained_step), unit }));
  if (p.flat > 0)
    parts.push(
      rated
        ? t("+{n} for taking part", { n: fmt(p.flat) })
        : t("{n} for taking part", { n: fmt(p.flat) }),
    );
  const conditions: string[] = [];
  if (ehe && p.min_hours > 0) conditions.push(t("min {n}h", { n: p.min_hours.toLocaleString("en-US") }));
  if (!ehe && p.min_gained > 0) conditions.push(t("min {n} {unit}", { n: fmt(p.min_gained), unit }));
  if (p.max > 0) conditions.push(t("max {n}", { n: fmt(p.max) }));
  return parts.join(" ") + (conditions.length ? ` (${conditions.join(", ")})` : "");
}

/** What the payout's state means, for the manager's status line. */
export function statusText(
  scope: Pick<EventClanPointsScope, "status" | "config">,
  eventStatus: string,
  t: Translator = EN,
): string {
  const status: EventPointStatus = scope.status;
  const review = scope.config.award_mode === "review";
  if (status === "awarded") return t("Awarded");
  if (status === "revoked") return t("Revoked — nothing is paid until you award again");
  if (status === "deferred") return t("Waiting to price EHE — retrying automatically");
  if (eventStatus !== "past") {
    return review
      ? t("You'll review and award once the event ends")
      : t("Awarded automatically when the event ends");
  }
  return review ? t("Ready for your review") : t("Not awarded yet");
}

/** A payout the public should see: offered, or already paid. */
export function isPublicScope(scope: EventClanPointsScope): boolean {
  return scope.status === "awarded" || paysAnything(scope.config);
}
