"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import {
  NotificationLayoutInputSchema,
  type NotificationLayoutInput,
  type SavedNotificationLayout,
} from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { hasEntitlement } from "@/lib/entitlements";
import type { Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

/**
 * Server Actions for the notification components builder.
 *
 * Same discriminated-result pattern as the embed and event-layout actions:
 * Next redacts thrown Server Action errors in production, and the editor needs
 * the backend's real validation detail — "Block 3 needs some text" is the whole
 * point of validating there.
 *
 * Component layouts are gated by the same `custom_embeds` entitlement as the
 * embed templates — the group is choosing between two ways to spend one
 * feature — so this re-checks it exactly as the embed action does. The Web API
 * enforces it again next to the send path that honours it; this check is here
 * so an unentitled admin gets a plain answer rather than a 403.
 */
export type NotificationLayoutActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function errorText(err: unknown, t: Translator): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return first ? `${first.path.join(".") || "input"}: ${first.message}` : t("Invalid input.");
  }
  if (err instanceof Error && err.message) return err.message;
  return t("Something went wrong. Please try again.");
}

/** Save (and optionally activate) the group's layout for one notification type. */
export async function saveGroupNotificationLayoutAction(
  groupId: number,
  notificationType: string,
  input: NotificationLayoutInput,
): Promise<NotificationLayoutActionResult<SavedNotificationLayout>> {
  const t = await getT();
  try {
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    if (!user.is_superadmin) {
      const sub = await api.groupSubscription(groupId);
      if (!hasEntitlement(sub, "custom_embeds")) {
        return {
          ok: false,
          error: t("Choosing how notifications are sent requires a higher subscription tier."),
        };
      }
    }
    const parsed = NotificationLayoutInputSchema.parse(input);
    const saved = await api.saveGroupNotificationLayout(groupId, notificationType, parsed);
    revalidatePath(`/groups/${groupId}/embeds`);
    return { ok: true, data: saved };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}

/** Delete the group's layout for one type — it goes back to its embed. */
export async function resetGroupNotificationLayoutAction(
  groupId: number,
  notificationType: string,
): Promise<NotificationLayoutActionResult<null>> {
  const t = await getT();
  try {
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    await api.deleteGroupNotificationLayout(groupId, notificationType);
    revalidatePath(`/groups/${groupId}/embeds`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}
