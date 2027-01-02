import { AdminSitesResponseSchema, type AdminSitesResponse } from "@droptracker/api-types";
import { apiGet, apiSend } from "./_client";

/** Staff: clan and event addresses waiting for review, and abuse reports. */
export const siteReviewApi = {
  async adminSites(): Promise<AdminSitesResponse> {
    return AdminSitesResponseSchema.parse(await apiGet("/admin/sites", { authed: true }));
  },

  /** Superadmin. Suspending needs a reason; the clan sees it. */
  async adminSiteAction(
    siteId: number,
    action: "review" | "suspend" | "unsuspend",
    reason?: string,
  ): Promise<void> {
    await apiSend("POST", `/admin/sites/${siteId}/${action}`, reason ? { reason } : {});
  },
};
