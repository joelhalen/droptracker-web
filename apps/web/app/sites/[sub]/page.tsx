/**
 * Tenant landing page — renders the site's locked `home` page.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { SiteBlockRenderer } from "@/components/site-blocks/renderer";
import { EventPageView } from "@/components/page-layout/event-page-view";

export const revalidate = 60;

type Params = Promise<{ sub: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { sub } = await params;
  const site = await api.siteResolve(sub).catch(() => null);
  if (site?.kind === "event") return {};
  const page = await api.sitePage(sub, "home").catch(() => null);
  return page ? { title: page.title } : {};
}

export default async function TenantHomePage({ params }: { params: Params }) {
  const { sub } = await params;
  // The layout has already turned away anything but a live address.
  const site = await api.siteResolve(sub).catch(() => null);
  if (site?.kind === "event" && site.event_id) return <EventSiteHome sub={sub} eventId={site.event_id} eventUrl={site.event_url} />;
  const page = await api.sitePage(sub, "home").catch(() => null);
  if (!page) notFound();
  const group = await api.group(page.group_id);
  return (
    <>
      {/* Page-scoped stylesheet: validated + #site-root-scoped server-side. */}
      {page.custom_css ? <style dangerouslySetInnerHTML={{ __html: page.custom_css }} /> : null}
      <SiteBlockRenderer blocks={page.blocks} group={group} />
    </>
  );
}

/** An event address (web186a): the event's published layout, read anonymously. */
async function EventSiteHome({ sub, eventId, eventUrl }: { sub: string; eventId: number; eventUrl?: string }) {
  const [published, event] = await Promise.all([
    api.eventSiteLayout(sub, eventId).catch(() => null),
    api.event(eventId).catch(() => null),
  ]);
  if (!published?.layout || !event) notFound();
  return (
    <EventPageView
      layout={published.layout}
      ctx={{ event, eventUrl: eventUrl ?? `https://www.droptracker.io/events/${eventId}` }}
    />
  );
}
