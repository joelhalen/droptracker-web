"use server";

import { revalidatePath } from "next/cache";
import { api } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

/** Roles (suggestion #275). The backend also checks that the caller may hand
 * out each role's permissions; this only turns away people without
 * roles.manage before a round trip. */
async function assertRoles(groupId: number) {
  const user = await getUser();
  if (!user || !hasGroupPermission(user, groupId, "roles.manage")) {
    const t = await getT();
    throw new Error(t("Forbidden: you can't manage roles in this group."));
  }
}

function done(groupId: number) {
  revalidatePath(`/groups/${groupId}/roles`);
}

export async function createRole(
  groupId: number,
  body: { name: string; color: string | null; permissions: string[] },
) {
  await assertRoles(groupId);
  const out = await api.createGroupRole(groupId, body);
  done(groupId);
  return out;
}

export async function updateRole(
  groupId: number,
  roleId: number,
  body: { name?: string; color?: string | null; permissions?: string[] },
) {
  await assertRoles(groupId);
  const out = await api.updateGroupRole(groupId, roleId, body);
  done(groupId);
  return out;
}

export async function deleteRole(groupId: number, roleId: number) {
  await assertRoles(groupId);
  const out = await api.deleteGroupRole(groupId, roleId);
  done(groupId);
  return out;
}

export async function reorderRoles(groupId: number, ids: number[]) {
  await assertRoles(groupId);
  const out = await api.reorderGroupRoles(groupId, ids);
  done(groupId);
  return out;
}

export async function addRoleMember(groupId: number, roleId: number, identifier: string) {
  await assertRoles(groupId);
  const out = await api.addGroupRoleMember(groupId, roleId, identifier);
  done(groupId);
  return out;
}

export async function removeRoleMember(
  groupId: number,
  roleId: number,
  who: { user_id: number | null; discord_id: string | null },
) {
  await assertRoles(groupId);
  const out = await api.removeGroupRoleMember(groupId, roleId, who);
  done(groupId);
  return out;
}

export async function setDiscordLinks(
  groupId: number,
  body: { enabled?: boolean; links?: Record<string, string | null> },
) {
  await assertRoles(groupId);
  const out = await api.setGroupRoleDiscordLinks(groupId, body);
  done(groupId);
  return out;
}
