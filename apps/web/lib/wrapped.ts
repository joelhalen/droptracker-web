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

const Slide = z.object({
  kind: z.string(),
  score: z.number().optional(),
  index: z.number().optional(),
  /** A clan's custom page ("custom:1"). */
  id: z.string().optional(),
  /** A clan's own words on this page (lib/wrapped-design.ts). */
  copy: z.object({ kicker: z.string().optional(), note: z.string().optional() }).optional(),
});
export type WrappedSlide = z.infer<typeof Slide>;

export const WrappedSchema = z
  .object({
    scope: z.literal("wrapped"),
    version: z.number(),
    year: z.number(),
    through: z.string(),
    complete: z.boolean(),
    calibrated: z.boolean().optional(),
    subject: z.object({ id: z.number(), name: z.string().nullable().optional() }),
    slides: z.array(Slide),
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

// --------------------------------------------------------------------------
// Clan Wrapped (disc services/wrapped_group.py)
// --------------------------------------------------------------------------
const Str = z.string().nullable().optional();

const EventDrops = z.object({
  count: z.number(),
  value: z.number(),
  top: z.array(
    z.object({ item_id: Num, name: Str, value: z.number(), count: z.number(), player: Str }).passthrough(),
  ),
});

/** One event as a clan saw it. Optional blocks appear when they apply:
 *  `finish` for multi-clan events, `winner` for internal ones, `podium` for
 *  competitions, `ehe` only when the event shows effort publicly. */
const GroupEvent = z
  .object({
    id: z.number(),
    name: z.string(),
    kind: Str,
    kind_label: z.string(),
    host: Str,
    hosted: z.boolean(),
    start: Str,
    end: Str,
    finished: z.boolean(),
    multi_clan: z.boolean(),
    teams: z.number(),
    participants: z.number(),
    tasks: z.number(),
    drops: EventDrops,
    mvp: z.object({ name: Str, tasks: z.number() }).optional(),
    ehe: z.object({ total: z.number(), top: z.object({ name: Str, hours: z.number() }) }).optional(),
    finish: z.object({ place: Num, of: z.number(), team: Str }).optional(),
    winner: z.object({ team: Str }).optional(),
    podium: z.array(Str).optional(),
  })
  .passthrough();
export type GroupEvent = z.infer<typeof GroupEvent>;

/** A player's event, as the player Wrapped's Events slide shows it. */
const PlayerEvent = z
  .object({
    id: z.number(),
    name: z.string(),
    kind_label: z.string(),
    host: Str,
    finished: z.boolean().optional(),
    tasks: z.number(),
    drops: EventDrops,
    ehe_hours: Num,
    team: z.object({ name: Str, place: Num, of: z.number() }).optional(),
    individual: z.object({ place: Num, of: z.number() }).optional(),
  })
  .passthrough();
export const PlayerEventsSchema = z
  .object({ count: z.number(), tasks: z.number(), ehe_hours: Num, list: z.array(PlayerEvent) })
  .passthrough();
export type PlayerEvents = z.infer<typeof PlayerEventsSchema>;

const Moment = z
  .object({
    player: Str,
    item_id: z.number(),
    item: Str,
    source: Str,
    date: Str,
    value: z.number(),
    one_in: Num,
    mega: z.boolean(),
    account_label: Str,
    first: z.boolean(),
    clan_first: z.boolean(),
    image_url: Str,
  })
  .passthrough();
export type Moment = z.infer<typeof Moment>;

const SkillXp = z.object({ skill: z.string(), slug: z.string(), xp: z.number() }).passthrough();

const ClanSkills = z
  .object({
    months: z.array(z.string()),
    measured: z.number(),
    xp: z.number(),
    skills: z.array(SkillXp.extend({ top: z.object({ name: Str, xp: z.number() }) })),
    top_xp: z.array(z.object({ name: Str, xp: z.number(), top_skill: Str })),
    levels: z.number(),
    top_levels: z.array(z.object({ name: Str, levels: z.number() })),
    new_99s: z.object({
      count: z.number(),
      top_skill: Str,
      list: z.array(z.object({ name: Str, skill: z.string(), month: z.string() })),
    }),
    maxed: z.array(z.object({ name: Str, month: z.string() })),
  })
  .partial();
export type ClanSkills = z.infer<typeof ClanSkills>;

/** A player's own skilling year (disc services/wrapped_skills.player_skills). */
export const PlayerSkillsSchema = z
  .object({
    months: z.array(z.string()),
    xp: z.number(),
    levels: z.number(),
    skills: z.array(SkillXp),
    new_99s: z.array(z.object({ skill: z.string(), month: z.string() })),
    maxed: z.boolean(),
  })
  .partial()
  .passthrough();
export type PlayerSkills = z.infer<typeof PlayerSkillsSchema>;

export const GroupWrappedSchema = z
  .object({
    scope: z.literal("group_wrapped"),
    version: z.number(),
    year: z.number(),
    through: z.string(),
    complete: z.boolean(),
    subject: z.object({ id: z.number(), name: Str }),
    slides: z.array(Slide),
    facts: z
      .object({
        clan: z
          .object({
            id: z.number(),
            name: Str,
            icon_url: Str,
            members_total: z.number(),
            members_active: z.number(),
            iron_members: Num,
          })
          .passthrough(),
        loot: z
          .object({
            total: z.number(),
            drops: z.number(),
            by_month: z.array(z.object({ period: z.string(), loot: z.number() })).optional(),
            peak_month: z.object({ period: z.string(), loot: z.number() }).nullable().optional(),
            biggest_drops: z
              .array(
                z.object({ player: Str, item_id: Num, item: Str, source: Str, value: z.number(), date: Str, image_url: Str, count: Num }).passthrough(),
              )
              .optional(),
            top_npcs: z.array(z.object({ npc_id: z.number(), name: Str, loot: z.number(), kills: Num }).passthrough()).optional(),
            raid_share: Num,
            ehb: Num,
            item_floor: Num,
            item_floor_mixed: z.boolean().optional(),
            months_missing: z.array(z.string()).optional(),
          })
          .passthrough(),
        members: z.array(z.object({ player_id: z.number(), name: Str, loot: z.number(), share: z.number() })).optional(),
        moments: z.array(Moment).optional(),
        clan_log: z
          .object({
            count: z.number(),
            total: z.number(),
            rarest: z.array(z.object({ item_id: z.number(), item: Str, player: Str, one_in: Num, mega: z.boolean() })),
          })
          .partial()
          .optional(),
        pets: z
          .object({
            total: z.number(),
            kinds: z.number(),
            list: z.array(z.object({ item_id: z.number(), pet: Str, count: z.number(), first: Str, date: Str })),
          })
          .partial()
          .optional(),
        grind: z
          .array(
            z.object({
              player: Str, item_id: z.number(), item: Str, source: Str, kc: z.number(),
              one_in: z.number(), ratio: z.number(), account_label: Str, date: Str,
            }).passthrough(),
          )
          .optional(),
        deaths: z
          .object({
            total: z.number(),
            pvp: z.number(),
            safe: z.number(),
            members: z.number(),
            since: Str,
            planker: z.object({ name: Str, deaths: z.number(), favourite: Str }).nullable(),
            runners_up: z.array(z.object({ name: Str, deaths: z.number() })),
            places: z.array(z.object({ name: Str, deaths: z.number() })),
            foes: z.array(z.object({ name: Str, deaths: z.number() })),
          })
          .partial()
          .optional(),
        skills: ClanSkills.optional(),
        achievements: z.record(z.string(), z.number()).optional(),
        awards: z.array(z.object({ key: z.string(), label: Str, name: Str, value: z.number() }).passthrough()).optional(),
        events: z.array(GroupEvent).optional(),
        habits: z
          .object({ prime_hour: Num, night_share: Num, by_hour: z.array(z.number()).optional(), top_weekday: Str })
          .passthrough()
          .optional(),
        rank: z.object({ position: z.number(), of: z.number(), top_percent: Num }).nullable().optional(),
        persona: z
          .object({ key: z.string(), title: z.string(), blurb: z.string(), reasons: z.array(z.string()) })
          .passthrough()
          .optional(),
      })
      .passthrough(),
    /** Every page the clan has data for (the designer's palette). */
    available: z.array(Slide).optional(),
    /** The clan's design, applied when the story is drawn. */
    design: z.unknown().optional(),
    /** The soundtrack the clan picked (null: none). */
    music: z.object({ slug: z.string(), name: z.string(), mood: z.string().optional(), url: z.string().nullable() }).nullable().optional(),
  })
  .passthrough();
export type GroupWrapped = z.infer<typeof GroupWrappedSchema>;
export type GroupWrappedFacts = GroupWrapped["facts"];
export type AnyWrapped = Wrapped | GroupWrapped;

export function isGroupWrapped(w: AnyWrapped): w is GroupWrapped {
  return w.scope === "group_wrapped";
}

export const MyWrappedSchema = z.object({
  year: z.number(),
  public: z.boolean(),
  staff: z.boolean(),
  accounts: z.array(z.object({ player_id: z.number(), name: z.string().nullable(), ready: z.boolean() })),
  clans: z
    .array(z.object({ group_id: z.number(), name: z.string().nullable(), icon_url: z.string().nullable().optional() }))
    .optional()
    .default([]),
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
  custom: 7000,
  habits: 7000,
  best_day: 5500,
  pbs: 6000,
  collection: 6000,
  events: 8000,
  persona: 7500,
  summary: 9000,
  // Clan stories
  mvps: 7500,
  biggest_drops: 8000,
  moments: 9500,
  clan_log: 7500,
  achievements: 6500,
  awards: 8500,
  event: 9000,
  grind: 9000,
  deaths: 8500,
  skills: 8000,
  skill_leaders: 8000,
  nines: 8000,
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
export const skillIcon = (slug: string | null | undefined) => (slug ? `/img/metrics/${slug}.png` : null);

/** 1_234_567_890 -> "1.23B", 45_600_000 -> "45.6M", 98_765 -> "98.8K". */
export function formatXp(xp: number): string {
  if (xp >= 1e9) return `${Math.round(xp / 1e7) / 100}B`;
  if (xp >= 1e6) return `${Math.round(xp / 1e5) / 10}M`;
  if (xp >= 1e3) return `${Math.round(xp / 100) / 10}K`;
  return String(Math.round(xp));
}
