import { z } from "zod";

const id = z.number().int().positive().safe();
const ids = z
  .array(id)
  .nonempty()
  .refine((values) => new Set(values).size === values.length);

export const LootRushRulesSchema = z
  .object({
    version: z.literal(1),
    competitors: z.enum(["individual", "team"]),
    ranking: z.enum(["total_gp", "largest_drop"]),
    credit: z.enum(["full_value", "recorded_shares"]),
    sources: z.discriminatedUnion("mode", [
      z.object({ mode: z.literal("all") }).strict(),
      z.object({ mode: z.literal("selected"), npc_ids: ids }).strict(),
    ]),
  })
  .strict();
export type LootRushRules = z.infer<typeof LootRushRulesSchema>;

export const LootRushBoardSchema = z.object({
  event_id: id,
  rules: LootRushRulesSchema,
  starts_at: z.number().int(),
  ends_at: z.number().int(),
  status: z.enum(["provisional", "final"]),
  pending_count: z.number().int().nonnegative(),
  revision: id,
  standings: z.array(
    z.object({
      name: z.string(),
      competitor_id: id,
      gp: z.string().regex(/^(0|[1-9][0-9]*)$/),
      rank: id.nullable(),
    }),
  ),
});
export type LootRushBoard = z.infer<typeof LootRushBoardSchema>;

/** GET/PUT /events/{id}/loot-rush/config: the rules, null until saved. */
export const LootRushConfigSchema = z.object({
  event_id: id,
  config: LootRushRulesSchema.nullable(),
  /** Names of the selected NPC IDs, keyed by ID (variants share a name). */
  npc_names: z.record(z.string(), z.string()).default({}),
});
export type LootRushConfig = z.infer<typeof LootRushConfigSchema>;

const drop = z.object({ drop_id: id, revision: id });
export const LootRushQueueSchema = z.array(
  drop.extend({
    /** Why it waits: "clan moderation" or "confirmation". */
    reason: z.string(),
    player_name: z.string().nullable().optional(),
    npc_id: z.number().int().nullable().optional(),
    gp: z
      .string()
      .regex(/^(0|[1-9][0-9]*)$/)
      .optional(),
    received_at: z.number().int().nullable().optional(),
  }),
);
export type LootRushQueue = z.infer<typeof LootRushQueueSchema>;
export const LootRushDecisionSchema = drop
  .extend({
    decision: z.enum(["approve", "exclude", "reset"]),
  })
  .strict();
export type LootRushDecision = z.infer<typeof LootRushDecisionSchema>;
