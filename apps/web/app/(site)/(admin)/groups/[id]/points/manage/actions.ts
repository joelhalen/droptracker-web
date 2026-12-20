"use server";

import { revalidatePath } from "next/cache";
import type {
  PointsBehavior,
  PointRule,
} from "@droptracker/api-types";
import { api } from "@/lib/api";
import { getUser, hasGroupPermission } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

async function assertAdmin(groupId: number) {
  const user = await getUser();
  if (!user || !hasGroupPermission(user, groupId, "points.manage")) {
    const t = await getT();
    throw new Error(t("Forbidden: you do not administer this group."));
  }
}

function revalidate(groupId: number) {
  revalidatePath(`/groups/${groupId}/points/manage`);
}

// --- Settings ---------------------------------------------------------------
export async function savePointsSettings(
  groupId: number,
  patch: { rules?: Partial<PointRule>[]; behavior?: Partial<PointsBehavior> },
) {
  await assertAdmin(groupId);
  const result = await api.updateGroupPointsSettings(groupId, patch);
  revalidate(groupId);
  return result;
}

// --- Pets ------------------------------------------------------------------
export async function previewPriorOwnedPets(groupId: number) {
  await assertAdmin(groupId);
  return api.groupPriorOwnedPetsPreview(groupId);
}

export async function setPriorOwnedPets(groupId: number, enabled: boolean) {
  await assertAdmin(groupId);
  const result = await api.setGroupPriorOwnedPets(groupId, enabled);
  revalidate(groupId);
  return result;
}

/** The pet taxonomy (category -> pets) behind the duplicate-pets picker. */
export async function fetchPointsPetCatalog(groupId: number) {
  await assertAdmin(groupId);
  return api.eventPetCategories();
}

// --- Item/NPC overrides -----------------------------------------------------
export async function addPointMod(groupId: number, body: unknown) {
  await assertAdmin(groupId);
  const mods = await api.createGroupPointMod(groupId, body);
  revalidate(groupId);
  return mods;
}

export async function editPointMod(groupId: number, modId: number, body: unknown) {
  await assertAdmin(groupId);
  const mods = await api.updateGroupPointMod(groupId, modId, body);
  revalidate(groupId);
  return mods;
}

export async function removePointMod(groupId: number, modId: number) {
  await assertAdmin(groupId);
  const mods = await api.deleteGroupPointMod(groupId, modId);
  revalidate(groupId);
  return mods;
}

// --- Include/exclude lists ----------------------------------------------------
export async function addPointListEntry(groupId: number, body: unknown) {
  await assertAdmin(groupId);
  const entries = await api.createGroupPointListEntry(groupId, body);
  revalidate(groupId);
  return entries;
}

/** The NPCs an item is known to drop from, for the "only from these sources"
 * picker. Read-only, so no revalidate. */
export async function fetchPointItemSources(groupId: number, itemId: number) {
  await assertAdmin(groupId);
  return api.groupPointItemSources(groupId, itemId);
}

export async function removePointListEntry(groupId: number, entryId: number) {
  await assertAdmin(groupId);
  const entries = await api.deleteGroupPointListEntry(groupId, entryId);
  revalidate(groupId);
  return entries;
}

// --- Timed boosts -------------------------------------------------------------
export async function addPointBoost(groupId: number, body: unknown) {
  await assertAdmin(groupId);
  const boosts = await api.createGroupPointBoost(groupId, body);
  revalidate(groupId);
  return boosts;
}

export async function editPointBoost(groupId: number, boostId: number, body: unknown) {
  await assertAdmin(groupId);
  const boosts = await api.updateGroupPointBoost(groupId, boostId, body);
  revalidate(groupId);
  return boosts;
}

export async function removePointBoost(groupId: number, boostId: number) {
  await assertAdmin(groupId);
  const boosts = await api.deleteGroupPointBoost(groupId, boostId);
  revalidate(groupId);
  return boosts;
}

// --- Seasons ------------------------------------------------------------------
export async function addPointSeason(
  groupId: number,
  body: { name: string; start_at: string; end_at: string },
) {
  await assertAdmin(groupId);
  const season = await api.createGroupPointSeason(groupId, body);
  revalidate(groupId);
  return season;
}

export async function removePointSeason(groupId: number, seasonId: number) {
  await assertAdmin(groupId);
  await api.deleteGroupPointSeason(groupId, seasonId);
  revalidate(groupId);
}

// --- Manual adjustments, history, reset ----------------------------------------
export async function adjustPoints(
  groupId: number,
  body: { player_id: number; amount: number; reason: string },
) {
  await assertAdmin(groupId);
  const result = await api.adjustGroupPoints(groupId, body);
  revalidate(groupId);
  return result;
}

export async function loadPointsHistory(
  groupId: number,
  params: { player_id?: number; manual?: boolean; page?: number; limit?: number } = {},
) {
  await assertAdmin(groupId);
  return api.groupPointsHistory(groupId, params);
}

export async function resetGroupPoints(groupId: number) {
  await assertAdmin(groupId);
  const result = await api.resetGroupPoints(groupId);
  revalidate(groupId);
  return result;
}

// --- Autocomplete helpers -------------------------------------------------------
export async function searchPointItems(groupId: number, q: string) {
  await assertAdmin(groupId);
  return api.searchEventItems(q.trim());
}

export async function searchPointNpcs(groupId: number, q: string) {
  await assertAdmin(groupId);
  return api.searchEventNpcs(q.trim());
}

/** Player-name search for the manual adjustment form (site-wide; the backend
 * rejects targets that aren't members of this group). */
export async function searchPointPlayers(groupId: number, q: string) {
  await assertAdmin(groupId);
  const results = await api.search(q.trim());
  return results.players.map((p) => ({ id: p.id, name: p.name }));
}
