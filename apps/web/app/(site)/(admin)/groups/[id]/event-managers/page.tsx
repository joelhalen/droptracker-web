import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requireGroupPermissionPage } from "@/lib/auth";
import { EventManagersManager } from "@/components/event-managers-manager";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Params = Promise<{ id: string }>;

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Event managers") };
}

export default async function EventManagersPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();

  // Only full group admins may appoint event managers (web64a).
  await requireGroupPermissionPage(groupId, "roles.manage");
  const initial = await api.groupEventManagers(groupId);
  const t = await getT();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Event managers")}</h2>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {rich(
            t,
            "Give a trusted member full control of this group's <strong>events</strong> — creating, editing, deleting, and configuring them (including Discord settings) — <strong>without</strong> any other admin access to the group. They will not be able to change group settings, members, the subscription, or appoint other managers. Group owners and admins already manage events, so they don't need to be added here.",
            { strong: (c) => <strong>{c}</strong> },
          )}
        </p>
      </div>
      <EventManagersManager groupId={groupId} initial={initial} />
    </div>
  );
}
