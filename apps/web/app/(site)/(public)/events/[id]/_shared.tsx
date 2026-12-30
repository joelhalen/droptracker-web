/**
 * Shared bits for the event tab pages (Overview / Players / Teams): the
 * auth-aware event load (with the web57a restricted-event AccessDenied / 404
 * branching) and the common header + tab bar. Colocated (not a `layout.tsx`)
 * because each tab page re-fetches only what it needs and the `teams/[teamId]`
 * leaf must keep its own header — matching the groups sub-page convention.
 */
import Link from "next/link";
import type { Route } from "next";
import { notFound } from "next/navigation";
import { api, ApiError, apiErrorCode } from "@/lib/api";
import type { EventDetail, EventSummary } from "@droptracker/api-types";
import { EmojiText } from "@/components/emoji-text";
import { AccessDenied } from "@/components/access-denied";
import { EventWindow, ScoringWindowBadge } from "@/components/local-time";
import { TabNav } from "@/components/tab-nav";
import { msg, type Translator } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Viewer = { players: unknown[] } | null;

/**
 * Load an event for a public tab page. Returns `{ event }` on success, or
 * `{ denied }` (a ready-to-return AccessDenied node) for a restricted event the
 * viewer can't see. Throws `notFound()` for a signed-in 404, rethrows the rest.
 * `returnTo` is the path an anonymous 404 sign-in link comes back to.
 */
export async function loadEventForView(
  eventId: number,
  user: Viewer,
  returnTo: string,
): Promise<{ event: EventDetail } | { denied: React.ReactNode }> {
  const t = await getT();
  try {
    const event = await (user ? api.eventForAdmin(eventId) : api.event(eventId));
    return { event };
  } catch (err) {
    const code = apiErrorCode(err);
    // Legacy code: since web74a a public draft is readable by anyone, so the
    // backend denies only for privacy. Kept because the two repos deploy
    // separately — an older backend can still send this.
    if (code === "event_draft") {
      return {
        denied: (
          <AccessDenied
            title={t("This event isn't live yet")}
            message={t(
              "The organizers haven't published this event, so it's only visible to event admins and members of participating clans. If your clan is taking part, ask a clan admin to add you to the group on DropTracker. Then this page will open right up.",
            )}
            back={{ href: "/events", label: t("Browse events") }}
          />
        ),
      };
    }
    if (code === "event_private") {
      return {
        denied: (
          <AccessDenied
            title={t("This event is private")}
            message={t(
              "The organizers have limited this event to members of participating clans. If your clan is taking part, ask a clan admin to add you to the group on DropTracker to get access.",
            )}
            back={{ href: "/events", label: t("Browse events") }}
          />
        ),
      };
    }
    if (err instanceof ApiError && err.status === 404) {
      if (!user) {
        return {
          denied: (
            <AccessDenied
              title={t("Event not available")}
              message={t(
                "This event doesn't exist, or it's restricted to participants. If someone shared this link with you, sign in with Discord and we'll bring you back here to check your access.",
              )}
              signInReturnTo={returnTo}
              back={{ href: "/events", label: t("Browse events") }}
            />
          ),
        };
      }
      notFound();
    }
    throw err;
  }
}

const STATUS_STYLES: Record<string, string> = {
  draft: "text-osrs-parchment-dark/60",
  active: "text-osrs-green",
  past: "text-osrs-parchment-dark/60",
};

const STATUS_LABELS: Record<string, string> = {
  draft: msg("upcoming"),
  active: msg("active"),
  past: msg("past"),
};

/** Event header (name, status, window, description, draft note) + the
 * Overview / Players / Teams tab bar. Shared by all three tab pages.
 *
 * Takes a summary plus the detail's optional `schedule`: every caller loads
 * the full event, and a scheduled event's live/paused state is the first thing
 * a player needs off this header (web82a). */
