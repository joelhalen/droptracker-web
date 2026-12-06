import type { Recap } from "@droptracker/api-types";
import { msg, type Translator } from "@/lib/i18n";

// i18n-area: groups

/**
 * The rank plaque on a recap card.
 *
 * A clan card shows its clan rank. A player card shows the global rank, unless
 * the player is an ironman whose mode the plugin has synced: then the plaque
 * ranks them among their own mode (suggestion #268) and the global placing
 * moves into the line underneath. An HCIM measures themselves against other
 * hardcores, not against mains with a GE.
 */

export type RankPlaque = { label: string; value: string; hint?: string };

type Rank = NonNullable<Recap["rank"]>;

/** Ordinal suffix, so "34th of 223" reads naturally rather than "34 / 223". */
export function ordinal(n: number, t?: Translator): string {
  const rem100 = n % 100;
  if (t) {
    // Whole keys per English suffix, so a language with one suffix ("34e") maps them all.
    if (rem100 >= 11 && rem100 <= 13) return t("{n}th", { n });
    const d = n % 10;
    if (d === 1) return t("{n}st", { n });
    if (d === 2) return t("{n}nd", { n });
    if (d === 3) return t("{n}rd", { n });
    return t("{n}th", { n });
  }
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  const suffix = ["th", "st", "nd", "rd"][n % 10] ?? "th";
  return `${n}${suffix}`;
}

/** The abbreviations players use for themselves; a plaque label is short. */
const MODE_SHORT: Record<string, { label: string; plural: string; of: string }> = {
  ironman: { label: "Ironman", plural: "ironmen", of: msg("of {n} ironmen") },
  hardcore_ironman: { label: "HCIM", plural: "hardcores", of: msg("of {n} hardcores") },
  ultimate_ironman: { label: "UIM", plural: "ultimates", of: msg("of {n} ultimates") },
  group_ironman: { label: "GIM", plural: "group irons", of: msg("of {n} group irons") },
  hardcore_group_ironman: { label: "HCGIM", plural: "hardcore groups", of: msg("of {n} hardcore groups") },
  unranked_group_ironman: { label: "UGIM", plural: "unranked groups", of: msg("of {n} unranked groups") },
};

function modeShort(mode: string | null | undefined) {
  if (!mode || !Object.prototype.hasOwnProperty.call(MODE_SHORT, mode)) return null;
  return MODE_SHORT[mode] ?? null;
}

/**
 * The line under a rank figure.
 *
 * A bare "of 4,812 tracked" is the weakest thing that space can say. On a player
 * card the same two numbers make a percentile, which is the most shareable line
 * on the poster, and last month's placing turns a static number into a
 * trajectory. Both placings are stated rather than differenced: the board grows
 * every month, so "up 40 places" can be false for a player who never moved.
 */
export function rankHint(rank: Rank, isGroup: boolean, t?: Translator): string | undefined {
  const parts: string[] = [];
  // Percentile only where it flatters honestly: on a small board "top 45%" is
  // noise, and the backend rounds to a tenth so tiny boards read as 12.5%.
  if (!isGroup && rank.percentile != null && rank.of && rank.of >= 100 && rank.percentile <= 50) {
    parts.push(t ? t("Top {pct}%", { pct: rank.percentile }) : `Top ${rank.percentile}%`);
  } else if (rank.of) {
    const n = rank.of.toLocaleString();
    parts.push(t ? t("of {n} tracked", { n }) : `of ${n} tracked`);
  }
  if (!isGroup && rank.previous_position) {
    const was = ordinal(rank.previous_position, t);
    parts.push(t ? t("was {rank}", { rank: was }) : `was ${was}`);
  }
  return parts.length > 0 ? parts.join("  ·  ") : undefined;
}

function modeRankHint(rank: Rank, mode: { plural: string; of: string }, t?: Translator): string | undefined {
  const parts: string[] = [];
  const of = rank.mode_of;
  const pct = rank.mode_percentile;
  // Same honesty rule as the global line: a percentile only on a board big
  // enough for it to mean something, else the board size.
  if (pct != null && of && of >= 100 && pct <= 50) {
    parts.push(t ? t("Top {pct}%", { pct }) : `Top ${pct}%`);
  } else if (of) {
    parts.push(t ? t(mode.of, { n: of.toLocaleString() }) : `of ${of.toLocaleString()} ${mode.plural}`);
  }
  if (rank.mode_previous_position) {
    const was = ordinal(rank.mode_previous_position, t);
    parts.push(t ? t("was {rank}", { rank: was }) : `was ${was}`);
  }
  if (rank.position) {
    const overall = ordinal(rank.position, t);
    parts.push(t ? t("{rank} overall", { rank: overall }) : `${overall} overall`);
  }
  return parts.length > 0 ? parts.join("  ·  ") : undefined;
}

/** The plaque to show, or null when the card has no rank to state. */
export function rankPlaque(rank: Recap["rank"], isGroup: boolean, t?: Translator): RankPlaque | null {
  if (!rank) return null;
  if (!isGroup && rank.mode_position) {
    const mode = modeShort(rank.account_type);
    if (mode) {
      return {
        label: t ? t("{mode} rank", { mode: mode.label }) : `${mode.label} rank`,
        value: ordinal(rank.mode_position, t),
        hint: modeRankHint(rank, mode, t),
      };
    }
  }
  if (!rank.position) return null;
  return {
    label: t ? (isGroup ? t("Clan rank") : t("Global rank")) : isGroup ? "Clan rank" : "Global rank",
    value: ordinal(rank.position, t),
    hint: rankHint(rank, isGroup, t),
  };
}
