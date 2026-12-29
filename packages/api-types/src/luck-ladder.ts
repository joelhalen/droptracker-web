import { z } from "zod";

const id = z.number().int().positive().max(2147483647);
const count = z.number().int().nonnegative();
const amount = z.string().regex(/^(0|[1-9][0-9]*)$/);
const source = z.object({ id, target: id });
const rules = z.object({
  ranking: z.enum(["richest", "driest", "highest", "lowest"]),
  quota: z.enum(["shared", "player"]),
  bosses: z.array(source).min(1),
});
const config = rules.extend({ bosses: z.array(source.extend({ name: z.string() })).min(1) });
const items = z.array(z.object({ id, name: z.string(), quantity: amount, gp: amount }));
const player = z.object({ id, name: z.string(), done: count, gp: amount });
const progress = player.extend({ items, target: id });
export const LadderBoardSchema = z.object({
  config,
  solo: z.boolean(),
  standings: z.array(
    progress.extend({
      rank: id.nullable(),
      qualified: z.boolean(),
      score: amount,
      pending: count,
      bosses: z.array(progress.extend({ members: z.array(player) })),
      highlight: z.object({ player: z.string(), source: z.string(), kc: id, items }).nullable(),
    }),
  ),
});
export const LadderAdminSchema = z.object({
  revision: count,
  config: config.nullable(),
  queue: z.array(
    z.object({
      token: z.string(),
      player: z.string(),
      boss: z.string(),
      reason: z.enum(["confirm", "gap", "missing"]),
      detail: z.string(),
      drop_id: amount,
      kc: id.nullable(),
    }),
  ),
});
export const LadderChangeSchema = z.union([
  z.object({ revision: count, config: rules }).strict(),
  z
    .object({
      revision: count,
      token: z.string(),
      decision: z.union([id, z.enum(["verify", "approve", "exclude"])]),
    })
    .strict(),
]);
export type LadderChange = z.infer<typeof LadderChangeSchema>;
export type LadderAdmin = z.infer<typeof LadderAdminSchema>;
export type LadderBoard = z.infer<typeof LadderBoardSchema>;
