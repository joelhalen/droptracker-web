import { apiGet, withFallback } from "./_client";
import { GroupAuditSchema, type GroupAudit } from "./types";

/** A clan's own audit log: who changed what on its admin pages. */
export const groupAuditApi = {
  async groupAudit(
    groupId: number,
    params: { category?: string; actor?: string; q?: string; page?: number } = {},
  ): Promise<GroupAudit> {
    const qs = new URLSearchParams();
    if (params.category) qs.set("category", params.category);
    if (params.actor) qs.set("actor_user_id", params.actor);
    if (params.q) qs.set("q", params.q);
    qs.set("page", String(params.page ?? 1));
    return withFallback(
      async () => GroupAuditSchema.parse(await apiGet(`/groups/${groupId}/audit?${qs}`, { authed: true })),
      () => ({ entries: [], actors: [], meta: { page: 1, limit: 50, total: 0 } }),
    );
  },
};
