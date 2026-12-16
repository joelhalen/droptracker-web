/** Year-end Wrapped reads (disc web_api/routes/wrapped.py). */
import { WrappedSchema, MyWrappedSchema, type Wrapped, type MyWrapped } from "../wrapped";
import { ApiError, apiGet } from "./_client";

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
};
