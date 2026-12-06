import type { DataRemovalRequest } from "@droptracker/api-types";
import { intlLocale, msg, type Translator } from "@/lib/i18n";
import { interpolate, type Vars } from "@/lib/i18n/core";

// i18n-area: account

/** Translate when a translator is given; otherwise the English, filled in. */
function say(t: Translator | undefined, english: string, vars?: Vars): string {
  return t ? t(english, vars) : interpolate(english, vars);
}

/**
 * Pure helpers for the data-removal panels (components/data-removal.tsx),
 * kept here so they are unit-tested without React or Server Actions.
 */

/** OSRS treats space, '_' and '-' as the same character; so does the backend. */
export function namesMatch(typed: string, actual: string): boolean {
  const norm = (s: string) => s.trim().replace(/[ _-]+/g, " ").toLowerCase();
  return actual.length > 0 && norm(typed) === norm(actual);
}

const DATE = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatUtc(unixSeconds: number | null, t?: Translator): string {
  if (!unixSeconds) return "";
  const date = new Date(unixSeconds * 1000);
  if (!t) return `${DATE.format(date)} UTC`;
  const formatted = new Intl.DateTimeFormat(intlLocale(t.locale), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
  return t("{date} UTC", { date: formatted });
}

/** One line describing where a request stands. Pure, so it is unit-tested. */
export function removalStatusText(req: DataRemovalRequest, t?: Translator): string {
  switch (req.status) {
    case "awaiting_verification":
      return say(t, msg("Waiting for you to verify with our staff in your support ticket."));
    case "scheduled":
      return say(
        t,
        msg("Approved. Your data will be removed on {date}. You can still cancel until then."),
        { date: formatUtc(req.purge_after, t) },
      );
    case "completed":
      return req.restorable_until
        ? say(t, msg("Removed. Changed your mind? You can undo this until {date}."), {
            date: formatUtc(req.restorable_until, t),
          })
        : say(t, msg("Removed."));
    case "cancelled":
      return say(t, msg("Cancelled. Nothing was removed."));
    case "rejected":
      return say(t, msg("Not approved. Nothing was removed. See your support ticket for why."));
    case "failed":
      return say(t, msg("Something went wrong while removing this. Our staff have been told."));
    case "restore_requested":
      return say(t, msg("Undo requested. Your data will be restored within the hour."));
    case "restored":
      return say(
        t,
        msg("Restored. The removal was undone (screenshots could not be brought back)."),
      );
    case "restore_failed":
      return say(t, msg("Something went wrong while restoring this. Our staff have been told."));
  }
}

/** A request that blocks asking again: still in progress, or not yet final. */
export function isOpenRemoval(req: DataRemovalRequest | undefined | null): boolean {
  return (
    !!req &&
    (req.status === "awaiting_verification" ||
      req.status === "scheduled" ||
      req.status === "restore_requested")
  );
}

/** What the request's cancel button does right now. */
export function cancelLabel(req: DataRemovalRequest): string {
  return req.status === "completed" ? msg("Undo removal") : msg("Cancel request");
}
