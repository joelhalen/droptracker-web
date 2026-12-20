import { z } from "zod";

/**
 * Seasonal lootboards (web183a): the superadmin schedule at
 * /admin/seasonal-boards. Groups with `seasonal_boards` on are drawn with a
 * season's style while its window runs (backend utils/seasonal_boards.py).
 */
export const LootboardSeasonSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  style_id: z.number().int(),
  style_name: z.string().nullable(),
  preview_url: z.string().nullable(),
  art_ok: z.boolean(),
  month: z.number().int(),
  day: z.number().int(),
  days_before: z.number().int(),
  days_after: z.number().int(),
  enabled: z.boolean(),
  active: z.boolean(),
  window_start: z.string(),
  window_end: z.string(),
  updated_at: z.string().nullable(),
});
export type LootboardSeason = z.infer<typeof LootboardSeasonSchema>;

export const LootboardSeasonStyleSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  category: z.string(),
  preview_url: z.string(),
});
export type LootboardSeasonStyle = z.infer<typeof LootboardSeasonStyleSchema>;

export const LootboardSeasonsListingSchema = z.object({
  today: z.string(),
  showing_id: z.number().int().nullable(),
  opted_in_groups: z.number().int(),
  seasons: z.array(LootboardSeasonSchema),
  styles: z.array(LootboardSeasonStyleSchema),
});
export type LootboardSeasonsListing = z.infer<typeof LootboardSeasonsListingSchema>;

export const LOOTBOARD_SEASON_MAX_DAYS = 90;

export const LootboardSeasonInputSchema = z.object({
  name: z.string().trim().min(1).max(64),
  style_id: z.number().int(),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
  days_before: z.number().int().min(0).max(LOOTBOARD_SEASON_MAX_DAYS),
  days_after: z.number().int().min(0).max(LOOTBOARD_SEASON_MAX_DAYS),
  enabled: z.boolean(),
});
export type LootboardSeasonInput = z.infer<typeof LootboardSeasonInputSchema>;

export const LootboardSeasonPatchSchema = LootboardSeasonInputSchema.partial();
export type LootboardSeasonPatch = z.infer<typeof LootboardSeasonPatchSchema>;
