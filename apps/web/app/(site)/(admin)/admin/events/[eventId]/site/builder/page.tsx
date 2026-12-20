import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { api } from "@/lib/api";
import { orAccessDenied } from "@/lib/fetch";
import { PageBuilder } from "@/components/page-builder/page-builder";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Event site design" };
export const dynamic = "force-dynamic";

type Params = Promise<{ eventId: string }>;

// Page builder for a GLOBAL event's site (web186a). Superadmin-only; group
// events use the builder under their group's page.
export default async function AdminEventSiteBuilderPage({ params }: { params: Params }) {
  await requireSuperadmin("/admin/events/[eventId]/site/builder");
  const { eventId } = await params;
  const evId = Number(eventId);
  if (!Number.isFinite(evId)) notFound();

  const event = await orAccessDenied(api.eventForAdmin(evId));
  if (event.group_id != null) {
    redirect(`/groups/${event.group_id}/events/${event.id}/site/builder`);
  }
  const [state, site] = await Promise.all([
    orAccessDenied(api.layoutBuilderState("event", evId)),
    api.eventSiteState(evId).catch(() => null),
  ]);
  const siteBase = `/admin/events/${evId}/site`;
  const live = site?.site && !site.site.released ? site.site.site_url : `/events/${evId}`;
  return (
    <PageBuilder
      scope="event"
      subjectId={evId}
      initial={state}
      title={site?.event.name ?? event.name}
      previewUrl={`/events/${evId}/site-preview`}
      liveUrl={live}
      exitUrl={siteBase}
      upgradeUrl={siteBase}
    />
  );
}
