"use client";

/**
 * Timezone-aware timestamp display for event schedules.
 *
 * Event times are unix seconds (UTC) end-to-end; only the timezone they are
 * *rendered* in varies. Public pages are statically cached and shared across
 * viewers, so server HTML (and the first client paint) always shows UTC with
 * an explicit "UTC" label; after hydration each viewer's browser re-renders
 * the same instant in their own timezone, again with an explicit zone label,
 * so it is never ambiguous which timezone a time is displayed in.
 */

import { useEffect, useState } from "react";
import type { EventScheduleState } from "@droptracker/api-types";
import { scheduleStatusAt } from "@/lib/event-schedule";
import { draftStartState } from "@/lib/events";
import { intlLocale, rich, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

/** True only after hydration — gates browser-timezone rendering. */
function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

const DATE_OPTS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};
const DATETIME_OPTS: Intl.DateTimeFormatOptions = {
  ...DATE_OPTS,
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
};
/** Clock only — for dense lists where the date is already established by a
 * separator above (chat threads, web96a). The tooltip still carries the full
 * UTC form, so the day is never actually ambiguous. */
const TIME_OPTS: Intl.DateTimeFormatOptions = {
  hour: "numeric",
  minute: "2-digit",
};

function fmt(unix: number, opts: Intl.DateTimeFormatOptions, utc: boolean): string {
  return new Intl.DateTimeFormat(undefined, utc ? { ...opts, timeZone: "UTC" } : opts).format(
    new Date(unix * 1000),
  );
}

/** The viewer's IANA zone, e.g. "Europe/Stockholm" (browser only). */
export function viewerZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The viewer's current UTC offset label, e.g. "GMT+2" (browser only). */
export function viewerOffsetLabel(): string {
  const parts = new Intl.DateTimeFormat(undefined, { timeZoneName: "shortOffset" }).formatToParts(
    new Date(),
  );
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

/** "in 3 days" / "5 hours ago" for the largest sensible unit. `locale` defaults
 * to the browser's. */
export function relativeLabel(unix: number, nowMs = Date.now(), locale?: string): string {
  const diffSec = unix - Math.floor(nowMs / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  if (abs < 60) return rtf.format(diffSec, "second");
  if (abs < 3600) return rtf.format(Math.trunc(diffSec / 60), "minute");
  if (abs < 172800) return rtf.format(Math.trunc(diffSec / 3600), "hour");
  return rtf.format(Math.trunc(diffSec / 86400), "day");
}

/** The relative-time locale for a translator: the browser's on the English site
 * (as before), the site language otherwise, so the phrase around it matches. */
function relLocale(t: Translator): string | undefined {
  return t.locale === "en" ? undefined : intlLocale(t.locale);
}

/**
 * One timestamp in the viewer's timezone (UTC until hydration), with a
 * tooltip carrying the UTC form so the two are always cross-checkable.
 * `mode="date"` drops the time (and zone label) for compact contexts.
 */
export function LocalTime({
  unix,
  mode = "datetime",
  className,
}: {
  unix: number | null | undefined;
  mode?: "date" | "datetime" | "time";
  className?: string;
}) {
  const t = useT();
  const mounted = useMounted();
  if (unix == null) return <span className={className}>—</span>;
  const opts = mode === "date" ? DATE_OPTS : mode === "time" ? TIME_OPTS : DATETIME_OPTS;
  const utcFull = `${fmt(unix, DATETIME_OPTS, true)}`;
  return (
    <time
      dateTime={new Date(unix * 1000).toISOString()}
      title={
        mounted ? t("{time} · shown in {zone}", { time: utcFull, zone: viewerZone() }) : utcFull
      }
      className={className}
      suppressHydrationWarning
    >
      {fmt(unix, opts, !mounted)}
    </time>
  );
}

/**
 * An event's scheduled window ("start – end") plus a live hint relating it to
 * the viewer's clock ("starts in 3 days" / "ends in 5 hours" / "ended
 * 2 days ago"). The hint only renders after hydration — it depends on the
 * viewer's clock, which cached server HTML can't know.
 */
export function EventWindow({
  startsAt,
  endsAt,
  status,
  className,
}: {
  startsAt: number | null | undefined;
  endsAt: number | null | undefined;
  status?: "draft" | "active" | "past";
  className?: string;
}) {
  const t = useT();
  const mounted = useMounted();
  const now = Math.floor(Date.now() / 1000);
  const rl = relLocale(t);
  let hint: string | null = null;
  if (mounted) {
    if (status === "past" && endsAt)
      hint = t("ended {when}", { when: relativeLabel(endsAt, now * 1000, rl) });
    else if (startsAt && startsAt > now)
      hint = t("starts {when}", { when: relativeLabel(startsAt, now * 1000, rl) });
    else if (endsAt && endsAt > now)
      hint = t("ends {when}", { when: relativeLabel(endsAt, now * 1000, rl) });
    else if (endsAt && endsAt <= now)
      hint = t("ended {when}", { when: relativeLabel(endsAt, now * 1000, rl) });
  }
  return (
    <span className={className} suppressHydrationWarning>
      {/* A missing half says so in words instead of a lone dash. */}
      {startsAt != null && endsAt != null ? (
        <>
          <LocalTime unix={startsAt} /> – <LocalTime unix={endsAt} />
        </>
      ) : startsAt != null ? (
        rich(t, "<time/> · no end date", { time: () => <LocalTime unix={startsAt} /> })
      ) : endsAt != null ? (
        rich(t, "Until <time/>", { time: () => <LocalTime unix={endsAt} /> })
      ) : (
        t("No dates set")
      )}
      {hint && <span className="opacity-80"> · {hint}</span>}
    </span>
  );
}

/**
 * How an upcoming (draft) event will go live. The events worker starts every
 * draft whose start time has passed, so a start date on a draft is a live
 * timer; this makes that explicit on list cards ("Starts automatically …")
 * instead of reading like a plan. Before hydration it can't compare against
 * the viewer's clock, so any set start renders as the scheduled form.
 */
export function DraftStartNote({
  startsAt,
  className,
}: {
  startsAt: number | null | undefined;
  className?: string;
}) {
  const t = useT();
  const mounted = useMounted();
  const state = draftStartState(
    { status: "draft", starts_at: startsAt ?? null },
    mounted ? Math.floor(Date.now() / 1000) : -Infinity,
  );
  if (state === "manual") {
    return (
      <span className={className}>{t("No start date yet, so it won't start on its own")}</span>
    );
  }
  if (state === "overdue") {
    return (
      <span className={className} suppressHydrationWarning>
        {rich(t, "Start time passed (<time/>). It goes live as soon as setup is finished.", {
          time: () => <LocalTime unix={startsAt} />,
        })}
      </span>
    );
  }
  return (
    <span className={className} suppressHydrationWarning>
      {rich(t, "Starts automatically <time/>", { time: () => <LocalTime unix={startsAt} /> })}
      {mounted && startsAt != null && (
        <span className="opacity-80"> · {relativeLabel(startsAt, undefined, relLocale(t))}</span>
      )}
    </span>
  );
}

/**
 * A slow wall-clock tick. The compiled scoring windows are already in the
 * payload, so a window boundary can flip the badge in place — no refetch, no
 * stale "Scoring live" sitting there until the viewer navigates.
 */
function useSlowTick(active: boolean, everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs]);
  return now;
}

