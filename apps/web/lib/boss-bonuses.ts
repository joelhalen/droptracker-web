/** Boss of the Week helpers built on GET /events/meta/boss-bonuses: which
 * bonuses fit the raced bosses, the game's own times for them, and a ready-made
 * set of bonuses to start from. Pure: no React. */
// i18n-area: events
import type { BossBonuses, EventCompetitionInput } from "@droptracker/api-types";
import { bossDisplayName, formatTimeMs } from "@/lib/competition";
import { emptyDropBonus, ruleFromDraft, type BonusRuleInput } from "@/lib/drop-bonus";
import type { Translator } from "@/lib/i18n";

/** The Combat Achievement times worth offering for one boss: "Master 1:15",
 * or "Trio, Master 16:30" where the game splits them by team size. */
export function timeOptions(
  facts: BossBonuses | null,
  npc: string | undefined,
  t: Translator,
): { ms: number; label: string }[] {
  const seen = new Set<number>();
  return (facts?.times ?? [])
    .filter((x) => x.npc.toLowerCase() === (npc ?? "").toLowerCase())
    .filter((x) => !seen.has(x.ms) && Boolean(seen.add(x.ms)))
    .map((x) => ({
      ms: x.ms,
      label: x.team
        ? t("{team}, {tier} {time}", { team: x.team, tier: x.tier, time: formatTimeMs(x.ms) })
        : `${x.tier} ${formatTimeMs(x.ms)}`,
    }));
}

/** What a new time bonus starts at: the easiest time the game sets that isn't
 * for one team size, or a minute when it sets none. */
export function defaultTime(facts: BossBonuses | null, npc: string): number {
  return soloTime(facts, npc) ?? 60_000;
}

function soloTime(facts: BossBonuses | null, npc: string): number | null {
  const mine = (facts?.times ?? []).filter((x) => x.npc === npc && !x.team);
  return mine.length ? Math.max(...mine.map((x) => x.ms)) : null;
}

export const hasSuggestions = (facts: BossBonuses | null): boolean =>
  Boolean(facts && (facts.items.length > 0 || facts.pets.length > 0));

/** The suggested bonuses as ordinary rules, so every one can be edited or
 * removed afterwards: the bosses' uniques, their pets, and one kill time when
 * a single boss is raced. Points come from the drop rates (server side). */
export function suggestedRules(facts: BossBonuses, npcs: string[], t: Translator): BonusRuleInput[] {
  const rules: BonusRuleInput[] = [];
  if (facts.items.length) {
    rules.push(
      ruleFromDraft({
        ...emptyDropBonus(),
        mode: "every",
        limit: null,
        name:
          npcs.length === 1
            ? t("{boss} uniques", { boss: bossDisplayName(npcs[0]!) })
            : t("Boss uniques"),
        items: facts.items.map((i) => ({ name: i.name, points: i.points })),
      }),
    );
  }
  for (const pet of facts.pets) {
    rules.push({ type: "pet", points: pet.points, max_awards: 1, pets: [pet.name] });
  }
  const only = npcs.length === 1 ? facts.timed[0] : undefined;
  const ms = only ? soloTime(facts, only) : null;
  if (only && ms) rules.push({ type: "time_under", npc: only, threshold_ms: ms, points: 5, max_awards: 10 });
  return rules.slice(0, 12);
}

/** Bonuses only move the ranking on a race ranked by points, so taking the
 * suggestions switches a race that isn't. */
export function withSuggestions(
  value: EventCompetitionInput,
  facts: BossBonuses,
  t: Translator,
): Partial<EventCompetitionInput> {
  return {
    bonus_rules: suggestedRules(facts, value.npcs ?? [], t),
    ...(value.ranking?.mode === "points" ? {} : { ranking: { mode: "points", gained_per_point: 1 } }),
  };
}
