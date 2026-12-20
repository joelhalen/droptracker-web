"use server";

/**
 * Server actions for /admin/seasonal-boards (web183a). Superadmin only:
 * re-asserted here, and the backend enforces it on every route regardless.
 */
import {
  LootboardSeasonInputSchema,
  LootboardSeasonPatchSchema,
  type LootboardSeasonInput,
  type LootboardSeasonPatch,
  type LootboardSeasonStyle,
  type LootboardSeasonsListing,
} from "@droptracker/api-types";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

const PATH = "/admin/seasonal-boards";

export async function createSeason(input: LootboardSeasonInput): Promise<LootboardSeasonsListing> {
  await requireSuperadmin(PATH);
  return api.adminCreateLootboardSeason(LootboardSeasonInputSchema.parse(input));
}

export async function updateSeason(
  id: number,
  patch: LootboardSeasonPatch,
): Promise<LootboardSeasonsListing> {
  await requireSuperadmin(PATH);
  return api.adminUpdateLootboardSeason(id, LootboardSeasonPatchSchema.parse(patch));
}

export async function deleteSeason(
  id: number,
  deleteStyle: boolean,
): Promise<LootboardSeasonsListing> {
  await requireSuperadmin(PATH);
  return api.adminDeleteLootboardSeason(id, deleteStyle);
}

export async function uploadSeasonArt(form: FormData): Promise<LootboardSeasonStyle> {
  await requireSuperadmin(PATH);
  return api.adminUploadLootboardSeasonArt(form);
}