/** Weekday + clock ("Sat, 00:00 UTC") — the compact form for "the next
 * scoring window opens …", where the date is usually days away at most. */
const WEEKDAY_OPTS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
};

/**
 * Live/paused state of a scheduled event's scoring (web82a). A scheduled event
 * stays `active` between its windows — channels, pages and standings all stay
 * up — so without this a paused event looks identical to a running one and
 * players wonder why their drops aren't counting.
 *
 * The open/next answers are re-derived from the compiled windows after
 * hydration: event pages are statically cached, so the server's `scoring_open`
 * can be minutes (or a whole window) stale by the time it reaches a viewer.
 */
export function ScoringWindowBadge({
  schedule,
  status,
  className = "",
}: {
  schedule: EventScheduleState | null | undefined;
  status?: "draft" | "active" | "past";
  className?: string;
}) {
  const t = useT();
  const mounted = useMounted();
  const nowMs = useSlowTick(status === "active" && (schedule?.windows.length ?? 0) > 0);
  if (!schedule || status !== "active") return null;

  const derived =
    mounted && schedule.windows.length
      ? scheduleStatusAt(schedule.windows, Math.floor(nowMs / 1000))
      : null;
  const open = derived ? derived.open : schedule.scoring_open;
  const current = derived ? derived.current : (schedule.current_window ?? null);
  const next = derived ? derived.next : (schedule.next_window ?? null);

  const tone = open
    ? "bg-osrs-green/15 text-osrs-green"
    : "bg-osrs-bronze/25 text-osrs-parchment-dark/80";
  return (
    <span
      className={`${tone} inline-flex min-w-0 flex-wrap items-center gap-x-1 rounded px-1.5 py-0.5 text-xs ${className}`}
      suppressHydrationWarning
    >
      {open ? (
        <>
          <span>{t("● Scoring live")}</span>
          {current && (
            <span className="opacity-80">
              {mounted
                ? t("— window closes {when}", {
                    when: relativeLabel(current.ends_at, nowMs, relLocale(t)),
                  })
                : t("— in a window")}
            </span>
          )}
        </>
      ) : (
        <>
          <span>{t("⏸ Scoring paused")}</span>
          <span className="opacity-80">
            {next
              ? mounted
                ? t("— next window opens {time} ({when})", {
                    time: fmt(next.starts_at, WEEKDAY_OPTS, !mounted),
                    when: relativeLabel(next.starts_at, nowMs, relLocale(t)),
                  })
                : t("— next window opens {time}", {
                    time: fmt(next.starts_at, WEEKDAY_OPTS, !mounted),
                  })
              : t("— no scoring windows left")}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * "18:00 UTC — 7:00 PM your time": makes a schedule's UTC clock concrete for
 * the organizer entering it. Schedules are authored in UTC (game time) on
 * purpose, so this never *replaces* the UTC value — it only translates it.
 * Empty until hydration (the viewer's zone is browser-only).
 */
export function UtcClockNote({ time, className }: { time: string; className?: string }) {
  const t = useT();
  const mounted = useMounted();
  const local = (() => {
    const [rawHh, rawMm] = time.split(":");
    const hh = Number(rawHh);
    const mm = Number(rawMm);
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
    const now = new Date();
    const unix = Math.floor(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hh, mm) / 1000,
    );
    return fmt(unix, { hour: "numeric", minute: "2-digit", timeZoneName: "short" }, false);
  })();
  return (
    <span className={className} suppressHydrationWarning>
      {mounted && local ? t("{time} UTC is {local} your time", { time, local }) : ""}
    </span>
  );
}

/**
 * Form helper for datetime-local inputs: names the timezone values are being
 * entered in. Empty until hydration (the zone is only knowable in-browser).
 */
export function TimezoneNote({ className }: { className?: string }) {
  const t = useT();
  const mounted = useMounted();
  return (
    <span className={className} suppressHydrationWarning>
      {mounted
        ? t(
            "Times are entered in your timezone — {zone} ({offset}). Participants see them converted to their own timezone.",
            { zone: viewerZone(), offset: viewerOffsetLabel() },
          )
        : ""}
    </span>
  );
}

/**
 * A calendar-page date ("23" over "SEP") for timeline rows. UTC until
 * hydration, then the viewer's timezone, like LocalTime; the tooltip carries
 * the full date and time. A missing date renders a dashed "TBD" tile.
 */
export function DateTile({
  unix,
  tone = "default",
}: {
  unix: number | null | undefined;
  tone?: "default" | "live" | "upcoming" | "muted";
}) {
  const t = useT();
  const mounted = useMounted();
  const ring = {
    default: "border-osrs-bronze/40 bg-osrs-surface-2",
    live: "border-osrs-gold/70 bg-osrs-gold/10",
    upcoming: "border-osrs-green/50 bg-osrs-green/10",
    muted: "border-osrs-bronze/20 bg-osrs-surface-1 opacity-70",
  }[tone];
  if (unix == null) {
    return (
      <span
        className="border-osrs-bronze/40 text-osrs-parchment-dark/50 flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed text-[10px] font-semibold tracking-wider"
        title={t("No date set yet")}
      >
        {t("TBD")}
      </span>
    );
  }
  const utc = !mounted;
  const day = fmt(unix, { day: "numeric" }, utc);
  const month = fmt(unix, { month: "short" }, utc).toUpperCase();
  return (
    <time
      dateTime={new Date(unix * 1000).toISOString()}
      title={fmt(unix, DATETIME_OPTS, utc)}
      className={`${ring} flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border leading-none`}
      suppressHydrationWarning
    >
      <span className="text-osrs-parchment text-lg font-bold" suppressHydrationWarning>
        {day}
      </span>
      <span
        className="text-osrs-parchment-dark/70 mt-0.5 text-[10px] font-semibold tracking-wider"
        suppressHydrationWarning
      >
        {month}
      </span>
    </time>
  );
}

/** "ends in 3 days" / "starts in 5 hours" / "ended 2 days ago", after
 * hydration only (it depends on the viewer's clock). Renders nothing before. */
export function RelativeTime({ unix, prefix }: { unix: number | null | undefined; prefix?: string }) {
  const t = useT();
  const mounted = useMounted();
  if (!mounted || unix == null) return null;
  return (
    <span suppressHydrationWarning>
      {prefix ? `${prefix} ` : ""}
      {relativeLabel(unix, undefined, relLocale(t))}
    </span>
  );
}
