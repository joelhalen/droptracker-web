import {
  ApplicationsSchema,
  ApplicationStatSchema,
  PanelPublishedSchema,
  TicketPanelSchema,
  type Applications,
  type ApplicationStat,
  type PanelPublished,
  type TicketPanel,
} from "@droptracker/api-types";
import { apiGet, apiSend } from "./_client";

const base = (groupId: number) => `/groups/${groupId}/applications`;

/** The clan admin "Applications" tab. No mock fallback, like the "Discord
 * server" tab: these are a real server's settings. */
export const applicationsApi = {
  /** Whether to show the tab; any failure hides it. */
  async applicationsAvailable(groupId: number): Promise<boolean> {
    try {
      const r = (await apiGet(`${base(groupId)}/available`, { authed: true, revalidate: 0 })) as {
        available?: boolean;
      };
      return r?.available === true;
    } catch {
      return false;
    }
  },

  async applications(groupId: number): Promise<Applications> {
    return ApplicationsSchema.parse(await apiGet(base(groupId), { authed: true, revalidate: 0 }));
  },

  async applicationStats(groupId: number, query: string): Promise<ApplicationStat[]> {
    const r = (await apiGet(`${base(groupId)}/stats?q=${encodeURIComponent(query)}`, {
      authed: true,
      revalidate: 0,
    })) as { stats?: unknown };
    return ApplicationStatSchema.array().parse(r?.stats ?? []);
  },

  async saveTicketPanel(groupId: number, panel: TicketPanel): Promise<TicketPanel> {
    const { id, ...rest } = panel;
    return TicketPanelSchema.parse(
      await apiSend(
        id ? "PUT" : "POST",
        `${base(groupId)}/panels${id ? `/${encodeURIComponent(id)}` : ""}`,
        { panel: rest },
      ),
    );
  },

  async publishTicketPanel(groupId: number, panelId: string): Promise<PanelPublished> {
    return PanelPublishedSchema.parse(
      await apiSend("POST", `${base(groupId)}/panels/${encodeURIComponent(panelId)}/publish`, {}),
    );
  },

  async deleteTicketPanel(groupId: number, panelId: string): Promise<void> {
    await apiSend("DELETE", `${base(groupId)}/panels/${encodeURIComponent(panelId)}`, {});
  },

  async setTicketsEnabled(groupId: number, enabled: boolean): Promise<void> {
    await apiSend("PUT", `${base(groupId)}/enabled`, { enabled });
  },
};
