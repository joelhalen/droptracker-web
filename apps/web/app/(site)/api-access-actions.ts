"use server";

import { revalidatePath } from "next/cache";
import type { ApiKey, ApiKeyRequest } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { canAdminGroup, getUser } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

/**
 * Data API access (web163a). Actions return `{ ok, ... }` instead of throwing:
 * thrown Server Action errors are redacted in production, and the backend's
 * wording ("This group already has a key request waiting for staff.") is the
 * message the person needs. Unwrap on the client with `unwrapActionResult`.
 *
 * `groupId` undefined means the caller's personal keys.
 */
type RequestResult = { ok: true; request: ApiKeyRequest } | { ok: false; message: string };
type DoneResult = { ok: true } | { ok: false; message: string };
type KeyResult = { ok: true; key: ApiKey } | { ok: false; message: string };

function failed(err: unknown, fallback: string): { ok: false; message: string } {
  if (err instanceof ApiError && err.message) return { ok: false, message: err.message };
  return { ok: false, message: fallback };
}

function pathFor(groupId?: number): string {
  return groupId == null ? "/api-keys" : `/groups/${groupId}/api`;
}

async function mayAct(groupId?: number): Promise<boolean> {
  const user = await getUser();
  if (!user) return false;
  return groupId == null || canAdminGroup(user, groupId);
}

export async function requestApiKey(
  input: { label: string; purpose: string },
  groupId?: number,
): Promise<RequestResult> {
  const t = await getT();
  if (!(await mayAct(groupId))) {
    return { ok: false, message: t("Only this group's admins can ask for its API key.") };
  }
  try {
    const request =
      groupId == null
        ? await api.requestMyApiKey(input)
        : await api.requestGroupApiKey(groupId, input);
    revalidatePath(pathFor(groupId));
    return { ok: true, request };
  } catch (err) {
    return failed(err, t("Couldn't send the request. Please try again."));
  }
}

export async function cancelApiKeyRequest(
  requestId: number,
  groupId?: number,
): Promise<RequestResult> {
  const t = await getT();
  try {
    const request = await api.cancelApiKeyRequest(requestId);
    revalidatePath(pathFor(groupId));
    return { ok: true, request };
  } catch (err) {
    return failed(err, t("Couldn't withdraw the request. Please try again."));
  }
}

export async function revokeApiKey(keyId: number, groupId?: number): Promise<DoneResult> {
  const t = await getT();
  if (!(await mayAct(groupId))) {
    return { ok: false, message: t("Only this group's admins can revoke its keys.") };
  }
  try {
    if (groupId == null) await api.revokeMyApiKey(keyId);
    else await api.revokeGroupApiKey(groupId, keyId);
    revalidatePath(pathFor(groupId));
    return { ok: true };
  } catch (err) {
    return failed(err, t("Couldn't revoke the key. Please try again."));
  }
}

/** Let a group key add and remove the group's clan points through the API
 *  (ticket #591), or stop it. Group admins only; the backend checks again. */
export async function setApiKeyPointsAccess(
  groupId: number,
  keyId: number,
  on: boolean,
): Promise<KeyResult> {
  const t = await getT();
  if (!(await mayAct(groupId))) {
    return { ok: false, message: t("Only this group's admins can change its keys.") };
  }
  try {
    const key = await api.setGroupApiKeyPoints(groupId, keyId, on);
    revalidatePath(pathFor(groupId));
    return { ok: true, key };
  } catch (err) {
    return failed(err, t("Couldn't change the key. Please try again."));
  }
}
