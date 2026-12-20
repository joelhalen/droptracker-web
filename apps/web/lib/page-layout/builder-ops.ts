/**
 * Server side of the page builder (web137a): group pages, member profile
 * layouts and players' own profiles. Called by the /api/page-builder route.
 *
 * Not Server Actions on purpose: Next runs a page's Server Actions one at a
 * time, so a slow site-wide one (the notices or support inbox load) would
 * hold up every autosave behind it. A plain route has no queue.
 *
 * Results are discriminated rather than thrown so the builder can show the
 * backend's own validation text ("Block 3 (Buttons): links must start with
 * https://"). The Web API does every permission and entitlement check; the
 * guard here only stops obviously wrong callers early.
 */
import { revalidatePath, revalidateTag } from "next/cache";
import type { LayoutBuilderState, LayoutScope, PageLayout } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { layoutTag } from "@/lib/api/page-layouts";
import { eventSiteTag } from "@/lib/api/sites";
import { canAdminGroup, getUser } from "@/lib/auth";

export type BuilderResult = { ok: true; state: LayoutBuilderState } | { ok: false; error: string; code?: string };

function fail(err: unknown): BuilderResult {
  if (err instanceof ApiError) {
    const code = typeof err.problem?.code === "string" ? err.problem.code : undefined;
    return { ok: false, error: err.message, code };
  }
  return { ok: false, error: "Something went wrong. Please try again." };
}

async function guard(scope: LayoutScope, id: number): Promise<string | null> {
  const user = await getUser();
  if (!user) return "Your session has ended. Sign in again to keep editing.";
  // Event scope (web186a): `id` is an event, not a group. The Web API's
  // event-site check (host group admins and event managers) is the gate.
  if ((scope === "group" || scope === "member_default") && !canAdminGroup(user, id)) {
    return "You don't administer this group.";
  }
  return null;
}

async function revalidateEventSite(eventId: number) {
  revalidateTag(eventSiteTag(eventId));
  // The address's resolve (which carries the published flag) is cached by
  // subdomain; look it up so a first publish shows at once.
  const state = await api.eventSiteState(eventId).catch(() => null);
  if (state?.site) revalidateTag(`site:${state.site.subdomain}`);
}

function revalidateLive(scope: LayoutScope, id: number) {
  if (scope === "group") {
    revalidateTag(layoutTag("group", id));
    revalidatePath(`/groups/${id}`);
  } else if (scope === "player") {
    revalidateTag(layoutTag("player", id));
    revalidatePath(`/players/${id}`);
  }
  // event: revalidateEventSite (async, awaited by publish/unpublish).
  // member_default: each member's profile re-reads its layout within its
  // 30s cache window; there is no per-group tag over every member.
}

export async function saveDraft(
  scope: LayoutScope,
  id: number,
  layout: PageLayout,
): Promise<BuilderResult> {
  try {
    const denied = await guard(scope, id);
    if (denied) return { ok: false, error: denied };
    return { ok: true, state: await api.saveLayoutDraft(scope, id, layout) };
  } catch (err) {
    return fail(err);
  }
}

export async function publish(scope: LayoutScope, id: number): Promise<BuilderResult> {
  try {
    const denied = await guard(scope, id);
    if (denied) return { ok: false, error: denied };
    const state = await api.publishLayout(scope, id);
    revalidateLive(scope, id);
    if (scope === "event") await revalidateEventSite(id);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}

export async function unpublish(scope: LayoutScope, id: number): Promise<BuilderResult> {
  try {
    const denied = await guard(scope, id);
    if (denied) return { ok: false, error: denied };
    const state = await api.unpublishLayout(scope, id);
    revalidateLive(scope, id);
    if (scope === "event") await revalidateEventSite(id);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}

export async function discard(scope: LayoutScope, id: number): Promise<BuilderResult> {
  try {
    const denied = await guard(scope, id);
    if (denied) return { ok: false, error: denied };
    return { ok: true, state: await api.discardLayoutDraft(scope, id) };
  } catch (err) {
    return fail(err);
  }
}

/** Boss-name autocomplete for the boss leaderboard block. */
export async function searchBuilderNpcs(q: string) {
  if (q.trim().length < 2) return [];
  return api.searchEventNpcs(q.trim()).catch(() => []);
}

export type BuilderOp = "save" | "publish" | "unpublish" | "discard";

export async function runBuilderOp(
  op: BuilderOp,
  scope: LayoutScope,
  id: number,
  layout?: PageLayout,
): Promise<BuilderResult> {
  switch (op) {
    case "save":
      return layout ? saveDraft(scope, id, layout) : { ok: false, error: "Nothing to save." };
    case "publish":
      return publish(scope, id);
    case "unpublish":
      return unpublish(scope, id);
    case "discard":
      return discard(scope, id);
  }
}
