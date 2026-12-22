"use server";

import type {
  Applications,
  ApplicationStat,
  PanelPublished,
  TicketPanel,
} from "@droptracker/api-types";
import { api, ApiError, apiErrorCode } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

/** Refusals come back as values: a thrown message is hidden in production, and
 * it's exactly what the person needs to read. */
export type ActionResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; code: string | null };

async function allowed(groupId: number): Promise<boolean> {
  const user = await getUser();
  return Boolean(user && hasGroupPermission(user, groupId, "settings.edit"));
}

/** The backend checks the flag, the clan permission and, live, Manage Server
 * on Discord. The check here only saves a round trip. */
async function run<T>(groupId: number, call: () => Promise<T>): Promise<ActionResult<T>> {
  const t = await getT();
  if (!(await allowed(groupId)))
    return {
      ok: false,
      message: t("Forbidden: you do not administer this group."),
      code: "forbidden",
    };
  try {
    return { ok: true, value: await call() };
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

export async function loadApplications(groupId: number): Promise<Applications | null> {
  if (!(await allowed(groupId))) return null;
  return api.applications(groupId).catch(() => null);
}

export async function searchStats(
  groupId: number,
  query: string,
): Promise<ActionResult<ApplicationStat[]>> {
  return run(groupId, () => api.applicationStats(groupId, query));
}

export async function savePanel(
  groupId: number,
  panel: TicketPanel,
): Promise<ActionResult<TicketPanel>> {
  return run(groupId, () => api.saveTicketPanel(groupId, panel));
}

export async function publishPanel(
  groupId: number,
  panelId: string,
): Promise<ActionResult<PanelPublished>> {
  return run(groupId, () => api.publishTicketPanel(groupId, panelId));
}

export async function deletePanel(groupId: number, panelId: string): Promise<ActionResult<null>> {
  return run(groupId, () => api.deleteTicketPanel(groupId, panelId).then(() => null));
}

export async function setTicketsEnabled(
  groupId: number,
  enabled: boolean,
): Promise<ActionResult<null>> {
  return run(groupId, () => api.setTicketsEnabled(groupId, enabled).then(() => null));
}
