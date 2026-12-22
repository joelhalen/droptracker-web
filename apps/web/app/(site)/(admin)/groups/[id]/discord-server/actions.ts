"use server";

import type { DiscordServer, DiscordServerPatch, DiscordServerSaved } from "@droptracker/api-types";
import { api, ApiError, apiErrorCode } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

/** Refusals come back as values: a thrown message is hidden in production, and
 * "that role is above the bot's" is exactly what the person needs to read. */
export type SaveResult =
  | { ok: true; saved: DiscordServerSaved }
  | { ok: false; message: string; code: string | null };

export async function loadDiscordServer(groupId: number): Promise<DiscordServer | null> {
  const user = await getUser();
  if (!user || !hasGroupPermission(user, groupId, "settings.edit")) return null;
  return api.discordServer(groupId).catch(() => null);
}

/** The backend checks the flag, the clan permission and, live, Manage Server
 * on Discord. This check only saves a round trip. */
export async function saveDiscordServer(
  groupId: number,
  module: string,
  patch: DiscordServerPatch,
): Promise<SaveResult> {
  const t = await getT();
  const user = await getUser();
  if (!user || !hasGroupPermission(user, groupId, "settings.edit"))
    return {
      ok: false,
      message: t("Forbidden: you do not administer this group."),
      code: "forbidden",
    };
  try {
    return { ok: true, saved: await api.saveDiscordServer(groupId, module, patch) };
  } catch (err) {
    if (err instanceof ApiError) {
      const detail = err.problem?.detail;
      return {
        ok: false,
        message: typeof detail === "string" ? detail : err.message,
        code: apiErrorCode(err),
      };
    }
    return { ok: false, message: t("That didn't work. Please try again."), code: null };
  }
}
