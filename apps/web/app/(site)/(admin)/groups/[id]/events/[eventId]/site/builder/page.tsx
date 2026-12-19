import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { orAccessDenied } from "@/lib/fetch";
import { PageBuilder } from "@/components/page-builder/page-builder";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Event site design") };
}
export const dynamic = "force-dynamic";

/**
 * Page builder for an event site (web186a). Anyone who can manage the event
 * designs and previews; publishing needs a live address (claimed on the Site
 * page), which the Web API checks and the builder surfaces as a notice.
 */
export default async function EventSiteBuilderPage({
  params,
}: {
  params: Promise<{ id: string; eventId: string }>;
}) {
  const { id, eventId } = await params;
  const groupId = Number(id);
  const evId = Number(eventId);
  if (!Number.isFinite(groupId) || !Number.isFinite(evId)) notFound();
  const t = await getT();
  const [state, site] = await Promise.all([
    orAccessDenied(api.layoutBuilderState("event", evId)),
    api.eventSiteState(evId).catch(() => null),
  ]);
  const siteBase = `/groups/${groupId}/events/${evId}/site`;
  const live = site?.site && !site.site.released ? site.site.site_url : `/events/${evId}`;
  return (
    <PageBuilder
      scope="event"
      subjectId={evId}
      initial={state}
      title={site?.event.name ?? t("Event site")}
      previewUrl={`/events/${evId}/site-preview`}
      liveUrl={live}
      exitUrl={siteBase}
      upgradeUrl={siteBase}
      groupId={groupId}
    />
  );
}
