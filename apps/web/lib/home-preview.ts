/**
 * Who sees the new homepage (app/(site)/f5) at `/`.
 *
 * Since the public launch that is everyone. What follows is the machinery that
 * staged it (subscribers first), kept because it is also the way back: a
 * setting, not a deploy of old code.
 *
 * The homepage is static: one render serves every visitor, so the page itself
 * cannot ask who is looking. Instead:
 *
 *   1. `/api/me` (the nav's session probe, called on every page) knows the
 *      user. It works out whether they are in the audience and remembers the
 *      answer in the `dt_home` cookie.
 *   2. The middleware sees that cookie on a request for `/` and serves the new
 *      homepage in its place (a rewrite: the URL stays `/`, and both pages stay
 *      static).
 *
 * The cookie is a preference, not a permission: the page it selects is public
 * at /f5 anyway, so nothing is protected by it and it is not signed.
 *
 * Everything here is pure and shared by the route handler, the middleware and
 * the client banner; test/home-preview.test.ts pins the rules.
 */

export const HOME_COOKIE = "dt_home";
/** 30 days; refreshed by every `/api/me` while the visitor stays eligible. */
export const HOME_COOKIE_MAX_AGE = 30 * 24 * 3600;

/** Where the new homepage lives while `/` still defaults to the old one. */
export const NEW_HOME_PATH = "/f5";

/**
 * `everyone`     every visitor, signed in or not (the default since the public
 *                launch on 2026-11-23)
 * `subscribers`  supporters, members of subscribed groups, and staff only: how
 *                it ran for its first weekend
 * `off`          nobody: `/` is the old homepage for all
 *
 * Set `HOMEPAGE_AUDIENCE` to step back without a code change.
 */
export type HomeAudience = "subscribers" | "everyone" | "off";

export function homeAudience(raw: string | undefined): HomeAudience {
  return raw === "subscribers" || raw === "off" ? raw : "everyone";
}

/** The parts of the signed-in user this decision reads. */
export type HomeViewer = {
  is_supporter?: boolean;
  is_superadmin?: boolean;
  is_developer?: boolean;
  /** A group carries `flair` exactly when it has an active subscription. */
  groups?: { flair?: unknown }[];
} | null;

/** In the early audience: a supporter, anyone in a subscribed group, or staff. */
export function isEarlyViewer(me: HomeViewer): boolean {
  if (!me) return false;
  if (me.is_supporter || me.is_superadmin || me.is_developer) return true;
  return (me.groups ?? []).some((g) => g.flair != null);
}

/**
 * What `/api/me` should do to the cookie: the value to set, `null` to clear it,
 * or `undefined` to leave it alone.
 *
 * `classic` is the visitor's own choice to stay on the old homepage and is
 * never overwritten while they remain eligible; it is cleared with everything
 * else once they are not (so it cannot linger and surprise them later).
 */
export function homeCookieUpdate(me: HomeViewer, current: string | undefined): string | null | undefined {
  if (!isEarlyViewer(me)) return current === undefined ? undefined : null;
  if (current === "classic" || current === "new") return undefined;
  return "new";
}

/**
 * The path to serve in place of `pathname`, or null to serve it as it is.
 * Only the site's own `/` is ever swapped: not the Discord Activity's root, and
 * not a group mini-site's.
 */
export function homeRewrite(input: {
  pathname: string;
  host: string | null;
  cookie: string | undefined;
  audience: HomeAudience;
}): string | null {
  if (input.pathname !== "/" || input.audience === "off") return null;
  const host = (input.host ?? "").split(":")[0]!.toLowerCase();
  if (host.startsWith("activity.")) return null;
  if (input.cookie === "classic") return null;
  if (input.audience === "everyone" || input.cookie === "new") return NEW_HOME_PATH;
  return null;
}
