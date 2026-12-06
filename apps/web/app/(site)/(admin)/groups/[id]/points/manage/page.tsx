import { notFound } from "next/navigation";
import { requireGroupAdminPage } from "@/lib/auth";
import { api } from "@/lib/api";
import { PointsManager } from "@/components/points-manager";
import { getT } from "@/lib/i18n/server";

type Params = Promise<{ id: string }>;

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Points") };
}

export default async function GroupPointsPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  await requireGroupAdminPage(groupId); // web64a: event managers only reach Events
  if (!Number.isFinite(groupId)) notFound();

  // Layout guards admin access. Reads work without the entitlement so a lapsed
  // group can still see (but not edit) its configuration and history.
  const [settings, mods, lists, boosts, history] = await Promise.all([
    api.groupPointsSettings(groupId),
    api.groupPointMods(groupId),
    api.groupPointLists(groupId),
    api.groupPointBoosts(groupId),
    api.groupPointsHistory(groupId, { limit: 25 }),
  ]);

  return (
    <PointsManager
      groupId={groupId}
      initialSettings={settings}
      initialMods={mods}
      initialLists={lists}
      initialBoosts={boosts}
      initialHistory={history}
    />
  );
}
