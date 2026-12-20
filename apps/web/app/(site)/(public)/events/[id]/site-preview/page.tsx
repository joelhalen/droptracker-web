/**
 * Builder preview of an event site's DRAFT layout (web186a), rendered inside
 * the page builder's iframe on droptracker.io: the real blocks and data, the
 * saved draft. The Web API refuses the draft to anyone who can't edit the
 * site; never cached, never indexed.
 */
import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { defaultEventLayout } from "@/lib/page-layout/catalog";
import { EventPageView } from "@/components/page-layout/event-page-view";
import { PreviewBridge } from "@/components/page-layout/preview-bridge";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Preview"), robots: { index: false, follow: false } };
}

export default async function EventSitePreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eventId = Number(id);
  if (!Number.isFinite(eventId)) notFound();
  await requireUser(`/events/${eventId}`);
  const state = await api.layoutBuilderState("event", eventId).catch((err: unknown) => {
    if (err instanceof ApiError && (err.status === 403 || err.status === 401)) forbidden();
    throw err;
  });
  const event = await api.eventForAdmin(eventId).catch(() => null);
  if (!event) notFound();
  return (
    <>
      <PreviewBridge />
      <EventPageView
        layout={state.draft ?? defaultEventLayout()}
        ctx={{ event, eventUrl: `/events/${eventId}` }}
        preview
      />
    </>
  );
}
