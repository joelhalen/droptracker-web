/**
 * Every translation area, merged — for SERVER code only (server components,
 * metadata, server actions, route handlers). Importing this from a client
 * component would ship every Dutch string to the browser; client components
 * import the `useT` of their own area from `lib/i18n/areas/*` instead.
 *
 * Areas split the dictionary so a page's JavaScript carries only the strings
 * of the components on it. Which area a file uses is decided by which
 * `lib/i18n/areas/<area>.ts` it imports; `pnpm i18n:check` verifies that each
 * client file's strings are present in that area (or in `common`).
 */
import type { Dictionary, Locale } from "./core";
import common from "@/locales/nl/common.json";
import home from "@/locales/nl/home.json";
import players from "@/locales/nl/players.json";
import groups from "@/locales/nl/groups.json";
import events from "@/locales/nl/events.json";
import account from "@/locales/nl/account.json";
import activity from "@/locales/nl/activity.json";

export const AREAS = ["common", "home", "players", "groups", "events", "account", "activity"] as const;
export type Area = (typeof AREAS)[number];

const NL: Dictionary = {
  ...activity,
  ...account,
  ...events,
  ...groups,
  ...players,
  ...home,
  ...common,
};

export function serverDictionary(locale: Locale): Dictionary | null {
  return locale === "nl" ? NL : null;
}