export async function EventPageHeader({
  event,
}: {
  event: EventSummary & Partial<Pick<EventDetail, "schedule" | "competition">>;
}) {
  // SOTW/BOTW (web105a): an individual race has no Teams surface; a team race
  // does (its race team table).
  const t = await getT();
  const isCompetition = event.kind === "sotw" || event.kind === "botw";
  const tabs = [
    { href: `/events/${event.id}`, label: t("Overview") },
    { href: `/events/${event.id}/players`, label: t("Players") },
    // matchPrefix keeps Teams active on the /teams/[teamId] drill-down.
    ...(isCompetition && event.competition?.format !== "teams"
      ? []
      : [
          {
            href: `/events/${event.id}/teams`,
            // A free-for-all's teams are its players, ranked: "Teams" would
            // promise groups that do not exist.
            label: event.formation_mode === "solo" ? t("Standings") : t("Teams"),
            matchPrefix: true,
          },
        ]),
  ];
  return (
    <header>
      {event.group_id && (
        <Link
          href={`/groups/${event.group_id}` as Route}
          className="text-osrs-parchment-dark/60 text-sm hover:text-osrs-gold-bright"
        >
          ← {t("Group")}
        </Link>
      )}
      {event.banner_url && (
        <img
          src={event.banner_url}
          alt=""
          className="border-osrs-bronze/30 mt-2 mb-3 aspect-[5/2] w-full max-w-3xl rounded border object-cover"
        />
      )}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-osrs-gold text-3xl font-bold">{event.name}</h1>
        <span className={`text-sm capitalize ${STATUS_STYLES[event.status] ?? ""}`}>
          ● {STATUS_LABELS[event.status] ? t(STATUS_LABELS[event.status]!) : event.status}
        </span>
      </div>
      <p className="text-osrs-parchment-dark/60 mt-1 text-sm">
        <EventWindow startsAt={event.starts_at} endsAt={event.ends_at} status={event.status} />
      </p>
      {/* SOTW/BOTW: the race + its source in one line — a stranger landing
          here should know what's being raced without scrolling. */}
      {isCompetition && event.competition && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-osrs-parchment">
            {event.kind === "sotw" ? `⚔️ ${t("Skill of the Week")}` : `⚔️ ${t("Boss of the Week")}`}
            {raceTarget(event.competition.metric, t)
              ? `: ${raceTarget(event.competition.metric, t)}`
              : ""}
            {event.competition.format === "teams" ? ` · ${t("in teams")}` : ""}
          </span>
          {event.competition.wom ? (
            <a
              href={event.competition.wom.url}
              target="_blank"
              rel="noreferrer"
              className="border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:text-osrs-gold-bright rounded border px-1.5 py-px text-xs"
            >
              {event.competition.source_mode === "created"
                ? t("Created on WiseOldMan ↗")
                : t("Mirrors WiseOldMan ↗")}
            </a>
          ) : (
            <span className="border-osrs-bronze/40 text-osrs-parchment-dark/60 rounded border px-1.5 py-px text-xs">
              {t("Hosted on DropTracker")}
            </span>
          )}
        </p>
      )}
      {/* Scheduled events (web82a) score only inside repeating windows, and
          stay live-but-paused between them — say which, and when the next one
          opens, or a player has no way to tell why nothing is counting. */}
      {(event.schedule || event.has_schedule) && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-osrs-parchment-dark/60">
            ⏱ {event.schedule?.summary ?? event.schedule_summary ?? t("Runs on a recurring schedule")}
          </span>
          <ScoringWindowBadge schedule={event.schedule} status={event.status} />
        </p>
      )}
      {event.description && <EventDescription text={event.description} t={t} />}
      {/* Draft = not started. The page is open to anyone holding the link
          (web74a), so this reads for a stranger too — no "because you're a
          member" claim. */}
      {event.status === "draft" && (
        <p className="border-osrs-gold/30 bg-osrs-gold/10 text-osrs-parchment-dark/90 mt-3 max-w-2xl rounded border px-3 py-2 text-sm">
          {t(
            "This event hasn't started yet, so this is a preview of the board and tasks. Sign up now and you'll be ready the moment it goes live.",
          )}
        </p>
      )}
      {event.kind !== "luck_ladder" && event.kind !== "loot_rush" && <TabNav tabs={tabs} className="mt-4" />}
    </header>
  );
}

/** What a race is for, in the header line. A multi-boss race names its bosses
 * (the backend's `display` is only the first one, which read as a one-boss
 * race). */
function raceTarget(
  metric: {
    kind?: string | null;
    display?: string | null;
    npcs?: string[];
  },
  t: Translator,
): string | null {
  const npcs = metric.kind === "boss" ? (metric.npcs ?? []) : [];
  if (npcs.length > 1) {
    const title = (n: string) => n.replace(/\b\w/g, (c) => c.toUpperCase());
    const shown = npcs.slice(0, 3).map(title).join(", ");
    return npcs.length > 3 ? t("{shown} +{count} more", { shown, count: npcs.length - 3 }) : shown;
  }
  return metric.display ?? null;
}

/** Lines of a description shown before the rest folds away. */
const DESCRIPTION_LINES = 6;

/** Organisers write descriptions with line breaks (rules, dates, links): keep
 * them, let a long link wrap, and fold a long one so the board isn't pushed
 * a screen down. Native <details>, so it stays a server component. */
function EventDescription({ text, t }: { text: string; t: Translator }) {
  const lines = text.trim().split(/\r?\n/);
  const cls = "text-osrs-parchment-dark/80 mt-3 max-w-2xl break-words whitespace-pre-line";
  if (lines.length <= DESCRIPTION_LINES + 2) return (
      <p className={cls}>
        <EmojiText>{lines.join("\n")}</EmojiText>
      </p>
    );
  return (
    <div>
      <p className={cls}>
        <EmojiText>{lines.slice(0, DESCRIPTION_LINES).join("\n")}</EmojiText>
      </p>
      <details className="group">
        <summary className="text-osrs-gold/80 hover:text-osrs-gold-bright mt-1 cursor-pointer list-none text-sm select-none [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">{t("Read the full description")}</span>
          <span className="hidden group-open:inline">{t("Show less")}</span>
        </summary>
        <p className={`${cls} mt-0`}>
          <EmojiText>{lines.slice(DESCRIPTION_LINES).join("\n")}</EmojiText>
        </p>
      </details>
    </div>
  );
}
