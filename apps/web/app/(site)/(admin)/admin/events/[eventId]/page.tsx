import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { api } from "@/lib/api";
import { orAccessDenied } from "@/lib/fetch";
import { EventManager } from "@/components/event-manager";
import { requireSuperadmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Manage event" };

type Params = Promise<{ eventId: string }>;

// Management surface for GLOBAL events (group_id null; superadmin-only — the
// /admin layout gates the subtree). Group events are managed on their group's
// page, which superadmins can open for any group — redirect there.
export default async function AdminManageEventPage({ params }: { params: Params }) {
  await requireSuperadmin("/admin/events/[eventId]");
  const { eventId } = await params;
  const evId = Number(eventId);
  if (!Number.isFinite(evId)) notFound();

  const event = await orAccessDenied(api.eventForAdmin(evId));
  if (event.group_id != null) {
    redirect(`/groups/${event.group_id}/events/${event.id}`);
  }

  // Event sites (web186a): a global event's address is staff-managed here.
  const siteHref = `/admin/events/${event.id}/site`;
  return (
    <div>
      <EventManager groupId={null} event={event} siteHref={siteHref} />
    </div>
  );
}
