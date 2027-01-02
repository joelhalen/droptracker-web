import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminSitesResponseSchema } from "@droptracker/api-types";
import { ADMIN_PAGES } from "@/lib/admin-nav";

test("staff sites payload parses", () => {
  const parsed = AdminSitesResponseSchema.parse({
    sites: [
      {
        site_id: 1, group_id: 14, group_name: "Pegasus PvM", event_id: null, subdomain: "pegasus",
        site_url: "https://pegasus.osrs.site/", opens: "https://discord.gg/x", state: "new-state",
        needs_review: true, reasons: ["Opens a link"], reviewed_at: null, suspend_reason: null, updated_at: 1,
      },
    ],
    reports: [{ id: 9, subdomain: "nope", known_site: false, reason: "scam", created_at: 1 }],
  });
  assert.equal(parsed.sites[0]?.state, "off");
});

test("staff sites page is registered for developers", () => {
  assert.equal(ADMIN_PAGES.find((p) => p.href === "/admin/sites")?.minRole, "developer");
});
