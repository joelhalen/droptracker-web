"use server";
/**
 * Event site address (web186a): claim and release. The Web API does every
 * check (pilot flag, entitlement, live-site limit, name rules, holds); these
 * only forward and refresh the caches the address reads.
 */
import { revalidatePath, revalidateTag } from "next/cache";
import type { EventSiteState } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { eventSiteTag } from "@/lib/api/sites";

export type EventSiteResult = { ok: true; state: EventSiteState } | { ok: false; error: string };

function fail(err: unknown): EventSiteResult {
  if (err instanceof ApiError) return { ok: false, error: err.message };
  return { ok: false, error: "Something went wrong. Please try again." };
}

// basePath is the settings page's own path (the clan or the staff one); only
// paths under those two are refreshed.
function refresh(basePath: string, eventId: number, subdomain?: string) {
  revalidateTag(eventSiteTag(eventId));
  if (subdomain) revalidateTag(`site:${subdomain}`);
  if (/^\/(groups\/\d+|admin)\/events\/\d+\/site$/.test(basePath)) revalidatePath(basePath);
}

export async function claimEventSite(basePath: string, eventId: number, subdomain: string): Promise<EventSiteResult> {
  try {
    const state = await api.claimEventSite(eventId, subdomain.trim().toLowerCase());
    refresh(basePath, eventId, state.site?.subdomain);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}

export async function releaseEventSite(basePath: string, eventId: number, subdomain: string): Promise<EventSiteResult> {
  try {
    const state = await api.releaseEventSite(eventId);
    refresh(basePath, eventId, subdomain);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}
