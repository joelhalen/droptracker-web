"use server";

import { revalidatePath } from "next/cache";
import { api, ApiError } from "@/lib/api";
import { requireSuperadmin } from "@/lib/auth";

/** Server Action: mark an address reviewed, suspend it, or lift a suspension. */
export async function adminSiteAction(
  siteId: number,
  action: "review" | "suspend" | "unsuspend",
  reason?: string,
): Promise<{ error?: string }> {
  await requireSuperadmin("/admin/sites");
  try {
    await api.adminSiteAction(siteId, action, reason);
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : "That didn't work. Try again." };
  }
  revalidatePath("/admin/sites");
  return {};
}
