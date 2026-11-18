/**
 * Ordering the boss line-up by what each has paid out this month. Pure, so the
 * rules are tested without a backend (test/fable5-lineup.test.ts).
 */

export type MonthFigures = { loot: number; drops: number; players: number };

/** One form's month figures as the NPC endpoint reports them (or null if the read failed). */
export type FormMonth = {
  month: { loot: { value: number }; drop_count: number; unique_players: number };
} | null;

/**
 * A boss fought in several forms (The Nightmare / Phosani's) is tracked under
 * each form's own id; its figure is their sum. Players are NOT additive (the
 * same people do both), so that takes the larger form.
 */
export function sumForms(parts: FormMonth[]): MonthFigures {
  const total: MonthFigures = { loot: 0, drops: 0, players: 0 };
  for (const part of parts) {
    if (!part) continue;
    total.loot += part.month.loot.value;
    total.drops += part.month.drop_count;
    total.players = Math.max(total.players, part.month.unique_players);
  }
  return total;
}

export type Ranked<T> = { boss: T; month: MonthFigures; rank: number | null };

/**
 * Richest first. Bosses nobody has looted this month keep the catalogue's own
 * order after the ranked ones and carry no rank, so the stage is never empty
 * and never shows a "#12" for a boss with nothing behind it.
 */
export function rankBosses<T>(bosses: T[], figures: MonthFigures[]): Ranked<T>[] {
  return bosses
    .map((boss, i) => ({ boss, month: figures[i] ?? { loot: 0, drops: 0, players: 0 }, i }))
    .sort((a, b) => b.month.loot - a.month.loot || a.i - b.i)
    .map(({ boss, month }, position) => ({ boss, month, rank: month.loot > 0 ? position + 1 : null }));
}

/** "652B", "19.8B", "431M": a figure short enough for a rail chip. */
export function shortGp(value: number): string {
  const [size, unit] = value >= 1e9 ? [1e9, "B"] : value >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const n = value / (size as number);
  return `${n >= 100 ? Math.round(n) : n.toFixed(1)}${unit}`;
}
