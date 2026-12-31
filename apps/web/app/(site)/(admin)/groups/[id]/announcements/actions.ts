"use server";

import { revalidatePath } from "next/cache";
import {
  AnnouncementAudienceSchema,
  AnnouncementInputSchema,
  type Announcement,
  type AnnouncementAudience,
  type AnnouncementAudiencePreview,
  type AnnouncementInput,
} from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { cleanAudience } from "@/lib/announcement-audience";
import { MAX_ICON_ITEM_ID } from "@/lib/announcement-style";
import { getT } from "@/lib/i18n/server";

async function assertGroupAdmin(groupId: number) {
  const user = await getUser();
  if (!user || !hasGroupPermission(user, groupId, "announcements.post")) {
    const t = await getT();
    throw new Error(t("Forbidden: you do not administer this group."));
  }
}

/** Server Action: roles of the group's linked guild for the ping picker. */
export async function fetchDiscordRoles(groupId: number) {
  await assertGroupAdmin(groupId);
  return api.groupDiscordRoles(groupId);
}

/** Server Action: item search for the in-game card's icon. */
export async function searchAnnouncementIcons(groupId: number, q: string) {
  await assertGroupAdmin(groupId);
  const items = await api.searchEventItems(q.trim());
  return items.filter((i) => i.id > 0 && i.id < MAX_ICON_ITEM_ID);
}

/** Server Action: count who an in-game message with these filters reaches. */
export async function previewAnnouncementAudience(
  groupId: number,
  audience: AnnouncementAudience,
): Promise<{ ok: true; preview: AnnouncementAudiencePreview } | { ok: false; message: string }> {
  await assertGroupAdmin(groupId);
  try {
    const clean = cleanAudience(AnnouncementAudienceSchema.parse(audience));
    return { ok: true, preview: await api.announcementAudiencePreview(groupId, clean) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/**
 * Server Action: publish a group announcement (FRONTEND_PLAN.md §10).
 *
 * Returns `{ ok: false, message }` instead of throwing on a backend refusal:
 * Next redacts thrown Server Action messages in production, and the composer
 * needs the real text (the in-game daily limit, a bad link).
 */
export async function publishAnnouncement(
  groupId: number,
  input: AnnouncementInput,
): Promise<
  | { ok: true; id: number; in_game_recipients?: number }
  | { ok: false; message: string }
> {
  await assertGroupAdmin(groupId);
  const parsed = AnnouncementInputSchema.safeParse({
    ...input,
    scope_type: "group",
    group_id: groupId,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: `${issue?.path.join(".") || "Input"}: ${issue?.message ?? "invalid"}` };
  }
  try {
    const result = await api.createAnnouncement(parsed.data);
    revalidatePath(`/groups/${groupId}/announcements`);
    return { ok: true, id: result.id, in_game_recipients: result.in_game_recipients };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Server Action: edit a group announcement. Group admin only. */
export async function editAnnouncement(
  groupId: number,
  id: number,
  patch: Partial<Pick<Announcement, "title" | "body_md" | "pinned">>,
): Promise<Announcement> {
  await assertGroupAdmin(groupId);
  const result = await api.updateAnnouncement(id, patch);
  revalidatePath(`/groups/${groupId}/announcements`);
  return result;
}

/** Server Action: archive (soft-delete) a group announcement. Group admin only. */
export async function archiveGroupAnnouncement(groupId: number, id: number): Promise<{ ok: true }> {
  await assertGroupAdmin(groupId);
  const result = await api.archiveAnnouncement(id);
  revalidatePath(`/groups/${groupId}/announcements`);
  return result;
}
