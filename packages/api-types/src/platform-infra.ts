import { z } from "zod";

/**
 * Feature flags (services/feature_flags.py, web179a) and product analytics
 * (services/product_analytics.py, web180a). Superadmin-only admin shapes.
 */
export const FeatureFlagTargetSchema = z.object({
  type: z.enum(["user", "group"]),
  id: z.number().int(),
  note: z.string().nullable(),
  label: z.string().nullable().optional(),
});
export type FeatureFlagTarget = z.infer<typeof FeatureFlagTargetSchema>;

export const AdminFeatureFlagSchema = z.object({
  key: z.string(),
  description: z.string(),
  default: z.boolean(),
  client: z.boolean(),
  enabled: z.boolean(),
  staff: z.boolean(),
  rollout_percent: z.number().int(),
  updated_at: z.string().nullable(),
  targets: z.array(FeatureFlagTargetSchema),
});
export type AdminFeatureFlag = z.infer<typeof AdminFeatureFlagSchema>;

export const AdminFeatureFlagsSchema = z.object({ flags: z.array(AdminFeatureFlagSchema) });

export const FeatureFlagPatchSchema = z
  .object({
    enabled: z.boolean(),
    staff: z.boolean(),
    rollout_percent: z.number().int().min(0).max(100),
  })
  .partial();
export type FeatureFlagPatch = z.infer<typeof FeatureFlagPatchSchema>;

export const FeatureFlagTargetInputSchema = z.object({
  type: z.enum(["user", "group"]),
  id: z.number().int(),
  note: z.string().max(120).optional(),
});
export type FeatureFlagTargetInput = z.infer<typeof FeatureFlagTargetInputSchema>;

const TopRowSchema = z.object({
  key: z.string(),
  count: z.number().int(),
  people: z.number().int(),
});

export const ProductAnalyticsReportSchema = z.object({
  days: z.number().int(),
  since: z.string(),
  tracking_since: z.string().nullable(),
  daily: z.array(z.object({ day: z.string(), name: z.string(), count: z.number().int() })),
  top: z.object({ page_view: z.array(TopRowSchema), feature_use: z.array(TopRowSchema) }),
  created_via: z.array(z.object({ month: z.string(), via: z.string(), groups: z.number().int() })),
  retention: z.array(
    z.object({
      cohort: z.string(),
      groups: z.number().int(),
      retained: z.array(z.number().nullable()),
    }),
  ),
  queue: z.object({
    queued: z.number().int().nullable(),
    dropped: z.record(z.string(), z.number().int()),
  }),
  events: z.array(z.object({ name: z.string(), description: z.string(), client: z.boolean() })),
});
export type ProductAnalyticsReport = z.infer<typeof ProductAnalyticsReportSchema>;
