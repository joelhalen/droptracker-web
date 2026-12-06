/**
 * Stat-tile hints for a player profile, shared by the site page and the
 * Discord Activity so the two read the same figures the same way.
 */
// i18n-area: players
import type { Translator } from "@/lib/i18n";

/**
 * "Top 3%" style hint for the global-rank tile; only when meaningfully high.
 * @param t Translator; English (byte-identical) without it.
 */
export function percentileHint(rank?: number, ranked?: number, t?: Translator): string | undefined {
  if (!rank || !ranked || ranked < 100) return undefined;
  const pct = (rank / ranked) * 100;
  if (pct > 50) return undefined;
  const display = pct < 1 ? Math.max(0.1, Math.round(pct * 10) / 10) : Math.ceil(pct);
  if (t) return t("Top {percent}% of {count} players", { percent: display, count: ranked.toLocaleString() });
  return `Top ${display}% of ${ranked.toLocaleString()} players`;
}

/**
 * Month-over-month movement for the loot tile.
 * @param t Translator; English (byte-identical) without it.
 */
export function momDelta(
  current?: number,
  previous?: number,
  t?: Translator,
): { text: string; up: boolean } | undefined {
  if (current == null || previous == null || previous <= 0) return undefined;
  const change = ((current - previous) / previous) * 100;
  if (!Number.isFinite(change) || Math.abs(change) < 1) return undefined;
  const rounded = Math.round(Math.abs(change));
  const sign = change > 0 ? "+" : "−";
  if (t) return { text: t("{sign}{percent}% vs last month", { sign, percent: rounded }), up: change > 0 };
  return { text: `${sign}${rounded}% vs last month`, up: change > 0 };
}
