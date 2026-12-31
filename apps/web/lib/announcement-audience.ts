import type { AnnouncementAudience } from "@droptracker/api-types";

/** The group that holds every player (backend `GLOBAL_GROUP_ID`). */
export const GLOBAL_GROUP_ID = 2;

/** Same shape the backend's `version_tuple` reads, minus suffixes. */
const VERSION_RE = /^v?\d{1,6}\.\d{1,6}(\.\d{1,6})?$/i;

/** Blank means "no filter", so it is fine too. */
export function versionInputOk(raw: string | null | undefined): boolean {
  const value = (raw ?? "").trim();
  return value === "" || VERSION_RE.test(value);
}

/** Only the filters that are set. */
export function cleanAudience(value: AnnouncementAudience): AnnouncementAudience {
  return Object.fromEntries(
    Object.entries(value)
      .map(([k, v]) => [k, (v ?? "").trim()] as const)
      .filter(([, v]) => v !== ""),
  ) as AnnouncementAudience;
}

export function hasAudienceFilter(value: AnnouncementAudience): boolean {
  return Object.keys(cleanAudience(value)).length > 0;
}
