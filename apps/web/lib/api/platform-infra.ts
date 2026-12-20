import { apiGet, apiSend } from "./_client";
import {
  AdminFeatureFlagSchema,
  AdminFeatureFlagsSchema,
  ProductAnalyticsReportSchema,
  type AdminFeatureFlag,
  type FeatureFlagPatch,
  type FeatureFlagTargetInput,
  type ProductAnalyticsReport,
} from "@droptracker/api-types";

/**
 * Feature flags (web179a) and product analytics (web180a). Every call here is
 * superadmin-gated by the backend.
 */
export const platformInfraApi = {
  async adminFlags(): Promise<AdminFeatureFlag[]> {
    return AdminFeatureFlagsSchema.parse(await apiGet(`/admin/flags`, { authed: true })).flags;
  },

  async adminUpdateFlag(key: string, patch: FeatureFlagPatch): Promise<AdminFeatureFlag> {
    return AdminFeatureFlagSchema.parse(
      await apiSend("PUT", `/admin/flags/${encodeURIComponent(key)}`, patch),
    );
  },

  async adminAddFlagTarget(key: string, target: FeatureFlagTargetInput): Promise<AdminFeatureFlag> {
    return AdminFeatureFlagSchema.parse(
      await apiSend("POST", `/admin/flags/${encodeURIComponent(key)}/targets`, target),
    );
  },

  async adminRemoveFlagTarget(
    key: string,
    type: "user" | "group",
    id: number,
  ): Promise<AdminFeatureFlag> {
    return AdminFeatureFlagSchema.parse(
      await apiSend("DELETE", `/admin/flags/${encodeURIComponent(key)}/targets/${type}/${id}`, {}),
    );
  },

  async adminAnalytics(days = 30): Promise<ProductAnalyticsReport> {
    return ProductAnalyticsReportSchema.parse(
      await apiGet(`/admin/analytics?days=${days}`, { authed: true }),
    );
  },
};
