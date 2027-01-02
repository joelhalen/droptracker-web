import type { Metadata } from "next";
import type { AdminSitesResponse } from "@droptracker/api-types";
import { api } from "@/lib/api";
import { requireDeveloper } from "@/lib/auth";
import { SitesReview } from "@/components/admin/sites-review";

export const metadata: Metadata = { title: "Clan sites" };
export const dynamic = "force-dynamic";

export default async function AdminSitesPage() {
  const user = await requireDeveloper("/admin/sites");

  let data: AdminSitesResponse = { sites: [], reports: [] };
  let error: string | null = null;
  try {
    data = await api.adminSites();
  } catch (e) {
    error = (e as Error).message || "Failed to load sites.";
  }

  return (
    <div className="space-y-6">
      <p className="text-osrs-parchment-dark/70 text-sm">
        Every clan and event address. An address needs a review when a clan points it at a new link
        outside DropTracker. It works while it waits. New reviews and reports are also posted in the
        staff Discord.
      </p>
      {error ? (
        <div className="border-osrs-red/40 bg-osrs-red/10 text-osrs-red rounded border p-4 text-sm">{error}</div>
      ) : (
        <SitesReview sites={data.sites} reports={data.reports} canAct={Boolean(user.is_superadmin)} />
      )}
    </div>
  );
}
