/**
 * Year-end Wrapped: the payload shape and the small pure helpers the story,
 * the capture page and the tests share.
 *
 * The backend (disc services/wrapped.py) decides everything a player is told,
 * including which slides make their story and in what order. This side only
 * draws them. The schema is deliberately loose (passthrough + optional): a
 * story is an archive, so a later payload version may add facts, and an older
 * renderer must draw what it knows and skip the rest.
 */
import { z } from "zod";

const Num = z.number().nullable().optional();

const LuckLine = z
  .object({
    npc_id: z.number(),
    npc_name: z.string().nullable().optional(),
    item_id: z.number(),
    item_name: z.string().nullable().optional(),
    kills: z.number(),
    rate: Num,
    expected: z.number(),
    received: z.number(),
    one_in: Num,
    probability: Num,
  })
  .passthrough();

export const WrappedSchema = z
  .object({
    scope: z.literal("wrapped"),
    version: z.number(),
    year: z.number(),
    through: z.string(),
    complete: z.boolean(),
    calibrated: z.boolean().optional(),
    subject: z.object({ id: z.number(), name: z.string().nullable().optional() }),
    slides: z.array(z.object({ kind: z.string(), score: z.number().optional() })),
    facts: z
      .object({
        loot: z
          .object({
            total: z.number(),
            drops: z.number(),
            by_month: z.array(z.object({ period: z.string(), loot: z.number() })).optional(),
            peak_month: z.object({ period: z.string(), loot: z.number() }).nullable().optional(),
            biggest_drop: z
              .object({
                item_id: Num,
                item_name: z.string().nullable().optional(),
                npc_id: Num,
                npc_name: z.string().nullable().optional(),
                total_value: z.number(),
                quantity: Num,
                date: z.string().nullable().optional(),
                image_url: z.string().nullable().optional(),
                kill_count: Num,
              })
              .passthrough()
              .nullable()
              .optional(),
            top_items: z.array(z.object({ item_id: z.number(), name: z.string().nullable().optional(), loot: z.number() }).passthrough()).optional(),
            top_npcs: z.array(z.object({ npc_id: z.number(), name: z.string().nullable().optional(), loot: z.number(), kills: Num }).passthrough()).optional(),
            unique_bosses: Num,
            kills_tracked: Num,
          })
          .passthrough(),
        rank: z
          .object({ position: z.number(), of: z.number(), top_percent: Num })
          .nullable()
          .optional(),
        habits: z
          .object({
            days_active: Num,
            longest_streak: z.object({ days: z.number(), start: z.string(), end: z.string() }).optional(),
            best_day: z.object({ date: z.string(), loot: z.number(), drops: z.number() }).optional(),
            first_day: z.string().optional(),
            last_day: z.string().optional(),
            prime_hour: Num,
            timezone: z.string().optional(),
            top_weekday: z.string().optional(),
            by_hour: z.array(z.number()).optional(),
            weekend_share: Num,
            night_share: Num,
          })
          .passthrough()
          .optional(),
        luck: z
          .object({
            expected: Num,
            received: Num,
            ratio: Num,
            percentile: Num,
            basis: z.enum(["players", "rates"]).optional(),
            driest: LuckLine.optional(),
            spooned: LuckLine.optional(),
          })
          .passthrough()
          .optional(),
        milestones: z.record(z.string(), z.any()).optional(),
        clan: z
          .object({ groups: z.array(z.object({ id: z.number(), name: z.string() })) })
          .optional(),
        character: z
          .object({
            current: z.string().optional(),
            then: z.object({ fingerprint: z.string(), date: z.string().nullable() }).optional(),
            now: z.object({ fingerprint: z.string(), date: z.string().nullable() }).optional(),
          })
          .optional(),
        persona: z
          .object({
            key: z.string(),
            title: z.string(),
            blurb: z.string(),
            reasons: z.array(z.string()),
          })
          .passthrough()
          .optional(),
      })
      .passthrough(),
  })
  .passthrough();

export type Wrapped = z.infer<typeof WrappedSchema>;
export type WrappedFacts = Wrapped["facts"];
export type LuckLine = z.infer<typeof LuckLine>;

export const MyWrappedSchema = z.object({
  year: z.number(),
  public: z.boolean(),
  staff: z.boolean(),
  accounts: z.array(z.object({ player_id: z.number(), name: z.string().nullable(), ready: z.boolean() })),
});
export type MyWrapped = z.infer<typeof MyWrappedSchema>;

