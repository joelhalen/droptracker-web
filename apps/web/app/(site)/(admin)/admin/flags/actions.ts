"use server";

/**
 * Server actions for /admin/flags (web179a). Superadmin only: re-asserted
 * here, and the backend enforces it on every route regardless.
 */
import {
  FeatureFlagPatchSchema,
  FeatureFlagTargetInputSchema,
  type AdminFeatureFlag,
  type FeatureFlagPatch,
  type FeatureFlagTargetInput,
} from "@droptracker/api-types";
import { api } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

const PATH = "/admin/flags";

export async function updateFlag(key: string, patch: FeatureFlagPatch): Promise<AdminFeatureFlag> {
  await requireSuperadmin(PATH);
  return api.adminUpdateFlag(key, FeatureFlagPatchSchema.parse(patch));
}

export async function addFlagTarget(
  key: string,
  target: FeatureFlagTargetInput,
): Promise<AdminFeatureFlag> {
  await requireSuperadmin(PATH);
  return api.adminAddFlagTarget(key, FeatureFlagTargetInputSchema.parse(target));
}

export async function removeFlagTarget(
  key: string,
  type: "user" | "group",
  id: number,
): Promise<AdminFeatureFlag> {
  await requireSuperadmin(PATH);
  return api.adminRemoveFlagTarget(key, type, id);
}
