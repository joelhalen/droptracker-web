import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { orAccessDenied } from "@/lib/fetch";
import { EventSiteSettings } from "@/components/event-site-settings";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Event site") };
}
export const dynamic = "force-dynamic";

type Params = Promise<{ id: string; eventId: string }>;

/**
 * An event's own address on the sites domain (web186a): claim it, open the
 * page designer, release it. Access to the subtree is gated by the
 * (admin)/groups/[id] layout; the Web API re-checks (host group only).
 */
export default async function EventSitePage({ params }: { params: Params }) {
  const { id, eventId } = await params;
  const groupId = Number(id);
  const evId = Number(eventId);
  if (!Number.isFinite(groupId) || !Number.isFinite(evId)) notFound();
  const t = await getT();
  const state = await orAccessDenied(api.eventSiteState(evId));
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link
          href={`/groups/${groupId}/events/${evId}` as Route}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          {t("← Back to event manager")}
        </Link>
        <h2 className="text-osrs-gold mt-1 text-xl font-bold">{t("Event site")}</h2>
        <p className="text-osrs-parchment-dark/60 text-sm">
          {t("Give {name} its own address, with a page you design from live event blocks.", { name: state.event.name })}
        </p>
      </div>
      <EventSiteSettings basePath={`/groups/${groupId}/events/${evId}/site`} initial={state} />
    </div>
  );
}