export const WRAPPED_MEDIA_KINDS = ["video", "gif"] as const;
export type WrappedMediaKind = (typeof WRAPPED_MEDIA_KINDS)[number];

const MediaEntry = z.object({
  status: z.enum(["queued", "rendering", "done", "failed"]),
  url: z.string().nullable().optional(),
});
export type WrappedMediaEntry = z.infer<typeof MediaEntry>;

export const WrappedMediaSchema = z.object({
  media: z.object({ video: MediaEntry.optional(), gif: MediaEntry.optional() }),
  can_request: z.boolean(),
});
export type WrappedMedia = z.infer<typeof WrappedMediaSchema>;

/** Still worth asking the server about: it will change by itself. */
export function mediaPending(media: WrappedMedia["media"]): boolean {
  return Object.values(media).some((m) => m && (m.status === "queued" || m.status === "rendering"));
}

/** How long each slide stays up in the web story (ms). Slides with more to
 *  read get longer. The capture reel uses the same numbers, so the video
 *  paces exactly like the story. */
export const SLIDE_MS: Record<string, number> = {
  intro: 4500,
  total_loot: 6000,
  monthly: 6500,
  biggest_drop: 7000,
  top_bosses: 6500,
  luck: 7000,
  driest: 7500,
  spooned: 7500,
  pets: 6500,
  habits: 7000,
  best_day: 5500,
  pbs: 6000,
  collection: 6000,
  persona: 7500,
  summary: 9000,
};
export const DEFAULT_SLIDE_MS = 6000;

export function slideMs(kind: string): number {
  return SLIDE_MS[kind] ?? DEFAULT_SLIDE_MS;
}

/** 0..1 progress of an animation that starts at `start` ms and lasts `dur`,
 *  eased out. Everything in the story animates through this, driven by one
 *  clock, which is what makes a captured frame exact. */
export function prog(t: number, start = 0, dur = 600): number {
  if (dur <= 0) return t >= start ? 1 : 0;
  const x = Math.min(1, Math.max(0, (t - start) / dur));
  return 1 - Math.pow(1 - x, 3);
}

/** A whole number counted up from 0 as `p` goes 0..1. */
export function countUp(value: number, p: number): number {
  return Math.round(value * Math.min(1, Math.max(0, p)));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
];

/** "2026-03" -> "Mar" (short) or "March". */
export function monthLabel(period: string, long = false): string {
  const m = Number(period.slice(5, 7));
  if (!m) return period;
  return (long ? MONTHS_LONG : MONTHS)[m - 1] ?? period;
}

/** "2026-03-28" -> "March 28". */
export function dayLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  if (!m || !d) return iso;
  return `${MONTHS_LONG[m - 1] ?? ""} ${d}`;
}

/** 20 -> "8 PM", 0 -> "12 AM". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h < 12 ? "AM" : "PM";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve} ${suffix}`;
}

/** 74_300 ms -> "1:14.3". OSRS kill-time style. */
export function formatMs(ms: number): string {
  const total = Math.max(0, Math.round(ms / 100)) / 10;
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  const whole = Math.floor(seconds);
  const tenth = Math.round((seconds - whole) * 10);
  const ss = String(whole).padStart(2, "0");
  return tenth ? `${minutes}:${ss}.${tenth}` : `${minutes}:${ss}`;
}

/** "Since August" for a source that only began part way through the year. */
export function sinceLabel(since: string | null | undefined): string | null {
  if (!since) return null;
  return `Since ${monthLabel(since, true)}`;
}

/** The luck headline, worded for what the percentile actually measures. */
export function luckHeadline(percentile: number, basis: "players" | "rates" | undefined): string {
  const pct = Math.round(percentile);
  if (basis === "players") {
    return pct >= 50
      ? `Luckier than ${pct}% of DropTracker players`
      : `Drier than ${100 - pct}% of DropTracker players`;
  }
  return pct >= 50
    ? `Luckier than ${pct}% of players would have been`
    : `Drier than ${100 - pct}% of players would have been`;
}

export const itemIcon = (id: number | null | undefined) => (id ? `/img/itemdb/${id}.png` : null);
export const npcIcon = (id: number | null | undefined) => (id ? `/img/npcdb/${id}.png` : null);
