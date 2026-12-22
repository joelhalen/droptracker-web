import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApplicationsSettings } from "@/components/applications/applications-settings";
import { api } from "@/lib/api";
import { requireGroupPermissionPage } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Applications") };
}

type Params = Promise<{ id: string }>;

/** Tickets and applications on the clan's Discord server. Hidden (404) unless
 * it is switched on for this viewer; staff only while it is being tried out. */
export default async function GroupApplicationsPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupPermissionPage(groupId, "settings.edit");
  const applications = await api.applications(groupId);
  if (!applications.available) notFound();
  return <ApplicationsSettings groupId={groupId} initial={applications} />;
}
