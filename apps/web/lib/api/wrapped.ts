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
import { ApiError, apiGet, apiSend } from "./_client";

export const wrappedApi = {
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
