"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import {
  EMBED_PLAIN_TEXT_OPTION,
  EMBED_TYPES,
  GroupEmbedInputSchema,
  PLAIN_TEXT_TYPE_OPTIONS,
  plainTextChoice,
  TESTABLE_EMBED_TYPES,
  type EmbedTestResult,
  type EmbedType,
  type GroupEmbed,
  type GroupEmbedInput,
} from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { hasEntitlement } from "@/lib/entitlements";
import type { Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

/**
 * Next.js redacts messages of errors thrown from Server Actions in
 * production, so these actions return a discriminated result instead of
 * throwing — the editor needs the real backend detail (validation problems,
 * entitlement failures) to show the user.
 */
export type EmbedActionResult<T> = { ok: true; data: T } | { ok: false; error: string };

function errorText(err: unknown, t: Translator): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return first ? `${first.path.join(".") || "input"}: ${first.message}` : t("Invalid input.");
  }
  if (err instanceof Error && err.message) return err.message;
  return t("Something went wrong. Please try again.");
}

function assertEmbedType(embedType: string): asserts embedType is EmbedType {
  if (!EMBED_TYPES.includes(embedType as EmbedType)) {
    throw new Error(`Unknown embed type '${embedType}'.`);
  }
}

/** Server Action: save a group's custom embed template for one notification type. */
export async function saveGroupEmbedAction(
  groupId: number,
  embedType: string,
  input: GroupEmbedInput,
): Promise<EmbedActionResult<GroupEmbed>> {
  const t = await getT();
  try {
    assertEmbedType(embedType);
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    if (!user.is_superadmin) {
      const sub = await api.groupSubscription(groupId);
      if (!hasEntitlement(sub, "custom_embeds")) {
        return { ok: false, error: t("Custom embeds require a higher subscription tier.") };
      }
    }
    const parsed = GroupEmbedInputSchema.parse(input);
    const saved = await api.saveGroupEmbed(groupId, embedType, parsed);
    revalidatePath(`/groups/${groupId}/embeds`);
    return { ok: true, data: saved };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}

/** Server Action: remove the custom template for one type (revert to the default). */
export async function resetGroupEmbedAction(
  groupId: number,
  embedType: string,
): Promise<EmbedActionResult<null>> {
  const t = await getT();
  try {
    assertEmbedType(embedType);
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    await api.deleteGroupEmbed(groupId, embedType);
    revalidatePath(`/groups/${groupId}/embeds`);
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}

/**
 * Server Action: send one notification type as text only (the message text and
 * the screenshot, no embed), or back to the embed.
 *
 * This edits the same `plain_text_notification_types` setting as Notification
 * style, so the two pages can never disagree. Types that share an option (pets
 * and duplicate pets, PvP kills and deaths) switch together. Not gated by
 * custom_embeds: Notification style lets any admin do this already.
 */
export async function setEmbedTypeTextOnlyAction(
  groupId: number,
  embedType: string,
  textOnly: boolean,
): Promise<EmbedActionResult<string[]>> {
  const t = await getT();
  try {
    assertEmbedType(embedType);
    const option = EMBED_PLAIN_TEXT_OPTION[embedType];
    if (option === null) {
      return { ok: false, error: t("This notification can't be sent as text only.") };
    }
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    const current = plainTextChoice(await api.groupConfig(groupId)).options;
    const next = new Set(current);
    if (textOnly) next.add(option);
    else next.delete(option);
    // Stored in the order Notification style lists them, unknown values dropped.
    const options = PLAIN_TEXT_TYPE_OPTIONS.map((o) => o.value).filter((v) => next.has(v));
    await api.updateGroupConfig(groupId, { plain_text_notification_types: options.join(",") });
    revalidatePath(`/groups/${groupId}/embeds`);
    revalidatePath(`/groups/${groupId}/settings`);
    return { ok: true, data: options };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}

/**
 * Server Action: post a sample of the saved design for one type to the
 * group's Discord channel (suggestion #292). No entitlement check: a group
 * without custom embeds can still see how the default looks in its channel.
 */
export async function sendTestEmbedAction(
  groupId: number,
  embedType: string,
): Promise<EmbedActionResult<EmbedTestResult>> {
  const t = await getT();
  try {
    assertEmbedType(embedType);
    if (!TESTABLE_EMBED_TYPES.includes(embedType)) {
      return { ok: false, error: t("A test message is not available for this notification type.") };
    }
    const user = await getUser();
    if (!user || !hasGroupPermission(user, groupId, "settings.edit")) {
      return { ok: false, error: t("Forbidden: you do not administer this group.") };
    }
    return { ok: true, data: await api.sendTestGroupEmbed(groupId, embedType) };
  } catch (err) {
    return { ok: false, error: errorText(err, t) };
  }
}
