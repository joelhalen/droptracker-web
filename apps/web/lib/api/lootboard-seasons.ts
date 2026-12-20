import { apiGet, apiSend, apiSendForm } from "./_client";
import {
  LootboardSeasonStyleSchema,
  LootboardSeasonsListingSchema,
  type LootboardSeasonInput,
  type LootboardSeasonPatch,
  type LootboardSeasonStyle,
  type LootboardSeasonsListing,
} from "@droptracker/api-types";
import { z } from "zod";

/** Seasonal lootboards (web183a). Every call is superadmin-gated by the backend. */
export const lootboardSeasonsApi = {
  async adminLootboardSeasons(): Promise<LootboardSeasonsListing> {
    return LootboardSeasonsListingSchema.parse(
      await apiGet(`/admin/lootboard-seasons`, { authed: true }),
    );
  },

  async adminCreateLootboardSeason(input: LootboardSeasonInput): Promise<LootboardSeasonsListing> {
    return LootboardSeasonsListingSchema.parse(
      await apiSend("POST", `/admin/lootboard-seasons`, input),
    );
  },

  async adminUpdateLootboardSeason(
    id: number,
    patch: LootboardSeasonPatch,
  ): Promise<LootboardSeasonsListing> {
    return LootboardSeasonsListingSchema.parse(
      await apiSend("PUT", `/admin/lootboard-seasons/${id}`, patch),
    );
  },

  async adminDeleteLootboardSeason(
    id: number,
    deleteStyle: boolean,
  ): Promise<LootboardSeasonsListing> {
    const q = deleteStyle ? "?delete_style=1" : "";
    return LootboardSeasonsListingSchema.parse(
      await apiSend("DELETE", `/admin/lootboard-seasons/${id}${q}`, {}),
    );
  },

  /** New board art → a style (resized server-side to 1074x795). */
  async adminUploadLootboardSeasonArt(form: FormData): Promise<LootboardSeasonStyle> {
    return z
      .object({ style: LootboardSeasonStyleSchema })
      .parse(await apiSendForm("POST", `/admin/lootboard-seasons/art`, form)).style;
  },
};
