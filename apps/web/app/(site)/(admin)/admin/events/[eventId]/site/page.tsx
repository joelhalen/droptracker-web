import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { api } from "@/lib/api";
import { orAccessDenied } from "@/lib/fetch";
import { EventSiteSettings } from "@/components/event-site-settings";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Event site" };
export const dynamic = "force-dynamic";

type Params = Promise<{ eventId: string }>;

// Event site (web186a) for a GLOBAL event (group_id null; superadmin-only, the
// /admin layout gates the subtree). Group events have theirs on the group's
// page, so redirect there.
export default async function AdminEventSitePage({ params }: { params: Params }) {
  await requireSuperadmin("/admin/events/[eventId]/site");
  const { eventId } = await params;
  const evId = Number(eventId);
  if (!Number.isFinite(evId)) notFound();

  const event = await orAccessDenied(api.eventForAdmin(evId));
  if (event.group_id != null) {
    redirect(`/groups/${event.group_id}/events/${event.id}/site`);
  }
  const state = await orAccessDenied(api.eventSiteState(evId));

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link
          href={`/admin/events/${evId}` as Route}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          ← Back to event manager
        </Link>
        <h2 className="text-osrs-gold mt-1 text-xl font-bold">Event site</h2>
        <p className="text-osrs-parchment-dark/60 text-sm">
          Give {state.event.name} its own address, with a page you design from live event blocks.
        </p>
      </div>
      <EventSiteSettings basePath={`/admin/events/${evId}/site`} initial={state} />
    </div>
  );
}
