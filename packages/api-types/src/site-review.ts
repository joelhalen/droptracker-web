import { z } from "zod";

/** /admin/sites: clan and event addresses, for staff. Backend: web_api/routes/site_review.py. */
export const ADMIN_SITE_STATES = ["live", "off", "suspended", "released"] as const;
export type AdminSiteState = (typeof ADMIN_SITE_STATES)[number];

export const AdminSiteSchema = z.object({
  site_id: z.number().int(),
  group_id: z.number().int(),
  group_name: z.string().nullable(),
  event_id: z.number().int().nullable(),
  subdomain: z.string(),
  site_url: z.string().nullable(),
  /** The link outside DropTracker this address opens, if it opens one. */
  opens: z.string().nullable(),
  state: z.enum(ADMIN_SITE_STATES).catch("off"),
  needs_review: z.boolean(),
  reasons: z.array(z.string()),
  reviewed_at: z.number().nullable(),
  suspend_reason: z.string().nullable(),
  updated_at: z.number().nullable(),
});
export type AdminSite = z.infer<typeof AdminSiteSchema>;

export const AdminSiteReportSchema = z.object({
  id: z.number().int(),
  subdomain: z.string(),
  known_site: z.boolean(),
  reason: z.string(),
  created_at: z.number().nullable(),
});
export type AdminSiteReport = z.infer<typeof AdminSiteReportSchema>;

export const AdminSitesResponseSchema = z.object({
  sites: z.array(AdminSiteSchema),
  reports: z.array(AdminSiteReportSchema),
});
export type AdminSitesResponse = z.infer<typeof AdminSitesResponseSchema>;
