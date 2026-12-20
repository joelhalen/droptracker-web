"use server";

import { WrappedDesignSchema, type DesignSave, type WrappedDesign } from "@/lib/wrapped-design";
import { api, ApiError } from "@/lib/api";
import { getUser, canAdminGroup } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/** Save a clan's Wrapped design; `render` also queues a fresh video. */
export async function saveWrappedDesign(
  groupId: number,
  year: number,
  design: WrappedDesign,
  render: boolean,
): Promise<Result<DesignSave>> {
  const t = await getT();
  const user = await getUser();
  if (!user || !canAdminGroup(user, groupId)) return { ok: false, error: t("Forbidden: you do not administer this group.") };
  try {
    const data = await api.saveGroupWrappedDesign(year, groupId, WrappedDesignSchema.parse(design), render);
    return { ok: true, data };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, error: err.message };
    return { ok: false, error: (err as Error)?.message ?? t("Something went wrong") };
  }
}
