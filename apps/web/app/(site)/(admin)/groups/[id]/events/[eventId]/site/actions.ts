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

function refresh(groupId: number, eventId: number, subdomain?: string) {
  revalidateTag(eventSiteTag(eventId));
  if (subdomain) revalidateTag(`site:${subdomain}`);
  revalidatePath(`/groups/${groupId}/events/${eventId}/site`);
}

export async function claimEventSite(groupId: number, eventId: number, subdomain: string): Promise<EventSiteResult> {
  try {
    const state = await api.claimEventSite(eventId, subdomain.trim().toLowerCase());
    refresh(groupId, eventId, state.site?.subdomain);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}

export async function releaseEventSite(groupId: number, eventId: number, subdomain: string): Promise<EventSiteResult> {
  try {
    const state = await api.releaseEventSite(eventId);
    refresh(groupId, eventId, subdomain);
    return { ok: true, state };
  } catch (err) {
    return fail(err);
  }
}
