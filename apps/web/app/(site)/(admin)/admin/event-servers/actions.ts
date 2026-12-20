"use server";

/** Server actions for /admin/event-servers (web184a). Superadmin only, re-checked by the backend. */
import { eventServersApi, type EventServerInput, type EventServersListing } from "@/lib/api/event-servers";
import { requireSuperadmin } from "@/lib/auth";

const PATH = "/admin/event-servers";

export async function saveEventServer(guildId: string, input: EventServerInput): Promise<EventServersListing> {
  await requireSuperadmin(PATH);
  return eventServersApi.save(guildId, input);
}

export async function removeEventServer(guildId: string): Promise<EventServersListing> {
  await requireSuperadmin(PATH);
  return eventServersApi.remove(guildId);
}

export async function applyEventServer(guildId: string, eventId: number): Promise<EventServersListing> {
  await requireSuperadmin(PATH);
  return eventServersApi.apply(guildId, eventId);
}
