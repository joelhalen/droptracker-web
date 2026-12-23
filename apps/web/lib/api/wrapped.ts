/** Year-end Wrapped reads (disc web_api/routes/wrapped.py). */
import {
  GroupWrappedSchema,
  WrappedSchema,
  MyWrappedSchema,
  WrappedMediaSchema,
  type GroupWrapped,
  type Wrapped,
  type MyWrapped,
  type WrappedMedia,
  type WrappedMediaKind,
} from "../wrapped";
import { z } from "zod";
import { ApiError, apiGet, apiSend } from "./_client";
import { DesignStateSchema, DesignSaveSchema, type DesignState, type DesignSave, type WrappedDesign } from "../wrapped-design";

export const WrappedTeaserSchema = z.object({
  exists: z.boolean(),
  year: z.number().nullish(),
  name: z.string().nullish(),
  total_loot: z.number().nullish(),
  persona: z.string().nullish(),
  gif_url: z.string().nullish(),
});
export type WrappedTeaser = z.infer<typeof WrappedTeaserSchema>;

export const wrappedApi = {
  /** Does this player or clan have a stored story, and a line from it? Never
   *  builds one (a profile view must not start a story compute). Public and
   *  cached; null on any failure so a profile never breaks over it. */
  async wrappedTeaser(year: number, kind: "players" | "groups", id: number): Promise<WrappedTeaser | null> {
    try {
      const t = WrappedTeaserSchema.parse(await apiGet(`/wrapped/${year}/${kind}/${id}/teaser`, { revalidate: 600 }));
      return t.exists ? t : null;
    } catch {
      return null;
    }
  },

  /** May this viewer use the clan designer this year? Open to clan admins
   *  once staff open the designer (`designer`), before the stories go public
   *  (`open`); staff always. Older APIs only send `open`. */
  async wrappedOpen(year: number): Promise<boolean> {
    try {
      const r = (await apiGet(`/wrapped/${year}/open`, { authed: true, revalidate: 0 })) as { open?: boolean; designer?: boolean };
      return Boolean(r?.designer ?? r?.open);
    } catch {
      return false;
    }
  },

  /** The clan designer's state: the story (with spares), the saved design,
   *  the soundtrack list and the video's status. Null when the viewer can't
   *  design it (not an admin of the clan, or before launch and not staff). */
  async groupWrappedDesign(year: number, groupId: number): Promise<DesignState | null> {
    try {
      return DesignStateSchema.parse(
        await apiGet(`/wrapped/${year}/groups/${groupId}/design`, { authed: true, revalidate: 0 }),
      );
    } catch (err) {
      if (err instanceof ApiError && [401, 403, 404].includes(err.status)) return null;
      throw err;
    }
  },

  async saveGroupWrappedDesign(year: number, groupId: number, design: WrappedDesign, render: boolean): Promise<DesignSave> {
    return DesignSaveSchema.parse(
      await apiSend("PUT", `/wrapped/${year}/groups/${groupId}/design`, { design, render }),
    );
  },

  /**
   * One player's story, or null when there is none to show: below the
   * activity floor, opted out, or (before launch) not visible to this viewer.
   * Never cached by Next: before launch the answer depends on who is asking,
   * and after it the backend sets its own cache headers.
   */
  async wrapped(
    year: number,
    playerId: number,
    opts: { internalToken?: string } = {},
  ): Promise<Wrapped | null> {
    try {
      return WrappedSchema.parse(
        await apiGet(`/wrapped/${year}/players/${playerId}`, {
          authed: true,
          revalidate: 0,
          internalToken: opts.internalToken,
        }),
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 401)) return null;
      throw err;
    }
  },

  /** One clan's story, or null when there is none to show (a quiet year,
   *  or before launch, not visible to this viewer). */
  async groupWrapped(
    year: number,
    groupId: number,
    opts: { internalToken?: string } = {},
  ): Promise<GroupWrapped | null> {
    try {
      return GroupWrappedSchema.parse(
        await apiGet(`/wrapped/${year}/groups/${groupId}`, {
          authed: true,
          revalidate: 0,
          internalToken: opts.internalToken,
        }),
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 401)) return null;
      throw err;
    }
  },

  /** The signed-in user's accounts and whether each has a story yet. */
  async myWrapped(year: number): Promise<MyWrapped | null> {
    try {
      return MyWrappedSchema.parse(
        await apiGet(`/wrapped/${year}/me`, { authed: true, revalidate: 0 }),
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 401)) return null;
      throw err;
    }
  },

  /** The story's GIF and video: made, on the way, or askable. */
  async wrappedMedia(year: number, playerId: number): Promise<WrappedMedia | null> {
    try {
      return WrappedMediaSchema.parse(
        await apiGet(`/wrapped/${year}/players/${playerId}/media`, { authed: true, revalidate: 0 }),
      );
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 401)) return null;
      throw err;
    }
  },

  /** Ask for the GIF or video. Throws ApiError with the backend's wording. */
  async requestWrappedMedia(year: number, playerId: number, kind: WrappedMediaKind) {
    const out = (await apiSend("POST", `/wrapped/${year}/players/${playerId}/media/${kind}`, {})) as {
      media?: unknown;
    };
    return WrappedMediaSchema.shape.media.parse(out?.media ?? {});
  },
};
