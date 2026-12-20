import { apiGet, apiSend } from "./_client";
import {
  EventServersListingSchema,
  type EventServerInput,
  type EventServersListing,
} from "../event-servers";

export * from "../event-servers";

/** Event servers (web184a): staff-run Discord servers for global events. Superadmin only. */
export const eventServersApi = {
  async list(): Promise<EventServersListing> {
    return EventServersListingSchema.parse(await apiGet(`/admin/event-servers`, { authed: true }));
  },
  async save(guildId: string, input: EventServerInput): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("PUT", `/admin/event-servers/${encodeURIComponent(guildId)}`, input),
    );
  },
  async remove(guildId: string): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("DELETE", `/admin/event-servers/${encodeURIComponent(guildId)}`, {}),
    );
  },
  async apply(guildId: string, eventId: number): Promise<EventServersListing> {
    return EventServersListingSchema.parse(
      await apiSend("POST", `/admin/event-servers/${encodeURIComponent(guildId)}/apply`, {
        event_id: eventId,
      }),
    );
  },
};
