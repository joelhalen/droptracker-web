"use server";

import { ManualSubmissionSchema, type ManualSubmission } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { getT } from "@/lib/i18n/server";

/**
 * Server Action: validate and forward a manual submission to the Web API.
 *
 * Returns a discriminated result instead of throwing: Next.js redacts thrown
 * Server Action errors in production, which would replace the pipeline's
 * useful rejection reasons ("Item X is not from NPC Y", "held for a group
 * admin to approve", …) with an opaque generic message.
 */
export async function submitDrop(
  input: ManualSubmission,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  try {
    const parsed = ManualSubmissionSchema.parse(input);
    const result = await api.manualSubmit(parsed);
    return { ok: true as const, id: result.id };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    const t = await getT();
    return { ok: false as const, error: t("Couldn't submit. Check your inputs and try again.") };
  }
}

/** Server Action: per-group manual-policy notices for a player (suggestion
 * #45, Phase 3) — the submit form warns before submitting to a clan that
 * holds/disables manual submissions. */
export async function manualPreflight(playerId: number) {
  return api.manualPreflight(playerId);
}

/** Server Action: item-name autocomplete for the submit form's pickers. */
export async function searchItems(q: string) {
  if (q.trim().length < 2) return [];
  return api.searchEventItems(q.trim());
}

/** Server Action: NPC/boss-name autocomplete for the submit form's pickers. */
export async function searchNpcs(q: string) {
  if (q.trim().length < 2) return [];
  return api.searchEventNpcs(q.trim());
}
