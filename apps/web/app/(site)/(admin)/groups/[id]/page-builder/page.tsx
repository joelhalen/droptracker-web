import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requireGroupPermissionPage } from "@/lib/auth";
import { lowestTierWithEntitlement } from "@/lib/entitlements";
import { PageBuilder } from "@/components/page-builder/page-builder";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Page design") };
}
export const dynamic = "force-dynamic";

/**
 * Page builder for a group (web137a): the public group page, or with
 * `?for=members` the default profile layout for the group's members. Any
 * admin can design and preview; publishing needs the custom_site perk
 * (checked by the Web API, surfaced as an upgrade prompt in the builder).
 */
export default async function GroupPageBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ for?: string }>;
}) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();
  await requireGroupPermissionPage(groupId, "branding.edit");
  const t = await getT();
  const members = (await searchParams).for === "members";
  const scope = members ? "member_default" : "group";
  const [group, state, tiers] = await Promise.all([
    api.group(groupId),
    api.layoutBuilderState(scope, groupId),
    api.subscriptionTiers().catch(() => []),
  ]);
  const base = `/groups/${groupId}/page-builder`;
  return (
    <PageBuilder
      key={scope}
      scope={scope}
      subjectId={groupId}
      initial={state}
      title={members ? t("{name}: member profiles", { name: group.name }) : group.name}
      previewUrl={`/groups/${groupId}/preview${members ? "?for=members" : ""}`}
      liveUrl={`/groups/${groupId}`}
      exitUrl={`/groups/${groupId}/admin`}
      upgradeUrl={`/groups/${groupId}/subscription`}
      planName={lowestTierWithEntitlement(tiers, "custom_site")?.name}
      groupId={groupId}
      tabs={[
        { label: t("Group page"), href: base, active: !members },
        { label: t("Member profiles"), href: `${base}?for=members`, active: members },
      ]}
    />
  );
}
