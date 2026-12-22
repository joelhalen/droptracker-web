import { apiGet, apiSend, withFallback } from "./_client";
import {
  ToolDirectorySchema,
  ToolListingSchema,
  ToolSectionSchema,
  type ToolDirectory,
  type ToolSectionInput,
  type ToolSectionRow,
  type ToolListing,
  type ToolListingInput,
} from "../tools-directory";
import { mockToolDirectory } from "../mock-data";

export const toolsApi = {
  // --- /tools directory (public read; staff + maintainers edit) ----------
  /** Public. The session is sent so staff and maintainers also get their edit
   * rights and hidden listings. */
  async toolListings(): Promise<ToolDirectory> {
    return withFallback(
      async () => ToolDirectorySchema.parse(await apiGet(`/tools/listings`, { authed: true })),
      () => ToolDirectorySchema.parse(mockToolDirectory()),
    );
  },

  async createToolListing(input: ToolListingInput): Promise<ToolListing> {
    return ToolListingSchema.parse(await apiSend("POST", `/tools/listings`, input));
  },

  async updateToolListing(id: number, patch: Partial<ToolListingInput>): Promise<ToolListing> {
    return ToolListingSchema.parse(await apiSend("PATCH", `/tools/listings/${id}`, patch));
  },

  async deleteToolListing(id: number): Promise<{ ok: true }> {
    await apiSend("DELETE", `/tools/listings/${id}`, {});
    return { ok: true } as const;
  },

  async addToolMaintainer(id: number, userId: number): Promise<ToolListing> {
    return ToolListingSchema.parse(
      await apiSend("POST", `/tools/listings/${id}/maintainers`, { user_id: userId }),
    );
  },

  async removeToolMaintainer(id: number, userId: number): Promise<ToolListing> {
    return ToolListingSchema.parse(
      await apiSend("DELETE", `/tools/listings/${id}/maintainers/${userId}`, {}),
    );
  },

  // --- Sections (web190a; staff only) -------------------------------------
  async createToolSection(input: ToolSectionInput): Promise<ToolSectionRow> {
    return ToolSectionSchema.parse(await apiSend("POST", `/tools/sections`, input));
  },

  async updateToolSection(id: number, patch: Partial<ToolSectionInput>): Promise<ToolSectionRow> {
    return ToolSectionSchema.parse(await apiSend("PATCH", `/tools/sections/${id}`, patch));
  },

  async deleteToolSection(id: number): Promise<{ ok: true }> {
    await apiSend("DELETE", `/tools/sections/${id}`, {});
    return { ok: true } as const;
  },
};
