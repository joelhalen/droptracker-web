import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { requireGroupPermissionPage } from "@/lib/auth";
import { GroupRolesManager } from "@/components/group-roles-manager";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Params = Promise<{ id: string }>;

export async function generateMetadata() {
  const t = await getT();
  return { title: t("Roles") };
}

/** Members & Roles (suggestion #275, phase 3): named roles with permissions,
 * and who holds them. Replaces the Event managers tab. */
export default async function GroupRolesPage({ params }: { params: Params }) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();

  await requireGroupPermissionPage(groupId, "roles.manage");
  const initial = await api.groupRoles(groupId);
  const t = await getT();

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Roles")}</h2>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {rich(
            t,
            "A role is a set of permissions. Give one to a member and they can open the pages it covers, and nothing else. The owner holds everything and needs no role. Admins are added by the owner on <a>Ownership & access</a>.",
            {
              a: (c) => (
                <Link href={`/groups/${groupId}/authorized`} className="underline">
                  {c}
                </Link>
              ),
            },
          )}
        </p>
      </div>
      <GroupRolesManager groupId={groupId} initial={initial} />
    </div>
  );
}
