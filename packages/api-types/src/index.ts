/**
 * Shared Web API v1 contract.
 *
 * The OpenAPI document (`openapi.json`) is the single source of truth; running
 * `pnpm gen` regenerates `src/generated/openapi.ts` via openapi-typescript.
 *
 * This module additionally exports hand-authored Zod schemas. They mirror the
 * OpenAPI components and are used for runtime validation on the BFF boundary
 * and for React Hook Form on the client (FRONTEND_PLAN.md §4 "Forms/validation").
 */
import { z } from "zod";
export * from "./luck-ladder";
import {
  GroupEntitlementsSchema,
  TierEntitlementsSchema,
  UserEntitlementsSchema,
} from "./entitlements";
import { GroupFlairSchema, TierFlairSchema } from "./tier-flair";
import { StandoutsSchema } from "./group-stats";

/** Time partitions supported by the leaderboard API (FRONTEND_PLAN.md §6.5). */
export const PeriodSchema = z
  .string()
  .regex(/^(all|\d{6}|\d{4}W\d{2}|\d{8})$/i, "Expected all | YYYYMM | YYYYWW | YYYYMMDD");
export type Period = z.infer<typeof PeriodSchema>;

export const MoneySchema = z.object({
  value: z.number().int(),
  value_formatted: z.string(),
});
export type Money = z.infer<typeof MoneySchema>;

export const PageMetaSchema = z.object({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
});
export type PageMeta = z.infer<typeof PageMetaSchema>;

/** Must stay in lockstep with BADGE_TONES in apps/web/components/ui.tsx. */
export const BadgeToneSchema = z.enum([
  "gold",
  "green",
  "red",
  "neutral",
  "purple",
  "sky",
  "ember",
  "bronze",
]);
export type BadgeTone = z.infer<typeof BadgeToneSchema>;

/** Compact chip embedded on leaderboard rows (server sends up to 6; the UI
 * shows the first few with a "+N" overflow). `context` carries the award's
 * specifics (day / npc / team size) so chips can read "Daily Loot Champion
 * (Jul 3, 2026)" rather than looking identical across players. */
export const CompactBadgeSchema = z.object({
  key: z.string(),
  label: z.string(),
  tone: BadgeToneSchema.catch("neutral"),
  emoji: z.string().nullable().optional(),
  icon_url: z.string().nullable().optional(),
  count: z.number().int().optional(),
  context: z.record(z.unknown()).nullable().optional(),
});
export type CompactBadge = z.infer<typeof CompactBadgeSchema>;

/** A player's badge award as shown on their profile. */
export const PlayerBadgeSchema = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  description: z.string(),
  icon_url: z.string().nullable().optional(),
  icon_emoji: z.string().nullable().optional(),
  tone: BadgeToneSchema.catch("neutral"),
  semantic: z.enum(["permanent", "held"]),
  status: z.enum(["active", "lost", "revoked"]),
  awarded_at_ts: z.number().int().nullable(),
  lost_at_ts: z.number().int().nullable().optional(),
  context: z.record(z.unknown()).nullable().optional(),
});
export type PlayerBadge = z.infer<typeof PlayerBadgeSchema>;

export const BadgeDefinitionSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  icon_url: z.string().nullable().optional(),
  icon_emoji: z.string().nullable().optional(),
  tone: BadgeToneSchema.catch("neutral"),
  semantic: z.enum(["permanent", "held"]),
});
export type BadgeDefinition = z.infer<typeof BadgeDefinitionSchema>;

export const AdminBadgeSchema = BadgeDefinitionSchema.extend({
  active: z.boolean(),
  automatic: z.boolean(),
  criteria: z.string().nullable().optional(),
  active_awards: z.number().int().default(0),
});
export type AdminBadge = z.infer<typeof AdminBadgeSchema>;

export const AdminBadgeInputSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_]+$/, "snake_case identifier"),
  name: z.string().min(1).max(100),
  description: z.string().min(1).max(300),
  tone: BadgeToneSchema,
  semantic: z.enum(["permanent", "held"]).default("permanent"),
  icon_url: z.string().max(512).optional(),
  icon_emoji: z.string().max(16).optional(),
  active: z.boolean().default(true),
});
export type AdminBadgeInput = z.infer<typeof AdminBadgeInputSchema>;

// --- Item value overrides (post-submission "component of X, worth Y" rules) ---
export const ItemValueComponentSchema = z.object({
  item_id: z.number().int().nullable().optional(),
  item_name: z.string(),
  quantity: z.number().int(),
  /** Present on API reads: ``/img/itemdb/{id}.png``. */
  icon_url: z.string().nullable().optional(),
});
export type ItemValueComponent = z.infer<typeof ItemValueComponentSchema>;

/** One override row from the admin list (includes a live computed preview). */
export const ItemValueOverrideSchema = z.object({
  id: z.number().int(),
  item_id: z.number().int().nullable(),
  item_name: z.string(),
  icon_url: z.string().nullable().optional(),
  divisor: z.number().int(),
  flat_bonus: z.number().int(),
  fallback_value: z.number().int(),
  components: z.array(ItemValueComponentSchema),
  description: z.string().nullable().optional(),
  active: z.boolean(),
  updated_at: z.string().nullable().optional(),
  computed_value: z.number().int().nullable().optional(),
});
export type ItemValueOverride = z.infer<typeof ItemValueOverrideSchema>;

export const ItemValueComponentInputSchema = z.object({
  item_id: z.number().int().nullable().optional(),
  item_name: z.string().min(1).max(125),
  quantity: z
    .number()
    .int()
    .refine((n) => n !== 0, "quantity must be non-zero"),
});
export type ItemValueComponentInput = z.infer<typeof ItemValueComponentInputSchema>;

/** Create/update payload for an override. */
export const ItemValueOverrideInputSchema = z.object({
  item_id: z.number().int().nullable().optional(),
  item_name: z.string().min(1).max(125),
  divisor: z.number().int().min(1).default(1),
  flat_bonus: z.number().int().default(0),
  fallback_value: z.number().int().min(0).default(0),
  components: z.array(ItemValueComponentInputSchema).default([]),
  description: z.string().max(255).optional(),
  active: z.boolean().default(true),
});
export type ItemValueOverrideInput = z.infer<typeof ItemValueOverrideInputSchema>;

/** Item search hit for the component picker. */
export const ItemSearchResultSchema = z.object({
  item_id: z.number().int(),
  item_name: z.string(),
});
export type ItemSearchResult = z.infer<typeof ItemSearchResultSchema>;

/** Public /item-values row: live valuation + human-readable formula. */
export const PublicItemValueSchema = z.object({
  item_id: z.number().int().nullable(),
  item_name: z.string(),
  icon_url: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  formula: z.string(),
  components: z.array(ItemValueComponentSchema),
  value: MoneySchema,
  priced: z.boolean(),
});
export type PublicItemValue = z.infer<typeof PublicItemValueSchema>;

export const LeaderboardEntrySchema = z.object({
  rank: z.number().int(),
  id: z.number().int(),
  name: z.string(),
  loot: MoneySchema,
  delta: z.number().int().optional(),
  badges: z.array(CompactBadgeSchema).optional(),
  /** Group tier flair (groups board only; present for subscribed groups). */
  flair: GroupFlairSchema.optional(),
  /** Player's game mode when known (player boards only). Open string so a
   * mode added backend-side never fails validation. */
  account_type: z.string().optional(),
});
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;

export const LeaderboardPageSchema = z.object({
  period: z.string(),
  scope: z.string(),
  /** Echo of the `account_type` filter; absent on the unfiltered board. */
  account_type: z.string().optional(),
  entries: z.array(LeaderboardEntrySchema),
  meta: PageMetaSchema,
});
export type LeaderboardPage = z.infer<typeof LeaderboardPageSchema>;

// --- Homepage supporters wall (/supporters) -------------------------------
/** A clan whose live subscription pool covers a paid tier. `since` is the unix
 *  timestamp of its most recent contribution; `flair` present for flaired tiers. */
export const SupporterGroupSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  tier_name: z.string(),
  member_count: z.number().int(),
  since: z.number().int().nullable(),
  flair: GroupFlairSchema.optional(),
});
export type SupporterGroup = z.infer<typeof SupporterGroupSchema>;

/** An individual with a live paid supporter subscription, represented by a
 *  public (non-hidden) linked player so the card can link to a profile. */
export const SupporterPlayerSchema = z.object({
  user_id: z.number().int(),
  player_id: z.number().int(),
  name: z.string(),
  since: z.number().int().nullable(),
});
export type SupporterPlayer = z.infer<typeof SupporterPlayerSchema>;

export const SupportersSchema = z.object({
  groups: z.array(SupporterGroupSchema),
  players: z.array(SupporterPlayerSchema),
});
export type Supporters = z.infer<typeof SupportersSchema>;

export const PlayerSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  global_rank: z.number().int().optional(),
  total_loot: MoneySchema.optional(),
});
export type PlayerSummary = z.infer<typeof PlayerSummarySchema>;

export const SubmissionSchema = z.object({
  id: z.number().int(),
  type: z.enum(["drop", "clog", "pb", "ca", "pet", "level", "quest"]),
  label: z.string(),
  value: MoneySchema.optional(),
  quantity: z.number().int().optional(),
  /** Item/NPC icon (`/img/itemdb/{id}.png` or `/img/npcdb/{id}.png`), not a proof screenshot. */
  image_url: z.string().optional(),
  /** Dropped/logged item id — links the label to `/items/{id}` where present. */
  item_id: z.number().int().nullable().optional(),
  /** Source NPC id — links the NPC name to `/npcs/{id}` where present. */
  npc_id: z.number().int().nullable().optional(),
  npc_name: z.string().nullable().optional(),
  /** Who received this submission — populated on group-scope listings. */
  player_id: z.number().int().nullable().optional(),
  player_name: z.string().nullable().optional(),
  ts: z.number().int(),
});
export type Submission = z.infer<typeof SubmissionSchema>;

export const GroupMembershipSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  /** Group tier flair, present for subscribed groups. */
  flair: GroupFlairSchema.optional(),
});
export type GroupMembership = z.infer<typeof GroupMembershipSchema>;

/** Most-farmed NPC this month (loot + drop count) for a player or group. */
export const TopBossSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  loot: MoneySchema,
  drops: z.number().int(),
});
export type TopBoss = z.infer<typeof TopBossSchema>;

export const GroupTopPlayerSchema = z.object({
  rank: z.number().int(),
  id: z.number().int(),
  name: z.string(),
  loot: MoneySchema,
});
export type GroupTopPlayer = z.infer<typeof GroupTopPlayerSchema>;

/** Fastest kill time per boss held by a group member. */
export const GroupRecordSchema = z.object({
  npc_id: z.number().int(),
  boss: z.string(),
  time_ms: z.number().int(),
  time_display: z.string(),
  team_size: z.string(),
  holder: z.object({ id: z.number().int(), name: z.string() }),
  date_ts: z.number().int(),
});
export type GroupRecord = z.infer<typeof GroupRecordSchema>;

export const PersonalBestSummarySchema = z.object({
  /** Row id, needed to fetch the loadout the time was set with. */
  pb_id: z.number().int().optional(),
  npc_id: z.number().int(),
  boss: z.string(),
  time_ms: z.number().int(),
  time_display: z.string(),
  /** Set with precise timing off: whole seconds, counted as the slowest tick. */
  approximate: z.boolean().optional(),
  team_size: z.string(),
  date_ts: z.number().int(),
});
export type PersonalBestSummary = z.infer<typeof PersonalBestSummarySchema>;

/** One slot of a collection log page, obtained or not. */
export const CollectionLogItemSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  quantity: z.number().int(),
  obtained: z.boolean(),
});
export type CollectionLogItem = z.infer<typeof CollectionLogItemSchema>;

export const CollectionLogPageSchema = z.object({
  name: z.string(),
  obtained: z.number().int(),
  total: z.number().int(),
  items: z.array(CollectionLogItemSchema),
});
export type CollectionLogPage = z.infer<typeof CollectionLogPageSchema>;

export const CollectionLogTabSchema = z.object({
  name: z.string(),
  obtained: z.number().int(),
  total: z.number().int(),
  pages: z.array(CollectionLogPageSchema),
});
export type CollectionLogTab = z.infer<typeof CollectionLogTabSchema>;

/** What the player's own submission adds to a slot, when one exists for it. */
export const CollectionLogDetailSchema = z.object({
  /** When they unlocked it. Absent for anything the interface scrape backfilled. */
  ts: z.number().int().nullable(),
  /** Screenshot from the submission, already filtered to URLs we still host. */
  image_url: z.string().nullable(),
});
export type CollectionLogDetail = z.infer<typeof CollectionLogDetailSchema>;

export const PlayerCollectionLogSchema = z.object({
  player_id: z.number().int(),
  /** What the game reports; correct even when our structure lags a game update. */
  slots: z.number().int().nullable(),
  slots_total: z.number().int().nullable(),
  /**
   * What we can account for against the structure we know, counting slot
   * instances — an item on six pages fills six of them, exactly as in game.
   */
  obtained: z.number().int(),
  total: z.number().int(),
  /** Distinct items, which is the only figure comparable with `slots`. */
  obtained_unique: z.number().int(),
  /** Recorded items the structure does not define — a sign it needs re-syncing. */
  unknown_recorded: z.number().int(),
  has_structure: z.boolean(),
  tabs: z.array(CollectionLogTabSchema),
  /**
   * Slot id (as a string key) -> what a submission can say about it. Sparse:
   * a slot appears only if the plugin announced that unlock, which is a small
   * minority — everything older was backfilled with no date and no screenshot.
   * Kept out of the items themselves so ~1,900 slots do not each carry two
   * mostly-null fields. Optional so a backend still on the previous build
   * degrades to hover cards with just the name rather than failing the parse.
   */
  details: z.record(z.string(), CollectionLogDetailSchema).optional().default({}),
  last_synced: z.string().nullable(),
  has_synced: z.boolean(),
});
export type PlayerCollectionLog = z.infer<typeof PlayerCollectionLogSchema>;

export const DiaryTierSchema = z.object({
  tier: z.number().int(),
  name: z.string(),
  completed: z.number().int(),
  /** Tasks the tier holds; absent on a backend older than the diary journal. */
  total: z.number().int().nullable().optional(),
});

export const DiaryAreaSchema = z.object({
  area_id: z.number().int(),
  name: z.string(),
  tiers: z.array(DiaryTierSchema),
});
export type DiaryArea = z.infer<typeof DiaryAreaSchema>;

export const PlayerQuestSchema = z.object({
  id: z.number().int(),
  name: z.string().nullable(),
  state: z.enum(["not_started", "in_progress", "finished"]),
  /** Suggestion #272. `subquest` is a Recipe for Disaster part: listed, but in
   *  no count. Absent from an older backend, where everything was a quest. */
  kind: z.enum(["quest", "miniquest", "subquest"]).optional().default("quest"),
});
export type PlayerQuest = z.infer<typeof PlayerQuestSchema>;

export const PlayerAchievementsSchema = z.object({
  player_id: z.number().int(),
  has_synced: z.boolean(),
  last_synced: z.string().nullable(),
  account_type: z.number().int().nullable(),
  combat_level: z.number().int().nullable(),
  combat_achievements: z.object({
    tasks_completed: z.number().int().nullable(),
    total: z.number().int().nullable(),
    /** Progress per tier, in the game's tier order. */
    tiers: z
      .array(
        z.object({
          tier: z.string(),
          completed: z.number().int(),
          total: z.number().int(),
        }),
      )
      .default([]),
    /** Per-monster progress with the individual named tasks. */
    monsters: z
      .array(
        z.object({
          monster: z.string(),
          completed: z.number().int(),
          total: z.number().int(),
          /** First-party boss icon, where there is art for the monster. */
          icon_url: z.string().nullable().optional(),
          tasks: z.array(
            z.object({
              name: z.string(),
              description: z.string(),
              tier: z.string(),
              type: z.string(),
              /** What the task is worth: 1 (Easy) to 6 (Grandmaster). */
              points: z.number().int().optional(),
              completed: z.boolean(),
              /** Unix seconds the plugin saw it completed. Null for a task
               * done before the plugin was tracking the account. */
              completed_at: z.number().int().nullable().optional(),
            }),
          ),
        }),
      )
      .default([]),
    /** Points total and the tier it earns, as the in-game overview shows. */
    points: z.number().int().nullable().optional(),
    points_total: z.number().int().nullable().optional(),
    tier: z.string().nullable().optional(),
    next_tier: z.string().nullable().optional(),
    next_tier_points: z.number().int().nullable().optional(),
    points_to_next: z.number().int().nullable().optional(),
    progress: z.number().nullable().optional(),
    /** Tier name -> points needed to unlock it. */
    thresholds: z.record(z.string(), z.number()).optional().default({}),
  }),
  quests: z.object({
    /** Quests only, as the game counts them (suggestion #272): miniquests are
     *  counted in `miniquests`, and RFD subquests in neither. */
    not_started: z.number().int(),
    in_progress: z.number().int(),
    finished: z.number().int(),
    miniquests: z
      .object({
        not_started: z.number().int(),
        in_progress: z.number().int(),
        finished: z.number().int(),
      })
      .optional()
      .default({ not_started: 0, in_progress: 0, finished: 0 }),
    /** Every quest by name (suggestion #258), in the in-game list's order.
     *  `name` is null for a quest newer than the server's name list. */
    list: z.array(PlayerQuestSchema).optional().default([]),
  }),
  diaries: z.array(DiaryAreaSchema),
  /** Music tracks unlocked (suggestion #252); null until a 6.1.31+ sync. */
  music: z
    .object({
      unlocked: z.number().int().nullable(),
      total: z.number().int().nullable(),
    })
    .nullable()
    .optional()
    .catch(null),
});
export type PlayerAchievements = z.infer<typeof PlayerAchievementsSchema>;

/** One task of an achievement diary tier. `completed` is null when only the
 * tier's count is known, not which tasks make it up. */
export const DiaryTaskSchema = z.object({
  description: z.string(),
  requirements: z.array(z.string()).optional().default([]),
  note: z.string().nullable().optional(),
  completed: z.boolean().nullable(),
});
export type DiaryTask = z.infer<typeof DiaryTaskSchema>;

export const DiaryJournalTierSchema = z.object({
  tier: z.number().int(),
  name: z.string(),
  /** Null when this tier has never been synced. */
  completed: z.number().int().nullable(),
  total: z.number().int(),
  complete: z.boolean(),
  /** True when every task's own state is known. */
  tasks_known: z.boolean(),
  /** `sync` (inferred from a full or empty tier) or `wikisync`. */
  task_source: z.string().nullable().optional(),
  tasks: z.array(DiaryTaskSchema),
});
export type DiaryJournalTier = z.infer<typeof DiaryJournalTierSchema>;

export const DiaryJournalAreaSchema = z.object({
  area_id: z.number().int(),
  name: z.string(),
  completed: z.number().int(),
  total: z.number().int(),
  tiers: z.array(DiaryJournalTierSchema),
});
export type DiaryJournalArea = z.infer<typeof DiaryJournalAreaSchema>;

/** Every achievement diary task for one player (`/players/{id}/diaries`). */
export const PlayerDiariesSchema = z.object({
  player_id: z.number().int(),
  has_synced: z.boolean(),
  last_synced: z.string().nullable(),
  areas: z.array(DiaryJournalAreaSchema),
  completed: z.number().int(),
  total: z.number().int(),
  wikisync_used: z.boolean().optional().default(false),
});
export type PlayerDiaries = z.infer<typeof PlayerDiariesSchema>;

export const OVERVIEW_PERIODS = ["day", "week", "month"] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];

/** What a player gained over one rolling period, from tracked submissions. */
export const PlayerGainsSchema = z.object({
  loot: MoneySchema,
  drops: z.number().int(),
  npcs: z.number().int().optional().default(0),
  top_npcs: z
    .array(
      z.object({
        npc_id: z.number().int(),
        name: z.string(),
        loot: MoneySchema,
        drops: z.number().int(),
        icon_url: z.string().nullable().optional(),
      }),
    )
    .default([]),
  clog: z.number().int().default(0),
  combat_achievements: z.number().int().default(0),
  personal_bests: z.number().int().default(0),
  quests: z.number().int().default(0),
  pets: z.number().int().default(0),
});
export type PlayerGains = z.infer<typeof PlayerGainsSchema>;

/** XP gained per skill over a period. `since` is where the history starts,
 * which is later than the period's start when `partial`. */
export const XpGainsSchema = z.object({
  total: z.number().int(),
  skills: z.record(z.string(), z.number().int()),
  since: z.number().int(),
  partial: z.boolean().optional().default(false),
});
export type XpGains = z.infer<typeof XpGainsSchema>;

export const PlayerSkillSchema = z.object({
  skill: z.string(),
  xp: z.number().int(),
  level: z.number().int(),
  /** Percent of the way to the next level. */
  progress: z.number().optional().default(0),
});
export type PlayerSkill = z.infer<typeof PlayerSkillSchema>;

/** One line of the recent-achievements feed. */
export const PlayerActivityItemSchema = z.object({
  type: z.string(),
  title: z.string(),
  detail: z.string().nullable().optional(),
  icon_url: z.string().nullable().optional(),
  /** Combat achievement tier, for the tier's sword icon. */
  tier: z.string().nullable().optional(),
  item_id: z.number().int().nullable().optional(),
  npc_id: z.number().int().nullable().optional(),
  value: MoneySchema.nullable().optional(),
  ts: z.number().int(),
});
export type PlayerActivityItem = z.infer<typeof PlayerActivityItemSchema>;

const periodRecord = <T extends z.ZodTypeAny>(schema: T) =>
  z.object({ day: schema, week: schema, month: schema });

/** The profile's Overview and Skills tabs (`/players/{id}/overview`). */
export const PlayerOverviewSchema = z.object({
  player_id: z.number().int(),
  generated_at: z.number().int().optional(),
  skills: z.object({
    has_data: z.boolean(),
    skills: z.array(PlayerSkillSchema).default([]),
    total_level: z.number().int().nullable(),
    total_xp: z.number().int().nullable(),
    combat_level: z.number().int().nullable(),
    updated_at: z.number().int().nullable(),
    gains: periodRecord(XpGainsSchema.nullable()),
  }),
  gains: periodRecord(PlayerGainsSchema),
  activity: z.array(PlayerActivityItemSchema).default([]),
  wom_gains_enabled: z.boolean().optional().default(false),
});
export type PlayerOverview = z.infer<typeof PlayerOverviewSchema>;

/** Wise Old Man's gains for one period (`/players/{id}/wom-gains`). Every
 * field past `enabled` is absent when the lookup is off or found nothing. */
export const PlayerWomGainsSchema = z.object({
  enabled: z.boolean(),
  period: z.string(),
  available: z.boolean().optional().default(false),
  starts_at: z.string().nullable().optional(),
  ends_at: z.string().nullable().optional(),
  total_xp: z.number().int().optional().default(0),
  skills: z.record(z.string(), z.number().int()).optional().default({}),
  bosses: z
    .array(
      z.object({
        metric: z.string(),
        name: z.string().optional(),
        kills: z.number().int(),
        icon_url: z.string().nullable().optional(),
      }),
    )
    .optional()
    .default([]),
  ehp: z.number().optional().default(0),
  ehb: z.number().optional().default(0),
  achievements: z
    .array(
      z.object({
        name: z.string(),
        metric: z.string(),
        created_at: z.string(),
        icon_url: z.string().nullable().optional(),
      }),
    )
    .optional()
    .default([]),
});
export type PlayerWomGains = z.infer<typeof PlayerWomGainsSchema>;

/** One occupied slot of a gear/inventory snapshot taken at a personal best. */
export const LoadoutEntrySchema = z.object({
  slot: z.number().int(),
  item_id: z.number().int(),
  quantity: z.number().int(),
  name: z.string(),
  icon: z.string(),
  /** The sprite to draw: the stack-size pile variant for `quantity`, which is a
   * different item id from `item_id` (the game swaps art as a stack grows).
   * Equal to `item_id` for anything unstacked, or when the pile sprite has no
   * icon available. Optional so an older backend response still parses. */
  display_item_id: z.number().int().optional(),
});
export type LoadoutEntry = z.infer<typeof LoadoutEntrySchema>;

/** The character model a personal best was set in, when something is still renderable. */
export const PersonalBestModelSchema = z.object({
  player_id: z.number().int(),
  /** Outfit fingerprint the model is filed under (see /api/models/[playerId]/[fingerprint]). */
  fingerprint: z.string(),
  /** `kill`: the plugin sent the outfit with the kill itself. `recent`: an older
   * client sent none, so this is the outfit the server most recently held for
   * the player at the time — a stand-in, and labelled as one. */
  source: z.string(),
  /** The interactive model is still stored (models are pruned; stills are not). */
  has_model: z.boolean(),
  has_pet: z.boolean(),
  /** Pre-rendered still of the outfit, when one exists. */
  image_url: z.string().nullable().optional(),
});
export type PersonalBestModel = z.infer<typeof PersonalBestModelSchema>;

export const PersonalBestLoadoutSchema = z.object({
  pb_id: z.number().int(),
  has_loadout: z.boolean(),
  boss: z.string().nullable().optional(),
  equipment: z.array(LoadoutEntrySchema),
  inventory: z.array(LoadoutEntrySchema),
  /** Absent/null when no model is known for the time, or none survives. */
  model: PersonalBestModelSchema.nullable().optional(),
});
export type PersonalBestLoadout = z.infer<typeof PersonalBestLoadoutSchema>;

/** One stacked item inside a loot-tracker NPC box. */
export const LootTrackerItemSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  quantity: z.number().int(),
  loot: MoneySchema,
  /** Distinct drop rows this item came from in the period shown. */
  drops: z.number().int().optional(),
  /** Unix seconds of the first/most recent time it was received in the period shown. */
  first_ts: z.number().int().optional(),
  last_ts: z.number().int().optional(),
});
export type LootTrackerItem = z.infer<typeof LootTrackerItemSchema>;

/** RuneLite-style loot box: one NPC's drops for the period shown, items stacked. */
export const LootTrackerNpcSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  /** Distinct drop events (multi-item kills counted once). */
  kills: z.number().int(),
  loot: MoneySchema,
  items: z.array(LootTrackerItemSchema),
  /** Content heading for the tracker's filter (raids, gwd, dt2, bosses,
   * slayer, wilderness, group, skilling, other); absent on old payloads. */
  category: z.string().optional(),
});
export type LootTrackerNpc = z.infer<typeof LootTrackerNpcSchema>;

export const PlayerLootTrackerSchema = z.object({
  player_id: z.number().int(),
  /** YYYYMM month shown; for all-time or a date range, the newest month covered. */
  partition: z.number().int(),
  /** First YYYYMM with tracked drops (month-picker lower bound). */
  earliest_partition: z.number().int(),
  /** True when the payload spans the whole account instead of one month. */
  all_time: z.boolean().optional(),
  /** First and last UTC day covered (YYYY-MM-DD, inclusive); custom ranges only. */
  start: z.string().optional(),
  end: z.string().optional(),
  npcs: z.array(LootTrackerNpcSchema),
});
export type PlayerLootTracker = z.infer<typeof PlayerLootTrackerSchema>;

/** A custom run of UTC days, both ends included (YYYY-MM-DD). */
export type LootRange = { start: string; end: string };
/** What the loot tracker can show: one YYYYMM month, the whole account, or a range. */
export const LOOT_ALL_TIME = "all";
export type LootPeriod = number | typeof LOOT_ALL_TIME | LootRange;

// --- Personal-best leaderboards (/personal-bests/*) -----------------------
/** One ranked time on a (boss, team size) board. */
export const PbBoardEntrySchema = z.object({
  rank: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  time_ms: z.number().int(),
  time_display: z.string(),
  /** Set with precise timing off: whole seconds, counted as the slowest tick. */
  approximate: z.boolean().optional(),
  date_ts: z.number().int().nullable(),
  /** Proof screenshot (droptracker-hosted only; absent otherwise). */
  image_url: z.string().optional(),
  /** Present on group-scoped boards: the entry's global standing. */
  global_rank: z.number().int().optional(),
  /** Row id of the time — what /api/personal-bests/[pbId]/loadout is keyed by. */
  pb_id: z.number().int().optional(),
  /** Gear, inventory and character model were captured for this time. Most
   * older times have none; the site offers "gear" only where this is true. */
  has_loadout: z.boolean().optional(),
});
export type PbBoardEntry = z.infer<typeof PbBoardEntrySchema>;

export const PbTeamBoardSchema = z.object({
  team_size: z.string(),
  size_label: z.string(),
  /** Ranked players on the full board (entries may be truncated). */
  total_players: z.number().int(),
  entries: z.array(PbBoardEntrySchema),
});
export type PbTeamBoard = z.infer<typeof PbTeamBoardSchema>;

/** All team-size boards for one boss (optionally group-scoped). */
export const PbBossBoardSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  entry_count: z.number().int(),
  player_count: z.number().int(),
  group_id: z.number().int().nullable(),
  group_name: z.string().nullable().optional(),
  boards: z.array(PbTeamBoardSchema),
});
export type PbBossBoard = z.infer<typeof PbBossBoardSchema>;

export const PbBossSummarySchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  entry_count: z.number().int(),
  player_count: z.number().int(),
  /** Raid encounters pinned to the top of the index. */
  featured: z.boolean(),
  team_sizes: z.array(z.string()),
  best: z
    .object({
      time_ms: z.number().int(),
      time_display: z.string(),
      approximate: z.boolean().optional(),
      team_size: z.string(),
      player_id: z.number().int(),
      player_name: z.string(),
      /** Same pair as a board entry: lets the index open the record holder's
       * gear in place (see /api/personal-bests/[pbId]/loadout). */
      pb_id: z.number().int().optional(),
      has_loadout: z.boolean().optional(),
    })
    .nullable(),
});
export type PbBossSummary = z.infer<typeof PbBossSummarySchema>;

export const PbBossIndexSchema = z.object({
  group_id: z.number().int().nullable(),
  group_name: z.string().nullable().optional(),
  bosses: z.array(PbBossSummarySchema),
});
export type PbBossIndex = z.infer<typeof PbBossIndexSchema>;

// --- NPC pages (/npcs/{npcId}) ---------------------------------------------
/** Lifetime tracked totals for one NPC (covers the full drops history). */
export const NpcLifetimeStatsSchema = z.object({
  loot: MoneySchema,
  drop_count: z.number().int(),
  unique_players: z.number().int(),
  last_drop_ts: z.number().int().nullable().optional(),
});
export type NpcLifetimeStats = z.infer<typeof NpcLifetimeStatsSchema>;

export const NpcMonthStatsSchema = z.object({
  partition: z.number().int(),
  loot: MoneySchema,
  drop_count: z.number().int(),
  unique_players: z.number().int(),
});
export type NpcMonthStats = z.infer<typeof NpcMonthStatsSchema>;

export const NpcTopPlayerSchema = z.object({
  rank: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  loot: MoneySchema,
  drop_count: z.number().int(),
});
export type NpcTopPlayer = z.infer<typeof NpcTopPlayerSchema>;

export const NpcRecentDropSchema = z.object({
  drop_id: z.number().int(),
  item_id: z.number().int().nullable(),
  item_name: z.string(),
  icon_url: z.string().nullable(),
  player_id: z.number().int(),
  player_name: z.string(),
  value: MoneySchema,
  quantity: z.number().int(),
  ts: z.number().int(),
});
export type NpcRecentDrop = z.infer<typeof NpcRecentDropSchema>;

export const NpcDetailSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  wiki_url: z.string(),
  /** Pretty-URL slug to declare canonical (null only if the name is unslugifiable). */
  canonical_slug: z.string().nullish(),
  lifetime: NpcLifetimeStatsSchema,
  month: NpcMonthStatsSchema,
  top_players: z.array(NpcTopPlayerSchema),
  recent_drops: z.array(NpcRecentDropSchema),
});
export type NpcDetail = z.infer<typeof NpcDetailSchema>;

/** One wiki drop-table row, annotated with who last received it from this NPC. */
export const NpcDropTableItemSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  /** Wiki quantity spelling, e.g. "1" or "1-3". */
  quantity: z.string(),
  noted: z.boolean(),
  /** Drop probability in [0,1]; 1 = always. */
  rarity: z.number(),
  rolls: z.number().int(),
  last_drop: z
    .object({
      player_id: z.number().int(),
      player_name: z.string(),
      ts: z.number().int(),
      value: MoneySchema,
    })
    .nullable(),
});
export type NpcDropTableItem = z.infer<typeof NpcDropTableItemSchema>;

export const NpcDropTableSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  items: z.array(NpcDropTableItemSchema),
  /** "building" while the last-received registry cold-builds in the background. */
  last_drops_status: z.enum(["ready", "building"]),
});
export type NpcDropTable = z.infer<typeof NpcDropTableSchema>;

// --- Item pages (/items/{itemId}) ------------------------------------------
export const ItemLifetimeStatsSchema = z.object({
  loot: MoneySchema,
  quantity: z.number().int(),
  drop_count: z.number().int(),
  unique_players: z.number().int(),
  last_drop_ts: z.number().int().nullable().optional(),
});
export type ItemLifetimeStats = z.infer<typeof ItemLifetimeStatsSchema>;

export const ItemMonthStatsSchema = z.object({
  partition: z.number().int(),
  loot: MoneySchema,
  quantity: z.number().int(),
  drop_count: z.number().int(),
  unique_players: z.number().int(),
});
export type ItemMonthStats = z.infer<typeof ItemMonthStatsSchema>;

export const ItemTopReceiverSchema = z.object({
  rank: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  loot: MoneySchema,
  quantity: z.number().int(),
  drop_count: z.number().int(),
});
export type ItemTopReceiver = z.infer<typeof ItemTopReceiverSchema>;

export const ItemRecentDropSchema = z.object({
  drop_id: z.number().int(),
  npc_id: z.number().int().nullable(),
  npc_name: z.string().nullable(),
  npc_icon_url: z.string().nullable(),
  player_id: z.number().int(),
  player_name: z.string(),
  value: MoneySchema,
  quantity: z.number().int(),
  ts: z.number().int(),
});
export type ItemRecentDrop = z.infer<typeof ItemRecentDropSchema>;

/** An NPC whose wiki drop table includes the item. */
export const ItemSourceSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  quantity: z.string(),
  rarity: z.number(),
  rolls: z.number().int(),
});
export type ItemSource = z.infer<typeof ItemSourceSchema>;

export const ItemDetailSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  wiki_url: z.string(),
  /** Pretty-URL slug to declare canonical (null only if the name is unslugifiable). */
  canonical_slug: z.string().nullish(),
  stackable: z.boolean(),
  /** Live GE price (null when unpriced, e.g. untradeables). */
  ge_value: MoneySchema.nullable().optional(),
  /** Null while heavy aggregates cold-build (`stats_status: "building"`). */
  lifetime: ItemLifetimeStatsSchema.nullable(),
  month: ItemMonthStatsSchema.nullable(),
  top_receivers: z.array(ItemTopReceiverSchema),
  /**
   * How `top_receivers` is ranked: by GP, or (zero-value items such as pets) by
   * times obtained, where `quantity` is that count. Absent = value.
   */
  top_receivers_by: z.enum(["value", "count"]).optional(),
  stats_status: z.enum(["ready", "building"]),
  recent_drops: z.array(ItemRecentDropSchema),
  sources: z.object({
    total: z.number().int(),
    npcs: z.array(ItemSourceSchema),
  }),
});
export type ItemDetail = z.infer<typeof ItemDetailSchema>;

/**
 * OSRS game mode, reported by the RuneLite plugin (varbit 1777) via the
 * intake API (backend task 23). Payload fields stay `z.string()` so a mode
 * added backend-side never fails validation; renderers ignore unknown values.
 */
export const AccountTypeSchema = z.enum([
  "normal",
  "ironman",
  "hardcore_ironman",
  "ultimate_ironman",
  "group_ironman",
  "hardcore_group_ironman",
  "unranked_group_ironman",
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const PlayerProfileSchema = PlayerSummarySchema.extend({
  /** Absent until the backend ships account types or the mode was never reported. */
  account_type: z.string().optional(),
  /** Retired site-wide points. No longer sent; clan points come from
   * `GET /players/{id}/group-points` (PlayerGroupPointsSchema). */
  points: z.number().int().optional(),
  top_npc: z.string().optional(),
  previous_month_loot: MoneySchema.optional(),
  /** Total players on the global board, for "Top X%" percentile context. */
  ranked_players: z.number().int().optional(),
  top_bosses: z.array(TopBossSchema).optional(),
  personal_bests: z.array(PersonalBestSummarySchema).optional(),
  groups: z.array(GroupMembershipSchema).default([]),
  recent_submissions: z.array(SubmissionSchema).default([]),
  badges: z.array(PlayerBadgeSchema).optional(),
  /** Owner has an active supporter subscription (display flair). */
  is_supporter: z.boolean().optional(),
  /** Outfit fingerprint of the uploaded character model; absent when none. */
  model_fingerprint: z.string().optional(),
  /** Whether a pet model was uploaded alongside the character. */
  model_has_pet: z.boolean().optional(),
  /** The model shown is one the player sent with the plugin's "Send Player
   * Model" button, so it stays put until they reset it. Absent otherwise. */
  model_pinned: z.boolean().optional(),
  /** Pretty-URL slug to declare canonical (null when the RSN collides with another visible player). */
  canonical_slug: z.string().nullish(),
  /** Names the account used to have, newest first; `changed_at` (ISO, UTC)
   * is when it last left that name. Absent when it has never been renamed. */
  previous_names: z.array(z.object({ name: z.string(), changed_at: z.string() })).optional(),
});
export type PlayerProfile = z.infer<typeof PlayerProfileSchema>;

export const GroupProfileSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().optional(),
  /** Admin-uploaded group icon; also used for social-card previews. */
  icon_url: z.string().optional(),
  member_count: z.number().int(),
  global_rank: z.number().int().optional(),
  monthly_loot: MoneySchema.optional(),
  discord_url: z.string().optional(),
  top_player: PlayerSummarySchema.optional(),
  top_players: z.array(GroupTopPlayerSchema).optional(),
  top_bosses: z.array(TopBossSchema).optional(),
  records: z.array(GroupRecordSchema).optional(),
  recent_submissions: z.array(SubmissionSchema).default([]),
  /** Group tier flair, present for subscribed groups. */
  flair: GroupFlairSchema.optional(),
  /** Pretty-URL slug to declare canonical (null when the name collides with another group). */
  canonical_slug: z.string().nullish(),
  /** The clan runs its points system. Absent from an older backend: treat
   * only an explicit `false` as off. */
  points_enabled: z.boolean().optional(),
});
export type GroupProfile = z.infer<typeof GroupProfileSchema>;

/**
 * `GET /platform/summary` — the homepage's platform-wide figures for the current
 * tracking month. Not in the vendored OpenAPI spec (like `/status`); the
 * contract is `web_api/routes/platform.py` in the backend repo.
 *
 * `monthly_loot` is null when nobody can say (Redis unreachable), which is not
 * the same as 0 gp. `member_count` is null and `top_bosses` empty only while the
 * first snapshot of a month is being built.
 */
export const PlatformSummarySchema = z.object({
  partition: z.number().int(),
  generated_at: z.number().int(),
  monthly_loot: MoneySchema.nullable(),
  member_count: z.number().int().nullable(),
  top_bosses: z.array(TopBossSchema),
  snapshot_at: z.number().int().nullable(),
});
export type PlatformSummary = z.infer<typeof PlatformSummarySchema>;

/** One NPC's loot this month, platform-wide (`GET /platform/bosses`). */
export const PlatformBossSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  loot: MoneySchema,
  drops: z.number().int(),
  /** Distinct players with loot from it this month. */
  players: z.number().int(),
});
export type PlatformBoss = z.infer<typeof PlatformBossSchema>;

/** Every NPC with loot this month, richest first. Empty while the month's
 * first snapshot is being built. */
export const PlatformBossesSchema = z.object({
  partition: z.number().int(),
  generated_at: z.number().int(),
  snapshot_at: z.number().int().nullable(),
  bosses: z.array(PlatformBossSchema),
});
export type PlatformBosses = z.infer<typeof PlatformBossesSchema>;

export const AnnouncementSchema = z.object({
  id: z.number().int(),
  scope_type: z.enum(["global", "group"]),
  group_id: z.number().int().nullable().optional(),
  title: z.string(),
  body_md: z.string(),
  cover_image_url: z.string().nullable().optional(),
  pinned: z.boolean().default(false),
  author_name: z.string().optional(),
  published_at: z.number().int(),
  /** Group posts in the group's own list: where the Discord copy stands.
   * `reason` is a classified failure, never the bot's raw error. */
  discord: z
    .object({
      status: z.enum(["posted", "sending", "failed", "off", "not_sent"]),
      reason: z.enum(["missing_permissions", "channel_missing", "error"]).optional(),
    })
    .optional(),
});
export type Announcement = z.infer<typeof AnnouncementSchema>;

/** A site-wide post waiting for the owner's review (web129a). Nothing about
 * it is public until an approver approves it. */
export const AnnouncementDraftSchema = AnnouncementSchema.extend({
  status: z.string(),
  post_to_discord: z.boolean().default(false),
  source_label: z.string().nullable().optional(),
  created_at: z.number().int().default(0),
});
export type AnnouncementDraft = z.infer<typeof AnnouncementDraftSchema>;

export const AnnouncementReviewQueueSchema = z.object({
  items: z.array(AnnouncementDraftSchema),
  /** Only approvers (the owner) may approve; other staff see the queue. */
  can_approve: z.boolean().default(false),
});
export type AnnouncementReviewQueue = z.infer<typeof AnnouncementReviewQueueSchema>;

export const AnnouncementPageSchema = z.object({
  items: z.array(AnnouncementSchema),
  next_cursor: z.string().nullable().optional(),
});
export type AnnouncementPage = z.infer<typeof AnnouncementPageSchema>;

export const MeSchema = z.object({
  user_id: z.number().int(),
  discord_id: z.string(),
  display_name: z.string().optional(),
  avatar_url: z.string().nullable().optional(),
  /** Site staff: unlocks the superadmin surfaces (FRONTEND_PLAN.md §9). */
  is_superadmin: z.boolean().default(false),
  /** Trusted developer: unlocks the developer surface of /admin.
   *
   * The EFFECTIVE right, already computed server-side — a superadmin arrives
   * here `true` even when their developer column is not set, so gating staff
   * UI on this flag alone is sufficient and correct. To tell the two tiers
   * apart (a badge, a superadmin-only action), read `is_superadmin`, which is
   * still the raw flag. */
  is_developer: z.boolean().default(false),
  /** Active supporter subscription (user-level premium flair/perks). */
  is_supporter: z.boolean().default(false),
  players: z.array(PlayerSummarySchema).default([]),
  groups: z
    .array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        role: z.enum(["owner", "admin", "member"]),
        /** web64a: the user can fully manage this group's EVENTS (group admin
         * OR a granted event-manager) without necessarily being a group admin.
         * Drives canManageEvents; a pure manager has role "member" + this true. */
        can_manage_events: z.boolean().default(false),
        /** suggestion #275: the group permissions the user holds here (the
         * whole catalog for admins). Drives which admin tabs and pages show;
         * the backend checks every request itself. */
        permissions: z.array(z.string()).optional(),
        /** web86a: the group's single owner. Three-valued on purpose —
         * `undefined` means the viewer doesn't administer this group and isn't
         * told; `null` means the group genuinely has NO owner (the migration
         * couldn't attribute it) and any admin may claim it. */
        owner_user_id: z.number().int().nullable().optional(),
        /** Group tier flair, present for subscribed groups. */
        flair: GroupFlairSchema.optional(),
      }),
    )
    .default([]),
});
export type Me = z.infer<typeof MeSchema>;

/** Realtime SSE event envelope (FRONTEND_PLAN.md §8.3). */
export const RealtimeEventSchema = z.object({
  v: z.literal(1),
  type: z.enum([
    "drop",
    "leaderboard_delta",
    "announcement",
    "submission",
    "event_update",
    // Site-wide ticker types (backend services/realtime.py feed publishers).
    "personal_best",
    "pet",
    "group_created",
    "new_player",
    "subscription",
    // Chat (web96a). `chat_message` carries a full entry and only ever travels
    // on the membership-gated `chat:{id}` scope; `chat_unread` is a badge hint
    // (thread id only) on the viewer's own `user:{id}` scope.
    "chat_message",
    "chat_unread",
    // Support widget (web102a). `inbox_unread` is a bodyless badge hint
    // (`{surface, ref_id}`) on the viewer's own `user:{id}` scope — the
    // successor to `chat_unread`, covering tickets and suggestions too.
    // `ticket_message` carries a full transcript row on the participant-gated
    // `ticket:{id}` scope.
    "inbox_unread",
    "ticket_message",
  ]),
  scope: z.string(),
  ts: z.number().int(),
  data: z.record(z.string(), z.unknown()),
});
export type RealtimeEvent = z.infer<typeof RealtimeEventSchema>;

/**
 * Account settings (GET /api/v1/me/settings, PATCH /api/v1/me).
 * Every field here is enforced by the backend: `hidden` removes the user's
 * accounts from public leaderboards/search/profiles/feed, the ping trio gates
 * Discord @-mentions, and `dm_account_changes` gates the RSN-change DM
 * (stored in user_configurations, shared with the bot's /dm-settings).
 * `players` lists linked accounts with their per-account visibility
 * (PATCH /api/v1/me/players/{id}).
 */
export const SettingsPlayerSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  hidden: z.boolean(),
});
export type SettingsPlayer = z.infer<typeof SettingsPlayerSchema>;

export const AccountSettingsSchema = z.object({
  hidden: z.boolean(),
  global_ping: z.boolean(),
  group_ping: z.boolean(),
  never_ping: z.boolean(),
  dm_account_changes: z.boolean(),
  /**
   * Keep receiving the monthly recap DM. Everyone gets their first one
   * unsolicited; this is how they ask for the rest, so absent = off.
   */
  dm_monthly_recap: z.boolean().default(false),
  /**
   * IANA timezone deciding when that DM lands (empty = UTC). Seeded once from
   * the browser on first visit rather than asked for.
   */
  recap_timezone: z.string().default(""),
  /**
   * Which linked account(s) that recap covers: `""` (the account with the
   * biggest month — the default nobody has to set), `"all"` (one card per
   * account), or player ids as a comma-separated string (`"12"`, `"12,34"`).
   * More than one card only fans out once `dm_monthly_recap` is on; the single
   * free recap stays a single card. Parsed by apps/web/lib/recap-accounts.ts;
   * the Discord "Choose accounts" button writes the same value.
   */
  recap_accounts: z.string().default(""),
  /**
   * Submission-DM opt-ins (per type) + minimum drop value in GP. Free for
   * everyone, off until turned on.
   */
  dm_drops: z.boolean().default(false),
  dm_pbs: z.boolean().default(false),
  dm_cas: z.boolean().default(false),
  dm_clogs: z.boolean().default(false),
  dm_pets: z.boolean().default(false),
  dm_quests: z.boolean().default(false),
  dm_deaths: z.boolean().default(false),
  dm_diaries: z.boolean().default(false),
  dm_levels: z.boolean().default(false),
  dm_min_value: z.number().int().nonnegative().default(2_500_000),
  /** Set by the bot when a DM bounced off the user's Discord privacy
   * settings; PATCH `false` to dismiss (bot re-sets it if it happens again). */
  dm_delivery_issue: z.boolean().default(false),
  /** Resolved user-level entitlements (read-only). */
  supporter_entitlements: UserEntitlementsSchema.optional(),
  /**
   * The account picked as "main" (used for the Discord nickname and voice
   * time points), or null for automatic. Set via PUT /me/main-account.
   */
  main_player_id: z.number().int().nullable().optional(),
  /** Whether the main-account picker is shown (behind a rollout switch). */
  main_account_available: z.boolean().optional(),
  players: z.array(SettingsPlayerSchema).default([]),
});
export type AccountSettings = z.infer<typeof AccountSettingsSchema>;
/** PATCH body: any subset of the toggle settings (players are patched per-id). */
export const AccountSettingsPatchSchema = AccountSettingsSchema.omit({
  players: true,
  supporter_entitlements: true,
  main_player_id: true,
  main_account_available: true,
}).partial();
export type AccountSettingsPatch = z.infer<typeof AccountSettingsPatchSchema>;

/**
 * In-game event notification prefs (GET /me/notification-prefs): per-player
 * (RSN) toggles for the RuneLite plugin's event notifications, enforced
 * server-side at inbox-delivery time. `types` is server-driven so new
 * notification types appear here without a frontend change. Task-progress
 * pop-ups are deliberately absent — that mute switch lives in the plugin.
 */
export const NotificationPrefTypeSchema = z.object({
  key: z.string(),
  label: z.string(),
});
export const NotificationPrefsPlayerSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  prefs: z.record(z.string(), z.boolean()),
});
export const NotificationPrefsSchema = z.object({
  types: z.array(NotificationPrefTypeSchema),
  players: z.array(NotificationPrefsPlayerSchema),
});
export type NotificationPrefs = z.infer<typeof NotificationPrefsSchema>;

/** An NPC or item hit in combined search (name + catalog icon). */
export const SearchEntitySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
});
export type SearchEntity = z.infer<typeof SearchEntitySchema>;

/** Combined search results (FRONTEND_PLAN.md §9 "Search"). `npcs`/`items`
 *  default empty so older API deployments without them still parse. */
export const SearchResultsSchema = z.object({
  players: z.array(PlayerSummarySchema),
  groups: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      member_count: z.number().int().optional(),
      /** Group tier flair, present for subscribed groups. */
      flair: GroupFlairSchema.optional(),
    }),
  ),
  npcs: z.array(SearchEntitySchema).default([]),
  items: z.array(SearchEntitySchema).default([]),
});
export type SearchResults = z.infer<typeof SearchResultsSchema>;

// --- Slug resolution (/resolve/{kind}) -------------------------------------
/** One candidate returned by /resolve. Fields beyond id/name are kind-specific
 *  (group: member_count/created_ts/flair/icon_url; player: total_loot;
 *  npc/item: icon_url). */
export const ResolveCandidateSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  icon_url: z.string().optional(),
  member_count: z.number().int().optional(),
  created_ts: z.number().int().optional(),
  total_loot: MoneySchema.optional(),
  flair: GroupFlairSchema.optional(),
});
export type ResolveCandidate = z.infer<typeof ResolveCandidateSchema>;

/** Result of resolving a nice-URL slug: a single `match`, or (group/player
 *  only) `match: null` with a `candidates` list for a disambiguation page. An
 *  empty `candidates` list with a null match means "not found". */
export const ResolveResultSchema = z.object({
  kind: z.enum(["group", "player", "npc", "item"]),
  slug: z.string(),
  match: ResolveCandidateSchema.nullable(),
  candidates: z.array(ResolveCandidateSchema).default([]),
});
export type ResolveResult = z.infer<typeof ResolveResultSchema>;

/**
 * Manual submission input (FRONTEND_PLAN.md §6.3, wraps `/manual-submit`).
 * The proof image/video is uploaded separately via the B2 presign flow; this
 * carries the metadata.
 */
/** Mirrors MAX_SPLIT_SIZE in the backend (CoX's 100-player cap). */
export const MAX_SPLIT_SIZE = 100;

export const ManualSubmissionSchema = z.object({
  type: z.enum(["drop", "clog", "pb", "ca", "pet"]),
  player_id: z.number().int(),
  npc_name: z.string().optional(),
  item_name: z.string().optional(),
  /** Game id from the item picker — lets the pipeline skip name resolution. */
  item_id: z.number().int().optional(),
  value: z.number().int().nonnegative().optional(),
  quantity: z.number().int().positive().default(1),
  /** Personal best: kill time in milliseconds (required for type "pb"). */
  time_ms: z.number().int().positive().optional(),
  /** Personal best: team size (defaults to solo). */
  team_size: z.number().int().positive().optional(),
  /** Combat achievement: task name + tier (required for type "ca"). */
  task: z.string().max(120).optional(),
  tier: z.enum(["easy", "medium", "hard", "elite", "master", "grandmaster"]).optional(),
  /** Collection log / pet: kill count when the unlock happened. */
  kc: z.number().int().nonnegative().optional(),
  /**
   * Drop split: the OTHER players it was split with (RSNs, receiver excluded).
   * Only players in a group with split tracking on can actually be credited.
   */
  split_players: z.array(z.string().max(12)).max(MAX_SPLIT_SIZE).optional(),
  /**
   * Drop split: how many people it was split between IN TOTAL, receiver
   * included. Deliberately not `split_players.length + 1` — a share taken by
   * someone who isn't on the DropTracker still has to shrink everyone else's
   * cut, and this is the only way to express that. Must be >= the number of
   * named players + 1.
   */
  split_size: z.number().int().min(2).max(MAX_SPLIT_SIZE).optional(),
  /**
   * Raid loot: the raid was done alone. A raid drop must carry this or a
   * split, since a manual submission has no party for the server to read.
   */
  raid_solo: z.boolean().optional(),
  /**
   * DT2 vestiges only: the submitter confirms it was the vestige itself, not a
   * Gold ring roll (bug #262). The server refuses a vestige without it.
   */
  vestige_confirmed: z.boolean().optional(),
  proof_upload_key: z.string().optional(),
  notes: z.string().max(500).optional(),
});
export type ManualSubmission = z.infer<typeof ManualSubmissionSchema>;

/** One manual-submission review row (suggestion #45, Phase 2). */
export const ManualSubmissionRowSchema = z.object({
  drop_id: z.number().int(),
  status: z.enum(["pending", "approved", "rejected", "excluded"]),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable(),
  item_id: z.number().int().nullable(),
  item_name: z.string().nullable(),
  npc_name: z.string().nullable(),
  quantity: z.number().int(),
  value: MoneySchema,
  image_url: z.string().nullable(),
  submitted_ts: z.number().int().nullable(),
  reviewed_ts: z.number().int().nullable(),
  reason: z.string().nullable(),
});
export type ManualSubmissionRow = z.infer<typeof ManualSubmissionRowSchema>;

/**
 * A held manual collection log / PB / CA / pet announcement (2026-11-23).
 * Under the group's "Hold for admin approval" policy these wait in the queue
 * like drops; approving posts the announcement (they earn no group points).
 */
export const ManualEntryRowSchema = z.object({
  kind: z.literal("notification").default("notification"),
  notification_id: z.number().int(),
  type: z.enum(["clog", "pb", "ca", "pet"]),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable(),
  summary: z.string(),
  image_url: z.string().nullable(),
  created_at: z.string().nullable(),
});
export type ManualEntryRow = z.infer<typeof ManualEntryRowSchema>;

export const ManualEntryReviewResultSchema = z.object({
  notification_id: z.number().int(),
  group_id: z.number().int(),
  type: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  previous_status: z.string().optional(),
});
export type ManualEntryReviewResult = z.infer<typeof ManualEntryReviewResultSchema>;

export const ManualSubmissionQueueSchema = z.object({
  pending: z.array(ManualSubmissionRowSchema).default([]),
  recent: z.array(ManualSubmissionRowSchema).default([]),
  /** Held collection log / PB / CA / pet announcements (ManualEntryRow). */
  pending_entries: z.array(ManualEntryRowSchema).default([]),
  pending_count: z.number().int().default(0),
});
export type ManualSubmissionQueue = z.infer<typeof ManualSubmissionQueueSchema>;

/**
 * Outcome of an approve / reject / undo on one review row. The extras are
 * per-action: approve reports what it credited and whether it announced, undo
 * reports what it took back off the boards and out of Discord.
 */
export const ManualSubmissionReviewResultSchema = z.object({
  drop_id: z.number().int(),
  group_id: z.number().int(),
  status: z.enum(["pending", "approved", "rejected"]),
  /** approve: GP added to this group's boards. */
  credited: z.number().int().optional(),
  /** approve: whether the withheld group notification was released. */
  notified: z.boolean().optional(),
  /** undo: the decision that was taken back. */
  previous_status: z.enum(["approved", "rejected"]).optional(),
  /** undo: GP removed from this group's boards. */
  debited: z.number().int().optional(),
  /** undo: notifications cancelled before sending / queued for deletion. */
  notification_dequeued: z.number().int().optional(),
  notification_deleted: z.number().int().optional(),
});
export type ManualSubmissionReviewResult = z.infer<typeof ManualSubmissionReviewResultSchema>;

/** Per-group manual-policy notice for the submit page (suggestion #45, Ph 3). */
export const ManualPolicyNoticeSchema = z.object({
  group_id: z.number().int(),
  group_name: z.string(),
  policy: z.string().nullable(),
  held: z.enum(["excluded", "pending"]),
  message: z.string(),
});
export type ManualPolicyNotice = z.infer<typeof ManualPolicyNoticeSchema>;

export const ManualPreflightSchema = z.object({
  notices: z.array(ManualPolicyNoticeSchema).default([]),
});
export type ManualPreflight = z.infer<typeof ManualPreflightSchema>;

/** Who an in-game announcement goes to; a member must pass every filter set.
 * Mirrors the backend's `services/announcement_audience.py`. */
export const AnnouncementAudienceSchema = z.object({
  /** Owners, or owners and admins ("leaders"). Global group: of any clan. */
  leaders: z.enum(["owner", "leaders"]).nullable().optional(),
  /** Last seen on a plugin older than / at least this version ("6.1.56"). */
  version_below: z.string().max(16).nullable().optional(),
  version_at_least: z.string().max(16).nullable().optional(),
  discord: z.enum(["linked", "not_linked"]).nullable().optional(),
  /** Global group only. */
  clan: z.enum(["in_clan", "no_clan"]).nullable().optional(),
});
export type AnnouncementAudience = z.infer<typeof AnnouncementAudienceSchema>;

export const AnnouncementAudiencePreviewSchema = z.object({
  /** Inboxes the message would be queued in. */
  recipients: z.number().int(),
  members: z.number().int(),
  /** Left out only because no plugin version is known for them. */
  unknown_version: z.number().int(),
});
export type AnnouncementAudiencePreview = z.infer<typeof AnnouncementAudiencePreviewSchema>;

/** Announcement create/update input (FRONTEND_PLAN.md §10). */
export const AnnouncementInputSchema = z.object({
  scope_type: z.enum(["global", "group"]),
  group_id: z.number().int().nullable().optional(),
  title: z.string().min(1).max(200),
  /** May be empty only for a group post that goes in game: the backend then
   * uses the in-game line (or the title) as the body (suggestion #247). */
  body_md: z.string(),
  pinned: z.boolean().default(false),
  cover_image_url: z.string().url().nullable().optional(),
  /** Also syndicate to the group's announcements Discord channel (§10.1). */
  post_to_discord: z.boolean().default(true),
  /** Real pings on the Discord post — sent as message content (mentions
   * inside embeds never ping). Snowflake id strings; max 10 each. */
  ping_role_ids: z.array(z.string()).default([]),
  ping_user_ids: z.array(z.string()).default([]),
  ping_everyone: z.boolean().default(false),
  /** Group scope: also queue a one-line message in every member's plugin
   * (chat line, and a pop-up unless in_game_popup is off). At most ANNOUNCEMENT_IN_GAME_DAILY_LIMIT a day. */
  send_in_game: z.boolean().default(false),
  /** The in-game text; empty = the title. One line. */
  in_game_message: z.string().max(200).optional(),
  /** ISO 8601 instant after which the in-game message is no longer shown to
   * members logging in (suggestion #247). Null/absent = the inbox's 24h. */
  in_game_until: z.string().nullable().optional(),
  /** How the plugin draws the line: a game message (default) or a clan
   * broadcast line. Pet icons as ":vorki:" work in both. */
  in_game_channel: z.enum(["game", "clan"]).optional(),
  /** Also draw the pop-up card. Absent = yes for a clan, no for the global group. */
  in_game_popup: z.boolean().optional(),
  /** The pop-up card's colour. Absent = the plugin's blue. */
  in_game_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  /** The item whose sprite the card shows. Absent = the standard emblem. */
  in_game_icon_item_id: z.number().int().positive().nullable().optional(),
  in_game_audience: AnnouncementAudienceSchema.optional(),
  /** Discord embed options (the embed builder's set). Applied when posted. */
  embed_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  embed_url: z.string().url().nullable().optional(),
  embed_thumbnail_url: z.string().url().nullable().optional(),
  embed_footer: z.string().max(2048).nullable().optional(),
  embed_timestamp: z.boolean().default(false),
});
export type AnnouncementInput = z.infer<typeof AnnouncementInputSchema>;
/** Mirrors IN_GAME_DAILY_LIMIT / CLAN_ANNOUNCEMENT_MAX_CHARS in the backend. */
export const ANNOUNCEMENT_IN_GAME_DAILY_LIMIT = 3;
export const ANNOUNCEMENT_IN_GAME_MAX_CHARS = 200;

/** A guild role, for the announcement ping picker (bot-cached via Redis). */
export const DiscordRoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  position: z.number().int().default(0),
});
export type DiscordRole = z.infer<typeof DiscordRoleSchema>;

export const GroupDiscordRolesSchema = z.object({
  roles: z.array(DiscordRoleSchema).default([]),
  /** True while the bot is still warming this guild's role cache — retry shortly. */
  stale: z.boolean().default(false),
});
export type GroupDiscordRoles = z.infer<typeof GroupDiscordRolesSchema>;

/** A server's own emojis, for the picker on event descriptions. */
export const DiscordEmojiSchema = z.object({
  id: z.string(),
  name: z.string(),
  animated: z.boolean().default(false),
});
export type DiscordEmoji = z.infer<typeof DiscordEmojiSchema>;
export const DiscordEmojiListSchema = z.object({
  emojis: z.array(DiscordEmojiSchema).default([]),
  stale: z.boolean().default(false),
});
export type DiscordEmojiList = z.infer<typeof DiscordEmojiListSchema>;

/** Docs CMS (superadmin-editable, replaces the old static .mdx files). */
export const DocSummarySchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  category: z.string(),
  order: z.number().int(),
});
export type DocSummary = z.infer<typeof DocSummarySchema>;

export const DocSchema = DocSummarySchema.extend({
  content: z.string(),
});
export type Doc = z.infer<typeof DocSchema>;

export const DocInputSchema = z.object({
  slug: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  description: z.string().max(300).nullable().optional(),
  category: z.string().min(1).max(80),
  order: z.number().int().default(100),
  content: z.string().min(1),
});
export type DocInput = z.infer<typeof DocInputSchema>;

/** Group member row (FRONTEND_PLAN.md §9 "Members"). */
export const GroupMemberSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  group_rank: z.string().optional(),
  total_loot: MoneySchema.optional(),
  hidden: z.boolean().default(false),
  /** The account is claimed by a DropTracker user (everyone signs in with Discord). */
  discord_linked: z.boolean().default(false),
  /** Linked, but the rank role sync didn't find that account in the clan's server. */
  not_in_discord: z.boolean().default(false),
  /**
   * "active": the plugin submitted in the last 30 days; "inactive": it has
   * submitted before; "never": no plugin data at all. Ticket 521.
   */
  plugin: z.enum(["active", "inactive", "never"]).default("never"),
  /** Last plugin sighting (unix seconds). Sightings start 2026-10-04. */
  plugin_last_seen_ts: z.number().int().nullable().default(null),
  plugin_version: z.string().nullable().default(null),
});
export type GroupMember = z.infer<typeof GroupMemberSchema>;

/** Filters the members endpoint accepts as `?status=`. */
export const GROUP_MEMBER_STATUS_FILTERS = [
  "linked",
  "not_linked",
  "not_in_discord",
  "plugin",
  "plugin_active",
  "no_plugin",
] as const;
export type GroupMemberStatusFilter = (typeof GROUP_MEMBER_STATUS_FILTERS)[number];

/** Whole-roster counts, independent of the search and status filter. */
export const GroupMembersSummarySchema = z.object({
  total: z.number().int(),
  discord_linked: z.number().int(),
  /** Null when unknown: only the rank role sync looks members up in Discord. */
  not_in_discord: z.number().int().nullable().default(null),
  plugin: z.number().int(),
  plugin_active: z.number().int(),
  linked_and_plugin: z.number().int(),
});
export type GroupMembersSummary = z.infer<typeof GroupMembersSummarySchema>;

export const GroupMembersPageSchema = z.object({
  members: z.array(GroupMemberSchema),
  /** Absent from API builds before ticket 521. */
  summary: GroupMembersSummarySchema.nullable().default(null),
  meta: PageMetaSchema,
});
export type GroupMembersPage = z.infer<typeof GroupMembersPageSchema>;

/** WOM membership sync result (FRONTEND_PLAN.md §6.3 wom-sync). */
export const WomSyncResultSchema = z.object({
  added: z.number().int(),
  removed: z.number().int(),
  total: z.number().int(),
  synced_ts: z.number().int(),
  /**
   * The sync was refused by the per-group 1-hour rate limit and never reached
   * WOM. Distinct from a sync that ran and found nothing to change — both
   * report added/removed of 0, so the UI must read this to tell them apart.
   * Defaulted for compatibility with API builds that predate the field.
   */
  on_cooldown: z.boolean().default(false),
  cooldown_remaining_seconds: z.number().int().default(0),
  /** WOM returned a partial roster, so no members were evicted this pass. */
  skipped_removals: z.boolean().default(false),
});
export type WomSyncResult = z.infer<typeof WomSyncResultSchema>;

/**
 * Authorized users — who can administer a group besides its creator
 * (GET/POST/DELETE /api/v1/groups/{id}/authorized-users). Backed by two
 * synced stores: web role grants + the bot's authed_users Discord-ID list.
 */
export const AuthorizedUserSchema = z.object({
  user_id: z.number().int().nullable(),
  discord_id: z.string().nullable(),
  username: z.string().nullable(),
  role: z.enum(["owner", "admin"]),
  /** Where the authorization lives: "web" grant and/or bot "discord" list. */
  sources: z.array(z.enum(["web", "discord"])),
});
export type AuthorizedUser = z.infer<typeof AuthorizedUserSchema>;

export const AuthorizedUsersResponseSchema = z.object({
  users: z.array(AuthorizedUserSchema),
  /** web86a: the group's one owner, or null when it has none (claimable). */
  owner_user_id: z.number().int().nullable().default(null),
  /** Whether the VIEWER may add/remove admins and transfer the group. Only the
   * owner (and site staff) can; admins get a read-only roster. */
  can_manage_admins: z.boolean().default(false),
  /** Whether Discord "Manage Server" still confers implicit admin here. */
  discord_perms_grant_admin: z.boolean().default(true),
  /** web141a: the plugin verification code's state (never the code). */
  verification_code: z
    .lazy(() => GroupVerificationCodeStatusSchema)
    .default({ active: false, can_manage: false }),
});
export type AuthorizedUsersResponse = z.infer<typeof AuthorizedUsersResponseSchema>;

/**
 * Plugin verification code (web141a): the second factor for administering a
 * group from the RuneLite plugin. The code itself is returned exactly once, by
 * reveal/reset (`code`); every other payload carries only this status.
 */
export const GroupVerificationCodeStatusSchema = z.object({
  active: z.boolean(),
  issued_at: z.string().nullable().optional(),
  issued_by_user_id: z.number().int().nullable().optional(),
  issued_via: z.enum(["create", "reveal", "reset"]).nullable().optional(),
  cleared_at: z.string().nullable().optional(),
  cleared_reason: z.string().nullable().optional(),
  /** Whether the VIEWER may reveal/reset: the group's real owner only. */
  can_manage: z.boolean().default(false),
});
export type GroupVerificationCodeStatus = z.infer<typeof GroupVerificationCodeStatusSchema>;

/** POST /groups/{id}/verification-code/{reveal,reset}: the roster plus the code. */
export const VerificationCodeIssueResponseSchema = AuthorizedUsersResponseSchema.extend({
  code: z.string().regex(/^\d{3}-\d{3}-\d{3}$/),
});
export type VerificationCodeIssueResponse = z.infer<typeof VerificationCodeIssueResponseSchema>;

/** Staff view (GET/POST /admin/groups/{id}/verification-code[/clear]). */
export const AdminVerificationCodeStatusSchema = GroupVerificationCodeStatusSchema.omit({
  can_manage: true,
}).extend({
  owner_user_id: z.number().int().nullable().default(null),
});
export type AdminVerificationCodeStatus = z.infer<typeof AdminVerificationCodeStatusSchema>;

/* ---------------------------------------------------------------------------
 * Data removal (web137a): a player or group asking to be erased. Requests are
 * verified by staff in a support ticket, then purged after a 7-day grace.
 * ------------------------------------------------------------------------- */
export const DataRemovalStatusSchema = z.enum([
  "awaiting_verification",
  "scheduled",
  "completed",
  "cancelled",
  "rejected",
  "failed",
  // The 7-day undo after the erase (backend restores from its private export).
  "restore_requested",
  "restored",
  "restore_failed",
]);
export type DataRemovalStatus = z.infer<typeof DataRemovalStatusSchema>;

export const DataRemovalRequestSchema = z.object({
  id: z.number().int(),
  kind: z.enum(["player", "group"]),
  subject_id: z.number().int(),
  subject_name: z.string(),
  status: DataRemovalStatusSchema,
  ticket_id: z.number().int().nullable(),
  /** Players only: what to type in the game chatbox for the screenshot. */
  verification_phrase: z.string().nullable(),
  /** Unix seconds; set once staff approve. */
  purge_after: z.number().int().nullable(),
  created_at: z.number().int().nullable(),
  decided_at: z.number().int().nullable(),
  completed_at: z.number().int().nullable(),
  /** Before the erase: cancel. After it (status completed): undo, until `restorable_until`. */
  can_cancel: z.boolean(),
  /** Unix seconds; set while an erased request can still be undone. */
  restorable_until: z.number().int().nullable().optional(),
});
export type DataRemovalRequest = z.infer<typeof DataRemovalRequestSchema>;

export const MyDataRemovalsSchema = z.object({
  requests: z.array(DataRemovalRequestSchema),
});
export type MyDataRemovals = z.infer<typeof MyDataRemovalsSchema>;

export const GroupDataRemovalSchema = z.object({
  request: DataRemovalRequestSchema.nullable(),
  /** Only the group's owner (or site staff) may ask. */
  can_request: z.boolean(),
});
export type GroupDataRemoval = z.infer<typeof GroupDataRemovalSchema>;

/**
 * Notification blacklist — items and NPCs a group never wants announced in its
 * Discord channels. The submission is still recorded, scored and counted on the
 * lootboard and the leaderboards; only the announcement is withheld.
 *
 * `match_key` is the normalized form the backend pipeline matches submissions
 * by ("Twisted Bow" → `twisted-bow`). It is surfaced so the UI can explain what
 * an entry actually catches rather than implying an exact-string match.
 */
export const BlacklistEntryTypeSchema = z.enum(["item", "npc", "region"]);
export type BlacklistEntryType = z.infer<typeof BlacklistEntryTypeSchema>;

export const NotificationBlacklistEntrySchema = z.object({
  id: z.number().int(),
  entry_type: BlacklistEntryTypeSchema,
  name: z.string(),
  match_key: z.string(),
  /** item_id / npc_id for the icon; null when the name was typed by hand.
   * For a region entry this is the map region id, and only when the entry IS
   * a raw id — an area name spans several regions, so none of them names it. */
  game_id: z.number().int().nullable().default(null),
  added_at: z.string().nullable().default(null),
  /** Region entries only: the area a raw region id belongs to, for display.
   * The entry still mutes exactly that one region, not the whole area. */
  resolved_name: z.string().nullable().default(null),
  /** Region entries only: "area" mutes every region the area spans, "region"
   * mutes exactly one. */
  covers: z.enum(["area", "region"]).nullable().default(null),
});
export type NotificationBlacklistEntry = z.infer<typeof NotificationBlacklistEntrySchema>;

/** One named area from the region picker: the name is what a "region" entry is
 * added under, and the ids are shown so two same-named areas can be told apart. */
export const RegionAreaSchema = z.object({
  name: z.string(),
  type: z.string(),
  regions: z.array(z.number().int()),
});
export type RegionArea = z.infer<typeof RegionAreaSchema>;

export const RegionListSchema = z.object({
  regions: z.array(RegionAreaSchema),
  types: z.array(z.string()),
});
export type RegionList = z.infer<typeof RegionListSchema>;

export const NotificationBlacklistSchema = z.object({
  entries: z.array(NotificationBlacklistEntrySchema),
  /** Server-enforced cap; the editor stops offering "add" at this many. */
  limit: z.number().int(),
});
export type NotificationBlacklist = z.infer<typeof NotificationBlacklistSchema>;

/** Mirrors `MAX_ENTRIES_PER_GROUP` in `web_api/routes/group_blacklist.py`, and
 * used only when a response omits the cap. The live number always comes from
 * the API. */
export const NOTIFICATION_BLACKLIST_LIMIT = 250;

/** Adds and removes echo the whole list back, so the editor can replace its
 * state without guessing the server's normalization or ordering — but an API
 * build that answers those two with `entries` alone must not read as a failed
 * mutation. The row is already written by then; rejecting the response showed
 * an error over a change that had happened. The cap is the one field a mutation
 * may leave out. */
export const NotificationBlacklistMutationSchema = NotificationBlacklistSchema.extend({
  limit: z.number().int().default(NOTIFICATION_BLACKLIST_LIMIT),
});

/**
 * Always-announce list — the blacklist's inverse: items and NPCs whose drops
 * are announced even below the group's minimum notification value (built for
 * the "notable" zero-value kits and pieces the plugin force-screenshots). The
 * wire payload is identical to the blacklist's, so it reuses those schemas;
 * only the entry-type universe differs — no `region` entries, because the list
 * bypasses exactly one gate (a drop's value minimum) and drops carry no region.
 */
export const AlwaysListEntryTypeSchema = z.enum(["item", "npc"]);
export type AlwaysListEntryType = z.infer<typeof AlwaysListEntryTypeSchema>;

/** web64a: a group event manager — full event control, no group-admin access.
 * Web-only (keyed on a DropTracker user id; no Discord bot grant). */
export const EventManagerSchema = z.object({
  user_id: z.number().int(),
  discord_id: z.string().nullable(),
  username: z.string().nullable(),
});
export type EventManager = z.infer<typeof EventManagerSchema>;

export const EventManagersResponseSchema = z.object({
  managers: z.array(EventManagerSchema),
});
export type EventManagersResponse = z.infer<typeof EventManagersResponseSchema>;

/** Pipeline heartbeat + clan activity for the admin diagnostics panel.
 *
 * Every field added by web111a carries a `.default()`. The backend and this app
 * deploy independently, so the page has to keep rendering against a Web API
 * that has not shipped the richer payload yet — without the defaults the whole
 * panel would throw on `parse` for the length of a staggered deploy. */
export const GroupDiagnosticsSchema = z.object({
  intake_healthy: z.boolean(),
  last_submission_ts: z.number().int().nullable(),
  members_synced_ts: z.number().int().nullable(),
  /** Discord announcements per day. Not "submissions": `notified` only gets a
   *  row when a drop clears the group's announce threshold and posts. */
  activity_7d: z.array(z.object({ date: z.string(), submissions: z.number().int() })),
  warnings: z.array(z.string()).default([]),

  range_days: z.number().int().default(7),
  generated_ts: z.number().int().nullable().default(null),
  last_announcement_ts: z.number().int().nullable().default(null),
  /** True when the roster is too large to summarise (the all-players group). */
  oversized: z.boolean().default(false),
  totals: z
    .object({
      drops: z.number().int(),
      gp: z.number(),
      announcements: z.number().int(),
      active_players: z.number().int(),
    })
    .nullable()
    .default(null),
  /** Same-length window immediately before this one, for the trend arrows. */
  previous_totals: z
    .object({
      drops: z.number().int(),
      gp: z.number(),
      active_players: z.number().int(),
    })
    .nullable()
    .default(null),
  daily: z
    .array(
      z.object({
        date: z.string(),
        drops: z.number().int(),
        gp: z.number(),
        players: z.number().int(),
        announcements: z.number().int().default(0),
      }),
    )
    .default([]),
  /** 7x24 drop counts, `[weekday][hour]`, weekday 0 = Monday, hours in UTC. */
  hour_matrix: z.array(z.array(z.number().int())).default([]),
  coverage: z
    .object({
      roster: z.number().int(),
      active_7d: z.number().int(),
      active_30d: z.number().int(),
      active_window: z.number().int(),
      tracked_ever: z.number().int(),
      hidden: z.number().int().default(0),
      ignored: z.number().int().default(0),
    })
    .nullable()
    .default(null),
  kinds: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        count: z.number().int(),
        last_ts: z.number().int().nullable(),
      }),
    )
    .default([]),
  top_players: z
    .array(
      z.object({
        player_id: z.number().int(),
        player_name: z.string(),
        gp: z.number(),
        drops: z.number().int(),
      }),
    )
    .default([]),
  top_npcs: z
    .array(
      z.object({
        npc_id: z.number().int(),
        npc_name: z.string(),
        gp: z.number(),
        drops: z.number().int(),
      }),
    )
    .default([]),
  /** Boards the bot could not update because their thread is archived and it
   * may not reopen it (backend utils/discord_threads). Read live, not cached. */
  channel_problems: z
    .array(
      z.object({
        feature: z.string(),
        label: z.string(),
        channel_id: z.string(),
        thread_name: z.string(),
        state: z.string(),
        locked: z.boolean(),
        checked_at: z.number(),
      }),
    )
    .default([]),
});
export type GroupDiagnostics = z.infer<typeof GroupDiagnosticsSchema>;

/** Windows the diagnostics panel offers. Mirrors `DIAG_RANGE_DAYS` in the
 *  backend route; anything else is coerced to 30 there. */
export const GROUP_DIAGNOSTICS_RANGES = [7, 30, 90] as const;
export type GroupDiagnosticsRange = (typeof GROUP_DIAGNOSTICS_RANGES)[number];

/** Group-creation wizard payloads (FRONTEND_PLAN.md §6.3, §7.1). */
export const WomGroupPreviewSchema = z.object({
  wom_id: z.number().int(),
  name: z.string(),
  member_count: z.number().int(),
  already_registered: z.boolean(),
});
export type WomGroupPreview = z.infer<typeof WomGroupPreviewSchema>;

export const GuildStatusSchema = z.object({
  guild_id: z.string(),
  bot_present: z.boolean(),
  owns_group: z.boolean(),
  group_id: z.number().int().nullable(),
});
export type GuildStatus = z.infer<typeof GuildStatusSchema>;

export const CreateGroupInputSchema = z.object({
  // groups.group_name is VARCHAR(30); the backend rejects longer names.
  name: z.string().min(1).max(30),
  wom_id: z.number().int().positive(),
  guild_id: z.string().min(1),
  discord_url: z.string().url().optional().or(z.literal("")),
});
export type CreateGroupInput = z.infer<typeof CreateGroupInputSchema>;

export const CreateGroupResultSchema = z.object({
  id: z.number().int(),
  name: z.string().optional(),
  wom_id: z.number().int().nullable().optional(),
  guild_id: z.string().nullable().optional(),
  /** web141a: the new group's plugin verification code, shown this once. Null
   * if issuing it failed; the owner can then reveal it from Roles & access. */
  verification_code: z.string().nullable().optional(),
});
export type CreateGroupResult = z.infer<typeof CreateGroupResultSchema>;

/** Discord servers the caller can manage (GET /me/guilds — wizard server picker). */
export const ManageableGuildSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon_url: z.string().nullable().optional(),
  has_group: z.boolean(),
  group_id: z.number().int().nullable().optional(),
});
export type ManageableGuild = z.infer<typeof ManageableGuildSchema>;

export const MyGuildsSchema = z.object({
  guilds: z.array(ManageableGuildSchema),
  /** False when the login-time guild cache is cold (old session / declined scope). */
  cached: z.boolean(),
});
export type MyGuilds = z.infer<typeof MyGuildsSchema>;

/** GET /meta/bot-invite — public bot application info for "Invite the bot". */
export const BotInviteSchema = z.object({
  client_id: z.string(),
  permissions: z.string().nullable().optional(),
  invite_url: z.string(),
});
export type BotInvite = z.infer<typeof BotInviteSchema>;

/**
 * RSN claim flow (mirrors the Discord /claim-rsn rules: players exist only via
 * plugin submissions; claimed accounts are refused — disputes via tickets).
 */
export const ClaimStatusSchema = z.enum([
  "not_found",
  "claimable",
  "claimed",
  "claimed_by_other",
  "already_yours",
]);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

const ClaimPlayerRefSchema = z.object({ id: z.number().int(), name: z.string() });
const ClaimGroupRefSchema = z.object({ id: z.number().int(), name: z.string() });

export const ClaimPreviewSchema = z.object({
  status: ClaimStatusSchema,
  player: ClaimPlayerRefSchema.nullable(),
  /** Group a claim would attach to (guild context only; global fallback omitted). */
  group: ClaimGroupRefSchema.nullable(),
});
export type ClaimPreview = z.infer<typeof ClaimPreviewSchema>;

export const ClaimResultSchema = z.object({
  status: ClaimStatusSchema,
  player: ClaimPlayerRefSchema.nullable(),
  group: ClaimGroupRefSchema.nullable(),
  /** The caller's refreshed linked accounts. */
  players: z.array(ClaimPlayerRefSchema),
});
export type ClaimResult = z.infer<typeof ClaimResultSchema>;

/** POST /me/players/claim-dispute: the ticket about an account someone else claimed. */
export const ClaimDisputeSchema = z.object({ ticket_id: z.number().int(), created: z.boolean() });
export type ClaimDispute = z.infer<typeof ClaimDisputeSchema>;

/**
 * Group recurring subscriptions / upgrades (FRONTEND_PLAN.md §14.1 `/Upgrades/`,
 * §9 "group upgrade status"). Replaces the points-based feature store: a group
 * subscribes to a recurring tier; billing lifecycle lives in the backend.
 */
export const SubscriptionTierSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string().optional(),
  /** Who this tier applies to: group upgrade vs personal supporter. */
  scope: z.enum(["group", "user"]).default("group"),
  /** Price in minor currency units (e.g. cents) per interval. */
  price_cents: z.number().int().nonnegative(),
  currency: z.string().default("USD"),
  interval: z.enum(["month", "year"]).default("month"),
  /** Human-readable perks for the tier card. */
  features: z.array(z.string()).default([]),
  /** Machine-readable capabilities (runtime access control). */
  entitlements: TierEntitlementsSchema.default({}),
  /** Cosmetic display style granted to subscribed groups (see ./tier-flair). */
  flair: TierFlairSchema,
  recommended: z.boolean().default(false),
});
export type SubscriptionTier = z.infer<typeof SubscriptionTierSchema>;

export const SubscriptionStatus = [
  "none",
  "active",
  "trialing",
  "past_due",
  "canceled",
  "expired",
] as const;

/**
 * One contribution "leg" of a group's subscription pool. Multiple members may
 * each hold their own recurring payment; the group's effective tier is the
 * most expensive tier covered by the sum of live legs (backend
 * `db/entitlements.py effective_group_subscription`).
 */
export const GroupSubscriptionLegSchema = z.object({
  id: z.number().int(),
  /** Payer; null on legacy PayPal agreements and comped/manual grants. */
  user_id: z.number().int().nullable(),
  user_name: z.string().nullable().optional(),
  /** Tier the leg was purchased toward (informational). */
  tier_key: z.string().nullable(),
  /** Recurring charge in minor units; null on legacy rows (tier price applies). */
  amount_cents: z.number().int().nullable(),
  provider: z.enum(["patreon", "stripe", "paypal", "manual", "nitro"]).nullable(),
  status: z.enum(SubscriptionStatus),
  current_period_end: z.number().int().nullable(),
  cancel_at_period_end: z.boolean().default(false),
  /** True when the leg belongs to the requesting user. */
  mine: z.boolean().default(false),
});
export type GroupSubscriptionLeg = z.infer<typeof GroupSubscriptionLegSchema>;

/** Nitro-boost contribution summary attached to a group's subscription: how many
 * boosts its members have placed on the DropTracker Discord and the resulting
 * monthly pool credit (see services/nitro_attribution.py). */
export const GroupSubscriptionNitroSchema = z.object({
  /** Boost SLOTS, not distinct members — one member can place several. */
  boost_count: z.number().int(),
  /** @deprecated Pre-multi-boost name for `boost_count`; same value. */
  booster_count: z.number().int(),
  monthly_cents: z.number().int(),
  per_boost_cents: z.number().int(),
});
export type GroupSubscriptionNitro = z.infer<typeof GroupSubscriptionNitroSchema>;

export const GroupSubscriptionSchema = z.object({
  group_id: z.number().int(),
  /** EFFECTIVE tier key — what the live pool covers; null on the free plan. */
  tier_key: z.string().nullable(),
  status: z.enum(SubscriptionStatus),
  /** Single distinct live-leg provider, or null when mixed/none. */
  provider: z.enum(["patreon", "stripe", "paypal", "manual", "nitro"]).nullable(),
  /** Unix seconds when the soonest live leg ends (pool could shrink). */
  current_period_end: z.number().int().nullable(),
  /** True only when EVERY live leg is winding down. */
  cancel_at_period_end: z.boolean().default(false),
  /** Sum of live legs' monthly-normalized contributions. */
  total_monthly_cents: z.number().int().optional(),
  /** Per-leg breakdown (present on Web API reads). */
  legs: z.array(GroupSubscriptionLegSchema).optional(),
  /** Resolved capabilities for this group's effective tier (present on Web API reads). */
  entitlements: GroupEntitlementsSchema.optional(),
  /** Nitro-boost contribution to the pool; null when no members are boosting. */
  nitro: GroupSubscriptionNitroSchema.nullable().optional(),
});
export type GroupSubscription = z.infer<typeof GroupSubscriptionSchema>;

/** GET/POST /api/v1/me/nitro-boost — which of the signed-in user's groups a
 * Nitro boost they place on the DropTracker Discord supports. */
export const MyNitroBoostSchema = z.object({
  per_boost_cents: z.number().int(),
  /** Boosts this user has placed (a member can boost more than once). */
  boost_slots: z.number().int().default(1),
  /** boost_slots × per_boost_cents — what they contribute in total. */
  monthly_cents: z.number().int().optional(),
  /** The group the user explicitly chose, or null (auto-pick applies). */
  designated_group_id: z.number().int().nullable(),
  /** The group the reconciler would credit right now. */
  effective_group_id: z.number().int().nullable(),
  groups: z.array(z.object({ id: z.number().int(), name: z.string() })),
});
export type MyNitroBoost = z.infer<typeof MyNitroBoostSchema>;

/** GET /api/v1/me/group-memberships (and the opt-out POST/DELETE, which return
 * the same shape) — each linked account, the clans it is in, and the clans it
 * left for good (ticket #571). The site-wide DropTracker group is never listed. */
export const MyGroupMembershipsSchema = z.object({
  players: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      groups: z.array(z.object({ id: z.number().int(), name: z.string() })),
      opted_out: z.array(
        z.object({ id: z.number().int(), name: z.string(), since: z.string().nullable() }),
      ),
    }),
  ),
});
export type MyGroupMemberships = z.infer<typeof MyGroupMembershipsSchema>;

/** GET /api/v1/admin/nitro-boosts — boost-slot attribution for the superadmin
 * dashboard. Discord exposes no per-member boost count, so some slots can only
 * be assigned by hand (see services/nitro_attribution.py). */
export const AdminNitroBoostEntrySchema = z.object({
  discord_id: z.string(),
  user_id: z.number().int().nullable(),
  username: z.string().nullable(),
  /** Slots credited to this member. */
  slots: z.number().int(),
  /** Where `slots` came from: an admin override, a boost system message, or the
   * one-slot-per-booster default. */
  source: z.enum(["manual", "message", "default"]),
  override: z.number().int().nullable(),
  observed: z.number().int().nullable(),
  group_id: z.number().int().nullable(),
  group_name: z.string().nullable(),
  monthly_cents: z.number().int(),
});
export type AdminNitroBoostEntry = z.infer<typeof AdminNitroBoostEntrySchema>;

export const AdminNitroBoostSnapshotSchema = z.object({
  /** Unix seconds of the bot's last reconcile. */
  at: z.number().int(),
  per_boost_cents: z.number().int(),
  /** Guild.premium_subscription_count — the authoritative slot total. */
  guild_total: z.number().int().nullable(),
  /** Distinct members currently boosting. */
  boosters: z.number().int(),
  /** Slots actually credited to a member. */
  attributed: z.number().int(),
  /** Slots the guild reports that nothing could pin on a member. Deliberately
   * uncredited — assign them with an override. */
  unattributed: z.number().int(),
  /** Slots claimed beyond the guild total that trimming couldn't resolve. */
  over_attributed: z.number().int(),
  trimmed: z.number().int(),
  entries: z.array(AdminNitroBoostEntrySchema),
});
export type AdminNitroBoostSnapshot = z.infer<typeof AdminNitroBoostSnapshotSchema>;

export const AdminNitroBoostsSchema = z.object({
  per_boost_cents: z.number().int(),
  /** Null until the bot has published a reconcile. */
  snapshot: AdminNitroBoostSnapshotSchema.nullable(),
  /** Every override on record, including for members who have stopped boosting. */
  overrides: z.array(
    z.object({
      user_id: z.number().int(),
      username: z.string().nullable(),
      discord_id: z.string().nullable(),
      slots: z.number().int(),
    }),
  ),
});
export type AdminNitroBoosts = z.infer<typeof AdminNitroBoostsSchema>;

/** Public pool summary (GET /groups/{id}/subscription/summary) — feeds the
 * member-facing "Support this clan" card; carries no personal data. */
export const GroupSubscriptionSummarySchema = z.object({
  group_id: z.number().int(),
  tier_key: z.string().nullable(),
  tier_name: z.string().nullable(),
  total_monthly_cents: z.number().int(),
  next_tier: z
    .object({
      key: z.string(),
      name: z.string(),
      price_cents: z.number().int(),
      delta_cents: z.number().int(),
    })
    .nullable()
    .optional(),
});
export type GroupSubscriptionSummary = z.infer<typeof GroupSubscriptionSummarySchema>;

/**
 * User-level supporter subscription (GET /api/v1/users/me/subscription).
 * Same lifecycle as GroupSubscription, scoped to the signed-in user.
 */
export const UserSubscriptionSchema = z.object({
  user_id: z.number().int(),
  tier_key: z.string().nullable(),
  status: z.enum(SubscriptionStatus),
  provider: z.enum(["patreon", "stripe", "paypal", "manual", "nitro"]).nullable(),
  /** Pay-what-you-want: the chosen recurring amount in minor units
   * (the tier's price_cents is the minimum). Null on legacy rows. */
  amount_cents: z.number().int().nullable().optional(),
  current_period_end: z.number().int().nullable(),
  cancel_at_period_end: z.boolean().default(false),
  /** Resolved supporter entitlements (present on Web API reads). */
  entitlements: UserEntitlementsSchema.optional(),
});
export type UserSubscription = z.infer<typeof UserSubscriptionSchema>;

/** Provider-hosted checkout/billing redirect. `url` is null when unavailable. */
export const CheckoutSessionSchema = z.object({ url: z.string().nullable() });
export type CheckoutSession = z.infer<typeof CheckoutSessionSchema>;

/** Editable tier definition for superadmin tier management (FRONTEND_PLAN.md §9). */
export const SubscriptionTierInputSchema = SubscriptionTierSchema;
export type SubscriptionTierInput = z.infer<typeof SubscriptionTierInputSchema>;

/**
 * Custom Discord embed templates (subscription-gated, `custom_embeds`
 * entitlement). Backed by `group_embeds` / `group_embed_fields`; group 1 holds
 * the system defaults every non-subscribed group falls back to.
 */
export const EMBED_TYPES = [
  "drop",
  "clog",
  "pb",
  "ca",
  "pet",
  "pet_dupe",
  "level_up",
  "quest",
  "death",
  "diary",
  "slayer",
  "pvp_kill",
  "pvp_death",
  "lb",
] as const;
export type EmbedType = (typeof EMBED_TYPES)[number];

/**
 * Marks a label for translation (identity). The web app's `msg()` lives in
 * apps/web/lib/i18n and can't be imported here; the web renders these with
 * `t(label)` and its i18n checker reads the `msg("…")` calls.
 */
const msg = <S extends string>(s: S) => s;

export const EMBED_TYPE_LABELS: Record<EmbedType, string> = {
  drop: msg("Drops"),
  clog: msg("Collection log"),
  pb: msg("Personal bests"),
  ca: msg("Combat achievements"),
  pet: msg("Pets"),
  pet_dupe: msg("Duplicate pets"),
  level_up: msg("Level ups"),
  quest: msg("Quests"),
  death: msg("Deaths"),
  diary: msg("Achievement diaries"),
  slayer: msg("Slayer tasks"),
  pvp_kill: msg("PvP kills"),
  pvp_death: msg("PvP deaths"),
  lb: msg("Lootboard"),
};

/**
 * Types whose message carries text above the embed ("X received a drop:").
 * The lootboard edits one standing message and sends none.
 */
export const EMBED_CONTENT_TYPES: readonly EmbedType[] = EMBED_TYPES.filter((t) => t !== "lb");
export const EMBED_CONTENT_MAX = 2000;

/**
 * The "Notification style" plain-text option that covers each embed type
 * (group config `plain_text_notification_types`, see PLAIN_TEXT_TYPE_OPTIONS).
 * The lootboard is an image board and never plain text.
 */
export const EMBED_PLAIN_TEXT_OPTION: Record<EmbedType, string | null> = {
  drop: "drop",
  clog: "clog",
  pb: "pb",
  ca: "ca",
  pet: "pet",
  pet_dupe: "pet",
  level_up: "level_up",
  quest: "quest",
  death: "death",
  diary: "diary",
  slayer: "slayer",
  pvp_kill: "pvp",
  pvp_death: "pvp",
  lb: null,
};

/** A group's plain-text choices, as the embed editor needs them. */
export interface PlainTextChoice {
  /** `notifications_plain_text`: every type is plain text. */
  all: boolean;
  /** `plain_text_notification_types`: option values. */
  options: string[];
}

export function plainTextChoice(config: Record<string, unknown> | null | undefined): PlainTextChoice {
  const raw = config?.["plain_text_notification_types"];
  return {
    all: config?.["notifications_plain_text"] === true,
    options: typeof raw === "string" ? raw.split(",").map((v) => v.trim()).filter(Boolean) : [],
  };
}

/** Whether an embed type is sent without its embed under these choices. */
export function isPlainTextEmbedType(type: EmbedType, choice: PlainTextChoice | null | undefined): boolean {
  const option = EMBED_PLAIN_TEXT_OPTION[type];
  if (!choice || option === null) return false;
  return choice.all || choice.options.includes(option);
}
/** @everyone / @here are refused in message text; roles and users are fine. */
export const MASS_MENTION_RE = /@(everyone|here)\b/i;

export const EmbedFieldSchema = z.object({
  name: z.string(),
  value: z.string(),
  inline: z.boolean().default(true),
});
export type EmbedField = z.infer<typeof EmbedFieldSchema>;

/**
 * Notification types the design editor can send a test of (suggestion #292).
 * Mirrors the backend's services/test_notifications.TESTABLE_TYPES.
 */
export const TESTABLE_EMBED_TYPES: readonly EmbedType[] = [
  "drop", "clog", "pb", "ca", "pet", "pet_dupe", "level_up", "quest", "death", "diary", "slayer",
];

/** POST /groups/{id}/embeds/{type}/test: the test was queued for the bot to send. */
export const EmbedTestResultSchema = z.object({
  ok: z.literal(true),
  /** The group posts this type combined, so the test is a combined post. */
  combined: z.boolean().default(false),
  /** The account the sample is posted as. */
  player_name: z.string().nullable().default(null),
});
export type EmbedTestResult = z.infer<typeof EmbedTestResultSchema>;

export const GroupEmbedSchema = z.object({
  embed_type: z.enum(EMBED_TYPES),
  title: z.string(),
  /**
   * Makes the title clickable. Discord renders titles as plain text, so a
   * markdown link written into `title` shows its raw brackets — this is the
   * only mechanism. Null keeps the wiki auto-link the backend applies when the
   * title mentions {npc_name}/{item_name}.
   */
  url: z.string().nullable().default(null),
  description: z.string().default(""),
  /** Hex color like `#ffb83f`, or null for Discord's default. */
  color: z.string().nullable().default(null),
  thumbnail: z.string().nullable().default(null),
  image: z.string().nullable().default(null),
  timestamp: z.boolean().default(false),
  fields: z.array(EmbedFieldSchema).default([]),
  /**
   * The message text sent above the embed. Null keeps the built-in line (see
   * `default_content`); "" sends no text. `{player_mention}` pings the player
   * when their settings allow it.
   */
  content: z.string().nullable().default(null),
});
export type GroupEmbed = z.infer<typeof GroupEmbedSchema>;

/** Per-type editor payload: the group's own template + the system default. */
export const GroupEmbedsResponseSchema = z.object({
  embeds: z.array(
    z.object({
      embed_type: z.enum(EMBED_TYPES),
      custom: GroupEmbedSchema.nullable(),
      default: GroupEmbedSchema.nullable(),
      /** The text a design with null `content` is sent with; null = none (lb). */
      default_content: z.string().nullable().default(null),
      /** The built-in line when this type goes out as plain text (no embed). */
      plain_default_content: z.string().nullable().default(null),
    }),
  ),
});
export type GroupEmbedsResponse = z.infer<typeof GroupEmbedsResponseSchema>;

/**
 * PUT body for saving a group's template for one embed type. The title may be
 * blank — Discord sends an embed without one, and the shipped combat
 * achievement default has none — but the embed must say something.
 */
export const GroupEmbedInputSchema = z
  .object({
    title: z.string().max(255),
    url: z.string().max(200).nullable().optional(),
    description: z.string().max(1000).default(""),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable()
      .optional(),
    thumbnail: z.string().max(200).nullable().optional(),
    image: z.string().max(200).nullable().optional(),
    timestamp: z.boolean().default(false),
    fields: z.array(EmbedFieldSchema).max(25).default([]),
    content: z
      .string()
      .max(EMBED_CONTENT_MAX)
      .refine((c) => !MASS_MENTION_RE.test(c), {
        message: "Message text can't ping @everyone or @here. Mention a role instead.",
      })
      .nullable()
      .optional(),
  })
  .refine((e) => e.title.trim() !== "" || e.description.trim() !== "" || e.fields.length > 0, {
    message: "An embed needs a title, a description or at least one field.",
    path: ["title"],
  });
export type GroupEmbedInput = z.infer<typeof GroupEmbedInputSchema>;

/**
 * Staff: the site-wide embed defaults (template group 1) behind the ACP's
 * Default embeds page. `template` is the stored default. `builtin` is the embed
 * the sender builds in code for the types that have no stored default
 * (quest/death/diary), written as a template — close rather than exact, since a
 * template cannot branch. The counts say who an edit does not reach: groups
 * with their own template, and how many of those are sent theirs because
 * their plan includes custom designs.
 */
export const EmbedDefaultEntrySchema = z.object({
  embed_type: z.enum(EMBED_TYPES),
  template: GroupEmbedSchema.nullable(),
  builtin: GroupEmbedSchema.nullable(),
  /** The message text the sender writes when the default sets none. */
  builtin_content: z.string().nullable().default(null),
  custom_count: z.number().int(),
  override_count: z.number().int(),
});
export type EmbedDefaultEntry = z.infer<typeof EmbedDefaultEntrySchema>;

export const EmbedDefaultsResponseSchema = z.object({
  embeds: z.array(EmbedDefaultEntrySchema),
});
export type EmbedDefaultsResponse = z.infer<typeof EmbedDefaultsResponseSchema>;

/**
 * Notification footers (web140a, `custom_footer` entitlement): replace or
 * remove the DropTracker footer, for every message (`all`) or per type
 * (`types`; a type left out follows `all`, or its fallback type first).
 */
export const FOOTER_TYPES = [
  "drop",
  "clog",
  "pb",
  "ca",
  "pet",
  "pet_dupe",
  "level_up",
  "xp_milestone",
  "kc",
  "rank",
  "quest",
  "death",
  "diary",
  "slayer",
  "pvp_kill",
  "pvp_death",
  "lb",
] as const;
export type FooterType = (typeof FOOTER_TYPES)[number];

export const FOOTER_TYPE_LABELS: Record<FooterType, string> = {
  ...EMBED_TYPE_LABELS,
  xp_milestone: msg("XP milestones"),
  kc: msg("Kill count milestones"),
  rank: msg("Hiscore rank milestones"),
};

export const FOOTER_MODES = ["default", "none", "custom"] as const;
export type FooterMode = (typeof FOOTER_MODES)[number];
export const FOOTER_TEXT_MAX = 2048;

export const FooterChoiceSchema = z.object({
  mode: z.enum(FOOTER_MODES),
  text: z.string().nullable().default(null),
});
export type FooterChoice = z.infer<typeof FooterChoiceSchema>;

export const NotificationFootersSchema = z.object({
  entitled: z.boolean(),
  /** The DropTracker footer, as sent when nothing is chosen. */
  default_footer: z.string().nullable(),
  footer_types: z.array(z.enum(FOOTER_TYPES)),
  fallback_types: z.record(z.string(), z.string()).default({}),
  all: FooterChoiceSchema.nullable(),
  types: z.record(z.string(), FooterChoiceSchema).default({}),
});
export type NotificationFooters = z.infer<typeof NotificationFootersSchema>;

export const NotificationFootersInputSchema = z.object({
  all: FooterChoiceSchema.nullable(),
  types: z.record(z.string(), FooterChoiceSchema),
});
export type NotificationFootersInput = z.infer<typeof NotificationFootersInputSchema>;

/**
 * Superadmin: backend service control (FRONTEND_PLAN.md §9, §14.1
 * `ServiceManagement`). The three managed units.
 */
export const SERVICE_UNITS = [
  "droptracker-api",
  "droptracker-webapi",
  "droptracker-node",
  "droptracker-node-blue",
  "droptracker-node-green",
  "droptracker-core",
  "droptracker-webhooks",
  "droptracker-heartbeat",
  "droptracker-hof",
  "droptracker-webhook-consumer",
  "droptracker-events",
  "droptracker-lootboards",
  "droptracker-player-updates",
  "droptracker-video-worker",
  "nginx",
  "mariadb",
  "redis-server",
] as const;

export const ServiceStatusSchema = z.object({
  unit: z.string(),
  name: z.string(),
  status: z.enum(["running", "stopped", "failed", "starting", "stopping", "unknown"]),
  active: z.boolean(),
  /** Unix seconds since the current state began. */
  since: z.number().int().nullable(),
  // -- enriched fields (older backends omit them; all defaulted) ----------
  description: z.string().nullish(),
  category: z.string().default("Services"),
  /**
   * service = normal unit (start/stop/restart) · web = traffic-serving Next.js
   * colour (confirm-restart only) · deploy = blue-green deploy trigger
   * (restart = zero-downtime deploy) · infra = read-only system service.
   */
  kind: z.enum(["service", "web", "deploy", "infra"]).default("service"),
  port: z.number().int().nullish(),
  sub_state: z.string().nullish(),
  memory_mb: z.number().nullish(),
  n_restarts: z.number().int().default(0),
  enabled: z.boolean().default(true),
  /** systemd Result — for the deploy oneshot this is the last deploy outcome. */
  last_result: z.string().nullish(),
  /** Control actions the backend permits for this unit. */
  actions: z.array(z.enum(["start", "stop", "restart"])).default(["start", "stop", "restart"]),
  confirm_stop: z.boolean().default(false),
  confirm_restart: z.boolean().default(false),
});
export type ServiceStatus = z.infer<typeof ServiceStatusSchema>;

export const ServiceActionSchema = z.object({
  action: z.enum(["start", "stop", "restart"]),
});
export type ServiceAction = z.infer<typeof ServiceActionSchema>;

export const ServiceLogsSchema = z.object({
  unit: z.string(),
  lines: z.array(z.string()),
});
export type ServiceLogs = z.infer<typeof ServiceLogsSchema>;

/**
 * Superadmin: nightly database backup visibility (/admin/backups).
 * Mirrors the backend's droptracker-db-backup unit + local set scan.
 */
export const BackupFileSchema = z.object({
  name: z.string(),
  size: z.number().int(),
  /** Unix seconds. */
  modified: z.number().int(),
});
export type BackupFile = z.infer<typeof BackupFileSchema>;

export const BackupSetSchema = z.object({
  /** UTC date of the set, YYYY-MM-DD. */
  date: z.string(),
  status: z.enum(["complete", "in_progress", "incomplete"]),
  total_bytes: z.number().int(),
  files: z.array(BackupFileSchema),
});
export type BackupSet = z.infer<typeof BackupSetSchema>;

export const BackupOverviewSchema = z.object({
  unit: z.string(),
  running: z.boolean(),
  timer: z.object({
    enabled: z.boolean(),
    active: z.boolean(),
    next_run: z.number().int().nullable(),
    last_trigger: z.number().int().nullable(),
  }),
  last_run: z
    .object({
      started: z.number().int(),
      finished: z.number().int().nullable(),
      duration_seconds: z.number().int().nullable(),
      success: z.boolean(),
      result: z.string(),
      exit_status: z.number().int().nullable(),
    })
    .nullable(),
  sets: z.array(BackupSetSchema),
  disk: z.object({
    free_bytes: z.number().int(),
    total_bytes: z.number().int(),
  }),
  retention: z.object({
    local_days: z.number().int(),
    remote_days: z.number().int(),
  }),
});
export type BackupOverview = z.infer<typeof BackupOverviewSchema>;

export const BackupOffsiteSchema = z.object({
  bucket: z.string(),
  prefix: z.string(),
  total_bytes: z.number().int(),
  days: z.array(
    z.object({
      date: z.string(),
      objects: z.number().int(),
      total_bytes: z.number().int(),
      files: z.array(BackupFileSchema),
    }),
  ),
});
export type BackupOffsite = z.infer<typeof BackupOffsiteSchema>;

/**
 * Superadmin: bucket-wide B2 storage usage + cost estimate (/admin/b2/usage).
 * Bandwidth/egress is NOT included — B2's public API does not expose it.
 */
export const B2UsageSchema = z.object({
  bucket: z.string(),
  generated_at: z.number().int(),
  objects: z.number().int(),
  total_bytes: z.number().int(),
  prefixes: z.array(
    z.object({
      prefix: z.string(),
      objects: z.number().int(),
      total_bytes: z.number().int(),
    }),
  ),
  largest: z.array(
    z.object({
      key: z.string(),
      size: z.number().int(),
      modified: z.number().int(),
    }),
  ),
  estimate: z.object({
    storage_rate_usd_per_gb_month: z.number(),
    free_storage_bytes: z.number().int(),
    storage_usd_per_month: z.number(),
    free_egress_bytes_per_month: z.number().int(),
  }),
});
export type B2Usage = z.infer<typeof B2UsageSchema>;

/** Superadmin Discord message sender (FRONTEND_PLAN.md §14.1 actionSendMessage). */
export const DiscordSendInputSchema = z.object({
  channel_id: z.string().min(1),
  content: z.string().min(1).max(2000),
});
export type DiscordSendInput = z.infer<typeof DiscordSendInputSchema>;

/** Superadmin cross-content lookup (FRONTEND_PLAN.md §9, §14.1 Lookup). */
export const LOOKUP_CATEGORIES = [
  "player",
  "group",
  "drop",
  "clog",
  "pb",
  "ca",
  "pet",
  "item",
  "npc",
] as const;

export const AdminLookupResultSchema = z.object({
  category: z.enum(LOOKUP_CATEGORIES),
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  href: z.string().optional(),
});
export type AdminLookupResult = z.infer<typeof AdminLookupResultSchema>;

export const AdminLookupResponseSchema = z.object({
  results: z.array(AdminLookupResultSchema),
});
export type AdminLookupResponse = z.infer<typeof AdminLookupResponseSchema>;

/**
 * Superadmin personal-best NPC blocklist. Some NPCs have no real personal best
 * (the game exposes none, so our tracking is bugged and stores junk). Blocking
 * an NPC drops future PB submissions for it and permanently purges its existing
 * rows. A "boss" bundles the variant npc_ids that share a name (e.g. Giant Mole
 * -> two ids), which are always blocked/unblocked together.
 */
export const PbBlockBossSchema = z.object({
  name: z.string(),
  npc_ids: z.array(z.number().int()),
  /** Existing personal_best rows for this boss (0 once purged). */
  pb_count: z.number().int(),
});
export type PbBlockBoss = z.infer<typeof PbBlockBossSchema>;

/** GET /admin/pb-blocks */
export const PbBlockListSchema = z.object({
  bosses: z.array(PbBlockBossSchema),
  blocked_ids: z.array(z.number().int()),
});
export type PbBlockList = z.infer<typeof PbBlockListSchema>;

/** One search hit (GET /admin/pb-blocks/search) — a boss, plus whether it is
 * already fully blocked. */
export const PbBlockSearchResultSchema = PbBlockBossSchema.extend({
  blocked: z.boolean(),
});
export type PbBlockSearchResult = z.infer<typeof PbBlockSearchResultSchema>;

export const PbBlockSearchResponseSchema = z.object({
  results: z.array(PbBlockSearchResultSchema),
});
export type PbBlockSearchResponse = z.infer<typeof PbBlockSearchResponseSchema>;

/** Result of adding/removing a block (POST/DELETE /admin/pb-blocks). */
export const PbBlockMutationSchema = z.object({
  ok: z.boolean(),
  blocked_ids: z.array(z.number().int()),
  bosses: z.array(PbBlockBossSchema).default([]),
  added_ids: z.array(z.number().int()).optional(),
  removed_ids: z.array(z.number().int()).optional(),
  /** personal_best rows deleted by a block add. */
  deleted_pb: z.number().int().optional(),
});
export type PbBlockMutation = z.infer<typeof PbBlockMutationSchema>;

/**
 * Superadmin site overview KPIs (dashboard landing). Flexible tiles: each stat
 * has a machine `key`, human `label`, numeric `value`, and optional `hint`.
 */
export const AdminOverviewStatSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** Counts are numbers; preformatted stats (e.g. MRR "$123.45") are strings. */
  value: z.union([z.number(), z.string()]),
  hint: z.string().optional(),
});
export type AdminOverviewStat = z.infer<typeof AdminOverviewStatSchema>;

export const AdminOverviewSchema = z.object({
  stats: z.array(AdminOverviewStatSchema),
  generated_at: z.number().int(),
});
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

/** Monetization dashboard payload (GET /admin/subscriptions/overview). */
export const AdminSubscriptionRowSchema = z.object({
  scope: z.enum(["group", "user"]),
  id: z.number().int(),
  group_id: z.number().int().nullable(),
  group_name: z.string().nullable(),
  user_id: z.number().int().nullable(),
  user_name: z.string().nullable(),
  tier_key: z.string().nullable(),
  amount_cents: z.number().int().nullable(),
  provider: z.string().nullable(),
  status: z.enum(SubscriptionStatus),
  /** Currently conferring benefits (status + period-end grace). */
  live: z.boolean(),
  current_period_end: z.number().int().nullable(),
  cancel_at_period_end: z.boolean(),
});
export type AdminSubscriptionRow = z.infer<typeof AdminSubscriptionRowSchema>;

export const AdminPaymentRowSchema = z.object({
  id: z.number().int(),
  scope: z.enum(["group", "user"]),
  group_id: z.number().int().nullable(),
  group_name: z.string().nullable(),
  user_id: z.number().int().nullable(),
  user_name: z.string().nullable(),
  tier_key: z.string().nullable(),
  provider: z.string(),
  amount_cents: z.number().int(),
  currency: z.string(),
  kind: z.enum(["payment", "refund", "reversal"]),
  paid_at: z.number().int().nullable(),
});
export type AdminPaymentRow = z.infer<typeof AdminPaymentRowSchema>;

export const AdminSubscriptionsOverviewSchema = z.object({
  kpis: z.object({
    mrr_cents: z.number().int(),
    group_mrr_cents: z.number().int(),
    user_mrr_cents: z.number().int(),
    paying_groups: z.number().int(),
    active_user_subscriptions: z.number().int(),
    past_due: z.number().int(),
    lifetime_cents: z.number().int(),
  }),
  tier_distribution: z.array(
    z.object({
      tier_key: z.string(),
      tier_name: z.string(),
      groups: z.number().int(),
    }),
  ),
  /** Last 12 months of ledger income (payments − refunds), oldest first. */
  income_by_month: z.array(z.object({ month: z.string(), amount_cents: z.number().int() })),
  subscriptions: z.array(AdminSubscriptionRowSchema),
  recent_payments: z.array(AdminPaymentRowSchema),
  generated_at: z.number().int(),
});
export type AdminSubscriptionsOverview = z.infer<typeof AdminSubscriptionsOverviewSchema>;

/** Comped (manual) subscription grant input (§12). */
export const AdminSubscriptionGrantInputSchema = z.object({
  tier_key: z.string().min(1),
  days: z.number().int().positive().max(3650),
});
export type AdminSubscriptionGrantInput = z.infer<typeof AdminSubscriptionGrantInputSchema>;

/**
 * Superadmin curated data viewer/editor (§12). Whitelisted entities only — there
 * is deliberately no arbitrary SQL executor.
 */
export const ADMIN_DATA_ENTITIES = [
  "players",
  "groups",
  "users",
  "group_configurations",
  "subscription_tiers",
  "group_subscriptions",
  "audit_log",
  "announcements",
  "notification_queue",
  "discord_outbox",
] as const;
export type AdminDataEntity = (typeof ADMIN_DATA_ENTITIES)[number];

/** A single row is an open record of column → JSON-safe scalar. */
export const AdminDataRowSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
export type AdminDataRow = z.infer<typeof AdminDataRowSchema>;

export const AdminDataListResponseSchema = z.object({
  entity: z.string(),
  columns: z.array(z.string()),
  rows: z.array(AdminDataRowSchema),
  editable: z.array(z.string()),
  meta: PageMetaSchema,
});
export type AdminDataListResponse = z.infer<typeof AdminDataListResponseSchema>;

export const AdminDataRecordResponseSchema = z.object({
  entity: z.string(),
  id: z.union([z.string(), z.number()]),
  record: AdminDataRowSchema,
  editable: z.array(z.string()),
});
export type AdminDataRecordResponse = z.infer<typeof AdminDataRecordResponseSchema>;

/** PATCH body: only allowlisted editable columns are accepted (422 otherwise). */
export const AdminDataPatchInputSchema = z.object({
  fields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
});
export type AdminDataPatchInput = z.infer<typeof AdminDataPatchInputSchema>;

/** Application log tail (§12) — from the `logs` analytics table. */
export const AdminLogEntrySchema = z.object({
  ts: z.number().int(),
  level: z.string(),
  source: z.string(),
  message: z.string(),
});
export type AdminLogEntry = z.infer<typeof AdminLogEntrySchema>;

export const AdminLogsResponseSchema = z.object({
  entries: z.array(AdminLogEntrySchema),
  sources: z.array(z.string()),
});
export type AdminLogsResponse = z.infer<typeof AdminLogsResponseSchema>;

/** Superadmin per-group staff overview (§12). */
export const AdminGroupOverviewSchema = z.object({
  group: z.object({
    id: z.number().int(),
    name: z.string(),
    member_count: z.number().int(),
    guild_id: z.string().nullable(),
    wom_id: z.number().int().nullable(),
  }),
  subscription: GroupSubscriptionSchema,
  config_summary: z.record(z.string(), z.string().nullable()),
  activity_7d: z.array(z.object({ date: z.string(), submissions: z.number().int() })),
  last_submission_ts: z.number().int().nullable(),
  warnings: z.array(z.string()).default([]),
});
export type AdminGroupOverview = z.infer<typeof AdminGroupOverviewSchema>;

/**
 * Native lootboard data (FRONTEND_PLAN.md §12) — live loot rendered in React
 * instead of a generated PNG. The image generator stays available as a
 * "share" affordance via `generated_image_url` / the generate endpoint.
 */
/** One player's share of a lootboard item stack (tooltip breakdown). */
export const LootItemContributorSchema = z.object({
  player_id: z.number().int(),
  player_name: z.string(),
  quantity: z.number().int(),
  /** Value contributed by this player (their qty × unit value). */
  value: MoneySchema,
  /** When this player last received the item ("YYYY-MM-DD HH:MM:SS"). */
  last_at: z.string().nullable().optional(),
});
export type LootItemContributor = z.infer<typeof LootItemContributorSchema>;

export const LootItemSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  quantity: z.number().int(),
  /** Total value for this row (unit value × quantity). */
  value: MoneySchema,
  icon_url: z.string().optional(),
  /** True for the coin pile (item 995) — value only, no quantity label. */
  is_coin: z.boolean().optional(),
  /** Top recipients by contributed value (tooltip per-player breakdown). */
  contributors: z.array(LootItemContributorSchema).optional(),
  /** Total distinct recipients (contributors is capped server-side). */
  contributor_count: z.number().int().optional(),
});
export type LootItem = z.infer<typeof LootItemSchema>;

/** A high-value recent drop shown in the board's bottom panel. */
export const LootboardRecentDropSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  icon_url: z.string().optional(),
  player_id: z.number().int(),
  player_name: z.string(),
  quantity: z.number().int(),
  value: MoneySchema,
  /** ISO-ish timestamp string ("YYYY-MM-DD HH:MM:SS"). */
  date_added: z.string().nullable().optional(),
});
export type LootboardRecentDrop = z.infer<typeof LootboardRecentDropSchema>;

/** A leaderboard row shown in the board's left panel. */
export const LootboardLeaderboardRowSchema = z.object({
  rank: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  total: MoneySchema,
});
export type LootboardLeaderboardRow = z.infer<typeof LootboardLeaderboardRowSchema>;

export const LootboardSchema = z.object({
  group_id: z.number().int(),
  period: z.string(),
  total: MoneySchema,
  items: z.array(LootItemSchema),
  /**
   * Native board fields (mirrors the PIL generator). Optional so older API
   * responses / mocks that only carry `items` still validate; when present the
   * front-end renders the 1:1 template board instead of the fallback grid.
   */
  background_url: z.string().optional(),
  canvas: z.object({ width: z.number(), height: z.number() }).optional(),
  header: z.string().optional(),
  use_gp_colors: z.boolean().optional(),
  use_dynamic_colors: z.boolean().optional(),
  recent_drops: z.array(LootboardRecentDropSchema).optional(),
  leaderboard: z.array(LootboardLeaderboardRowSchema).optional(),
});
export type Lootboard = z.infer<typeof LootboardSchema>;

/** Result of the legacy image generator (wraps the existing CLI). */
export const LootboardImageSchema = z.object({ url: z.string().nullable() });
export type LootboardImage = z.infer<typeof LootboardImageSchema>;

/**
 * Events system (FRONTEND_PLAN.md §14.1 `/Events/`, §6.1/§6.3) — events with
 * typed tasks, teams, and optional bingo boards. Entity-heavy; this is the
 * Phase 6 surface the front-end consumes.
 */
export const EVENT_TASK_TYPES = [
  "item_collection",
  "kc_target",
  "xp_target",
  "ehp_target",
  "ehb_target",
  "pb_target",
  "skill_target",
  "loot_value",
  /** Pet acquisition: a specific pet, a pet category (boss/skilling/raids/…),
   * or "any pet". Credited from pet submissions. */
  "pet_collection",
  /** Combat achievements. `target` names one task, or `config.task_names` is
   * an explicit allow-list the server resolved from the achievement
   * registry's monster/tier fields — the CA envelope carries no NPC, so
   * scoping one to a boss is only possible by resolving names up front. */
  "ca_target",
  /** Slayer task completions. `target_value` = how many tasks. `config`
   * carries either `masters` (an allow-list of slayer master ids) or
   * `exclude_masters` (a deny-list — the server defaults it to the
   * streak-reset masters Turael/Aya and Spria so "Turael skipping" can't
   * farm a task count; `[]` = every master), plus optional `tasks`
   * (assignment names) and `boss_only`. Ids and names come from
   * GET /events/meta/slayer-masters; credited from the plugin's slayer
   * task completions. */
  "slayer_target",
  /** Loot Sweep (loot_sweep kind): one task per boss "set". Each config item
   * awards points that decay per successive team receipt (capped per item);
   * collecting a full set awards a bonus (capped). Scored continuously off the
   * ledger — never "completes". See the backend docs/LOOT_SWEEP.md. */
  "loot_sweep",
  /** SOTW/BOTW (sotw/botw kinds): the single hidden "race" task carrying the
   * competition config. Managed by the event — never created/edited through
   * the task routes (they 422 on it); task UIs render it read-only/hidden
   * via the detail payload's `managed` flag. */
  "competition",
  /** Manual-confirmation-only tasks (no automated evaluation). */
  "custom",
] as const;

/** How a task's reusable library copy is shared: public rows appear in every
 * group's picker, private rows only in the owning group's. */
export const EVENT_TASK_VISIBILITIES = ["public", "private"] as const;

/** Who may see a player's EHE (web74a). "public" = the team/player surfaces
 * show it; "admins" = only the event managers' effort report does. Effort is
 * recorded either way — this gates display, not collection. */
export const EVENT_EFFORT_VISIBILITIES = ["public", "admins"] as const;
export type EventEffortVisibility = (typeof EVENT_EFFORT_VISIBILITIES)[number];

/** Board/task visibility (web112a): "public" shows the task list, bingo
 * cells, board-game tiles and board images to everyone who can see the
 * event; "admins" keeps them to event admins and event managers — for an
 * event played blind, or a board held back until the organisers reveal it.
 * Scoring, standings and completion notifications carry on either way. */
export const EVENT_TASKS_VISIBILITIES = ["public", "admins"] as const;
export type EventTasksVisibility = (typeof EVENT_TASKS_VISIBILITIES)[number];
/** web169a: how live standings show projected partial points. */
export const EVENT_PARTIAL_DISPLAYS = ["folded", "separate"] as const;
export type EventPartialDisplay = (typeof EVENT_PARTIAL_DISPLAYS)[number];

/** How players get onto teams (events-prd.md D4). All but `admin_assign` let
 * players self-sign-up from the event page / a Discord button. `signup_pool`
 * collects opt-ins with no team; admins sort/randomize them later. `solo` is a
 * free-for-all: every entrant becomes a team of their own (named after their
 * RSN), so standings, placement points and payouts rank players. */
export const EVENT_FORMATION_MODES = [
  "self_join",
  "auto_assign",
  "signup_pool",
  "admin_assign",
  "solo",
] as const;

/** Formation modes that let a player sign themselves up. */
export const EVENT_SELF_SIGNUP_MODES = [
  "self_join",
  "auto_assign",
  "signup_pool",
  "solo",
] as const;

/** Event kinds that can't run free-for-all (mirrors the backend's
 * EVENT_SOLO_BLOCKED_KINDS); clan-vs-clan events can't either. */
export const EVENT_SOLO_BLOCKED_KINDS = ["conquest", "sotw", "botw"] as const;

/** Event ownership shape: one group (or global), or host-vs-invited-clans. */
export const EVENT_MODES = ["standard", "clan_vs_clan"] as const;

/** Task/tile difficulty tiers (legacy elements; air easiest → fire hardest).
 * Board-game tiles roll their tasks from per-tier pools (web44a). */
export const EVENT_TASK_DIFFICULTIES = ["air", "water", "earth", "fire"] as const;
export type EventTaskDifficulty = (typeof EVENT_TASK_DIFFICULTIES)[number];

/** Event game format (web43a) — orthogonal to `mode` (ownership). Which
 * kinds a non-superadmin may CREATE is governed site-wide by the
 * web_event_types registry (enabled/admin_only + test-group allowlist);
 * existing events of a disabled kind keep running. */
export * from "./loot-rush";

export const EVENT_KINDS = [
  "standard",
  "bingo",
  "board_game",
  "loot_sweep",
  /** Skill of the Week — individuals race XP gained in one skill (web105a). */
  "sotw",
  /** Boss of the Week — individuals race KC gained at one boss, with optional
   * bonus points (pets, sub-threshold kill times). */
  "botw",
  /** Conquest (web120a) — a Risk-style territory map: playing a tile's tasks
   * earns troops that claim, fortify or attack it (automatic dice battles),
   * and teams score for the tiles and whole regions they hold. */
  "conquest",
  /** Loot Rush (web176a) — players or teams race for GP looted (total, or
   * their single biggest drop), across every source or chosen bosses. */
  "loot_rush",
  "luck_ladder",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Keep only registry rows whose `key` this build knows. A backend that
 * already registers a newer kind (a format still being built) must not fail
 * the whole list: the strict `key` enum below would reject every row, and the
 * create form would fall back to its hard-coded three kinds. */
export function onlyKnownEventKinds(rows: unknown): unknown {
  if (!Array.isArray(rows)) return rows;
  const known = new Set<string>(EVENT_KINDS);
  return rows.filter(
    (row) =>
      typeof row === "object" &&
      row !== null &&
      known.has(String((row as { key?: unknown }).key)),
  );
}

/** The kinds implemented by the competition engine (one hidden race task,
 * individual standings, optional WOM linkage). */
export const COMPETITION_EVENT_KINDS = ["sotw", "botw"] as const;
export type CompetitionEventKind = (typeof COMPETITION_EVENT_KINDS)[number];

/** One row of GET /events/meta/types — the create form's kind picker.
 * Every registry row is returned; `creatable` is resolved for the current
 * viewer + group. */
export const EventKindMetaSchema = z.object({
  key: z.enum(EVENT_KINDS),
  label: z.string(),
  description: z.string().nullable().optional(),
  enabled: z.boolean(),
  admin_only: z.boolean(),
  creatable: z.boolean(),
});
export type EventKindMeta = z.infer<typeof EventKindMetaSchema>;

/** Admin registry row (GET/PATCH /admin/event-types) with the per-kind
 * test-group allowlist. */
export const AdminEventTypeSchema = z.object({
  key: z.enum(EVENT_KINDS),
  label: z.string(),
  description: z.string().nullable().optional(),
  enabled: z.boolean(),
  admin_only: z.boolean(),
  sort: z.number().int().default(0),
  test_groups: z
    .array(z.object({ group_id: z.number().int(), group_name: z.string() }))
    .default([]),
});
export type AdminEventType = z.infer<typeof AdminEventTypeSchema>;

/* ── SOTW/BOTW competitions (web105a) ─────────────────────────────────────── */

/** Where a competition event's gained numbers come from: pure DropTracker,
 * mirroring an existing WOM competition, or a WOM competition DropTracker
 * created (and holds the edit credential for). */
export const COMPETITION_SOURCE_MODES = ["hosted", "linked", "created"] as const;
export type CompetitionSourceMode = (typeof COMPETITION_SOURCE_MODES)[number];

/** Per-event ranking: raw gained (WOM parity; bonus points ride as a
 * secondary column) or combined points (gained converts at a configurable
 * rate + bonuses stack). */
export const COMPETITION_RANKING_MODES = ["gained", "points"] as const;
export type CompetitionRankingMode = (typeof COMPETITION_RANKING_MODES)[number];

/** Who competes on an INDIVIDUAL race: every clan member automatically, or
 * opt-in sign-ups. (A team race forms its teams with the event's ordinary
 * `formation_mode` instead.) */
export const COMPETITION_PARTICIPATION_MODES = ["whole_clan", "signup"] as const;
export type CompetitionParticipationMode =
  (typeof COMPETITION_PARTICIPATION_MODES)[number];

/** Individual race (one roster, ranked per player) or a race between the
 * event's teams (the per-player leaderboard stays alongside). */
export const COMPETITION_FORMATS = ["individual", "teams"] as const;
export type CompetitionFormat = (typeof COMPETITION_FORMATS)[number];

/** How a team race ranks its teams: the members' summed scores, or that sum
 * per team member (fairer when team sizes differ). */
export const COMPETITION_TEAM_SCORING_MODES = ["total", "average"] as const;
export type CompetitionTeamScoring = (typeof COMPETITION_TEAM_SCORING_MODES)[number];

/** `pet` — a new pet. `time_under` — a kill at or under a threshold.
 * `task` — any criteria the event task builder can express, embedded and
 * scoped to the raced boss(es). `milestone` — every N units of gained metric.
 * `party` — per clanmate in a kill. `learner` — a kill with someone under N KC
 * at the boss in it (both boss races only, paid on plugin kills). */
export const COMPETITION_BONUS_RULE_TYPES = [
  "pet",
  "time_under",
  "task",
  "milestone",
  "party",
  "learner",
] as const;
export type CompetitionBonusRuleType = (typeof COMPETITION_BONUS_RULE_TYPES)[number];

/** How a `party` / `learner` rule pays: flat points per unit (per clanmate,
 * or per learner kill), or a percentage of the kill's own points per unit. */
export const COMPETITION_KILL_RULE_SCALINGS = ["add", "multiply"] as const;
export type CompetitionKillRuleScaling = (typeof COMPETITION_KILL_RULE_SCALINGS)[number];

/** Group content on a boss race. `off`: no gate (only says who counts for
 * clanmate bonuses). `any`: a kill needs at least `min_mates` mates in it.
 * `all`: every other player in it must be one (raids only). */
export const COMPETITION_PARTY_REQUIRE_MODES = ["off", "any", "all"] as const;
export type CompetitionPartyRequire = (typeof COMPETITION_PARTY_REQUIRE_MODES)[number];

/** Who counts as a mate: anyone in the clan's WiseOldMan or DropTracker
 * group, or (team races) the player's own team. */
export const COMPETITION_PARTY_MATE_SCOPES = ["clan", "team"] as const;
export type CompetitionPartyMates = (typeof COMPETITION_PARTY_MATE_SCOPES)[number];

export const CompetitionPartySchema = z.object({
  require: z.enum(COMPETITION_PARTY_REQUIRE_MODES).catch("any"),
  mates: z.enum(COMPETITION_PARTY_MATE_SCOPES).catch("clan"),
  min_mates: z.number().int().default(1),
});
export type CompetitionParty = z.infer<typeof CompetitionPartySchema>;

/** How a `task` rule's progress folds — derived server-side from the embedded
 * config and mirrored from the backend's utils/task_progress.PROGRESS_KINDS. */
export const COMPETITION_PROGRESS_KINDS = [
  "count",
  "distinct",
  "groups",
  "any_path",
  "points",
] as const;
export type CompetitionProgressKind = (typeof COMPETITION_PROGRESS_KINDS)[number];

/** One bonus rule as the backend serializes it (ids are server-assigned and
 * stable once the config locks at activation).
 *
 * `type` is a bare string, NOT the enum: a backend that ships a new rule type
 * ahead of this package must degrade to "an unrecognised bonus" on the card,
 * not 500 `GET /events/{id}` for every viewer of the page. Renderers switch on
 * the known values and fall through. */
export const CompetitionBonusRuleSchema = z.object({
  id: z.number().int(),
  type: z.string(),
  points: z.number().int(),
  /** Per-player award cap. Pinned to 1 for progress kinds that saturate. */
  max_awards: z.number().int().default(1),
  /** No per-player cap: the rule pays every time it is earned. `max_awards`
   * still carries the admin's number, restored if this is turned off. */
  unlimited: z.boolean().optional(),
  /** The sentence to SHOW — the admin's own wording when they named the rule,
   * a derived one otherwise. Never send this back: see `custom_label`. */
  label: z.string(),
  /** The admin's raw label, present only when they actually set one. This is
   * the half that round-trips; echoing `label` would freeze a derived
   * sentence into the config and leave it stale after the next edit. */
  custom_label: z.string().nullable().optional(),
  /** Where the rule counts ("at Zulrah" / "counts anywhere"); absent when the
   * rule is inherently scoped by its own wording. */
  scope_line: z.string().nullable().optional(),
  /** pet rules (and `task` rules embedding a pet goal): the pet names. */
  pets: z.array(z.string()).optional(),
  /** pet rules: a duplicate of a pet the player already owns pays too.
   * `false` means only a new pet pays. */
  duplicate_pets: z.boolean().optional(),
  /** time_under rules: the raced boss + tick-precision threshold. */
  npc: z.string().nullable().optional(),
  threshold_ms: z.number().int().optional(),
  /** milestone rules: gained units per payout. */
  step: z.number().int().optional(),
  /** party / learner rules: flat `points` per unit, or `bonus_pct` percent of
   * the kill's points per unit (`multiply`). */
  scaling: z.enum(COMPETITION_KILL_RULE_SCALINGS).catch("add").optional(),
  bonus_pct: z.number().int().optional(),
  /** learner rules: "fewer than N kills at the boss". */
  max_kc: z.number().int().optional(),
  /** task rules — a DISPLAY PROJECTION of the embedded criteria, never the
   * config itself (it can be a 40-item list, and this payload is public). */
  task_kind: z.enum(EVENT_TASK_TYPES).optional(),
  progress_kind: z.enum(COMPETITION_PROGRESS_KINDS).optional(),
  /** Progress units one award costs. */
  need: z.number().int().optional(),
  npcs: z.array(z.string()).optional(),
  items_preview: z.array(z.string()).optional(),
  /** Total items (or achievements) behind `items_preview`. */
  item_count: z.number().int().optional(),
  tiers: z.array(z.string()).optional(),
  /** task rules that price each item on its own. `every`: every drop pays its
   * item's points. `distinct`: each item pays once per player, with an optional
   * `set_bonus` for having them all. `max_awards` then counts drops and
   * `points` is unused. */
  drops: z
    .object({ mode: z.string(), set_bonus: z.number().int().optional() })
    .nullable()
    .optional(),
  /** Lowest and highest item points behind `drops`. */
  points_range: z.array(z.number().int()).optional(),
  /** The first few items with their points (`item_count` has the total). */
  item_points: z.array(z.object({ name: z.string(), points: z.number().int() })).optional(),
  /** task rules: the criteria in the shape the wizard PATCHes back. The
   * projection fields above are for DISPLAY and can't be sent back, so
   * without this a manager round-trip (load block → edit → save) would erase
   * every task rule. `config` is a JSON string, like EventTaskInput's. */
  task: z
    .object({
      type: z.enum(EVENT_TASK_TYPES),
      target: z.string().nullable().optional(),
      target_value: z.number().int().nullable().optional(),
      config: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});
export type CompetitionBonusRule = z.infer<typeof CompetitionBonusRuleSchema>;

export const CompetitionMetricSchema = z.object({
  kind: z.enum(["skill", "boss"]).nullable(),
  /** sotw: the skill key ("mining"). */
  skill: z.string().nullable().optional(),
  /** botw: canonical NPC names (multi-NPC races share one counter). */
  npcs: z.array(z.string()).optional(),
  /** botw: name → npc_id for /img/npcdb/{id}.png icons. */
  npc_ids: z.record(z.string(), z.number().int()).optional(),
  display: z.string().nullable().optional(),
});
export type CompetitionMetric = z.infer<typeof CompetitionMetricSchema>;

/** The WOM linkage state (never includes the competition verification code —
 * that credential never leaves the server). */
export const CompetitionWomStateSchema = z.object({
  competition_id: z.number().int(),
  url: z.string(),
  title: z.string().nullable().optional(),
  starts_at: z.number().int().nullable().optional(),
  ends_at: z.number().int().nullable().optional(),
  synced_at: z.number().int().nullable().optional(),
  sync_error: z.string().nullable().optional(),
});
export type CompetitionWomState = z.infer<typeof CompetitionWomStateSchema>;

/** The competition block on EventDetail (and, minus participation/configured,
 * on the standings read model). */
export const EventCompetitionSchema = z.object({
  metric: CompetitionMetricSchema,
  ranking: z.object({
    mode: z.enum(COMPETITION_RANKING_MODES),
    gained_per_point: z.number().int().optional(),
  }),
  bonus_rules: z.array(CompetitionBonusRuleSchema).default([]),
  source_mode: z.enum(COMPETITION_SOURCE_MODES).default("hosted"),
  wom: CompetitionWomStateSchema.nullable().optional(),
  /** Individual races only — a team race forms teams via `formation_mode`. */
  participation: z.enum(COMPETITION_PARTICIPATION_MODES).optional(),
  /** Absent on payloads from before team races (= individual). `.catch`, not
   * a bare enum: a value a newer backend invents must degrade to the default,
   * not fail every viewer's event page. */
  format: z.enum(COMPETITION_FORMATS).catch("individual"),
  team_scoring: z.enum(COMPETITION_TEAM_SCORING_MODES).catch("total"),
  /** Group content (boss races): whether a kill needs clanmates in it, and
   * who counts. Absent/null = no such setting. */
  party: CompetitionPartySchema.nullable().optional(),
  /** False while the wizard hasn't picked a metric yet (activation blocks). */
  configured: z.boolean().optional(),
});
export type EventCompetition = z.infer<typeof EventCompetitionSchema>;

/** One standings row — DT-registered players carry ledger-derived numbers
 * (and bonus detail); `registered: false` rows come from the linked WOM
 * competition and are display-only. */
export const CompetitionStandingRowSchema = z.object({
  rank: z.number().int(),
  player_id: z.number().int().nullable(),
  wom_player_id: z.number().int().nullable().optional(),
  player_name: z.string(),
  registered: z.boolean(),
  gained: z.number().int(),
  bonus_points: z.number().int(),
  /** Combined points (gained conversion + bonuses) — the ranked number in
   * points mode. */
  points: z.number().int(),
  bonus: z
    .record(
      z.string(),
      z.object({
        type: z.string(),
        count: z.number().int(),
        awarded: z.number().int(),
        points: z.number().int(),
        /** task/milestone rules: units banked toward the next award, and how
         * many that award costs. Present even at zero points, so a player
         * halfway to a set bonus can still be shown a meter. */
        progress: z.number().int().optional(),
        need: z.number().int().optional(),
      }),
    )
    .optional(),
  /** Boss races: kills gained per boss, keyed by the normalized name in
   * `competition.metric.npcs`. `""` holds kills with no boss on record
   * (older rows), so the parts sum to `gained`. Empty for WOM-only rows. */
  by_npc: z.record(z.string(), z.number().int()).optional(),
  /** Team race: the player's team (current roster, else the team they last
   * scored for; a WOM-only row may carry only WOM's team name). */
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
});
export type CompetitionStandingRow = z.infer<typeof CompetitionStandingRowSchema>;

/** One team's row on a team race's standings. `score` is the ranked number
 * (the summed `total`, or the per-member `average`), worded in `score_text`. */
export const CompetitionTeamStandingSchema = z.object({
  team_id: z.number().int(),
  name: z.string(),
  color: z.string().nullable().optional(),
  rank: z.number().int(),
  /** Everyone on the roster, plus anyone who left with rows on the team. */
  members: z.number().int(),
  /** Members who gained or scored anything. */
  active: z.number().int().default(0),
  gained: z.number().int(),
  bonus_points: z.number().int(),
  points: z.number().int(),
  total: z.number(),
  average: z.number(),
  score: z.number(),
  score_text: z.string().optional(),
  /** Kills per boss across the team (same keys as a row's `by_npc`). */
  by_npc: z.record(z.string(), z.number().int()).optional(),
  /** Bonus points per rule id across the team. */
  bonus_by_rule: z.record(z.string(), z.number().int()).optional(),
  top_player: z
    .object({
      player_id: z.number().int(),
      player_name: z.string(),
      value: z.number(),
    })
    .nullable()
    .optional(),
});
export type CompetitionTeamStanding = z.infer<typeof CompetitionTeamStandingSchema>;

/** GET /events/{id}/competition — config + merged, ranked standings (frozen
 * final standings once the event ends). */
export const EventCompetitionBoardSchema = z.object({
  event_id: z.number().int(),
  kind: z.enum(EVENT_KINDS),
  status: z.string(),
  competition: EventCompetitionSchema,
  totals: z.object({
    participants: z.number().int(),
    gained: z.number().int(),
    bonus_points: z.number().int(),
  }),
  standings: z.array(CompetitionStandingRowSchema).default([]),
  /** Team races only: the ranked teams. */
  teams: z.array(CompetitionTeamStandingSchema).optional(),
  finalized: z.boolean().default(false),
  updated_at: z.number().int(),
});
export type EventCompetitionBoard = z.infer<typeof EventCompetitionBoardSchema>;

/** GET /events/{id}/competition/players/{playerId} — one participant's bonus
 * awards (the auditable ledger rows behind their bonus column). */
export const CompetitionPlayerAwardSchema = z.object({
  rule_id: z.number().int(),
  type: z.string().nullable(),
  points: z.number().int(),
  label: z.string().nullable(),
  matched_target: z.string().nullable().optional(),
  proof_url: z.string().nullable().optional(),
  awarded_at: z.number().int().nullable(),
  /** False when the row sits past the rule's per-player cap (pays nothing). */
  counted: z.boolean(),
  /** task rules: this row's contribution in PROGRESS units (items, GP, kills).
   * Its `points` is 0 — a task rule pays at the rule level, once its need is
   * met, so reporting the row's quantity as points would invent a score. */
  contribution: z.number().int().optional(),
});
export type CompetitionPlayerAward = z.infer<typeof CompetitionPlayerAwardSchema>;

export const CompetitionPlayerDetailSchema = z.object({
  event_id: z.number().int(),
  player_id: z.number().int(),
  row: CompetitionStandingRowSchema.nullable(),
  awards: z.array(CompetitionPlayerAwardSchema).default([]),
});
export type CompetitionPlayerDetail = z.infer<typeof CompetitionPlayerDetailSchema>;

/** GET /events/meta/wom-competition — the wizard's link validator. */
export const WomCompetitionPreviewSchema = z.object({
  id: z.number().int(),
  title: z.string().nullable(),
  url: z.string(),
  metric: z.string().nullable(),
  /** Every WOM metric the competition measures (several on a multi-boss comp). */
  metrics: z.array(z.string()).default([]),
  metric_kind: z.enum(["skill", "boss"]).nullable(),
  multi_metric: z.boolean(),
  type: z.string().nullable(),
  starts_at: z.number().int().nullable(),
  ends_at: z.number().int().nullable(),
  wom_group_id: z.number().int().nullable(),
  /** Whether the comp's WOM group matches this DT group's (soft warning). */
  group_matches: z.boolean().nullable(),
  participant_count: z.number().int().nullable(),
  /** Team competitions: each WOM team and how many players it lists. */
  teams: z
    .array(z.object({ name: z.string(), participants: z.number().int() }))
    .default([]),
  linkable: z.boolean(),
  /** Machine reasons it can't back the event (team_competition,
   * classic_competition, multi_metric, weighted_metrics, unsupported_metric,
   * metric_kind_mismatch, finished, already_linked). */
  problems: z.array(z.string()).default([]),
  linked_event_id: z.number().int().nullable(),
  /** Pre-fill hint for the wizard's metric picker. */
  mappable: z
    .object({
      event_kind: z.enum(COMPETITION_EVENT_KINDS),
      skill: z.string().nullable().optional(),
      npc: z.string().nullable().optional(),
      npc_id: z.number().int().nullable().optional(),
      /** Every boss of the competition (first one = `npc`). `name` is null
       * when no DropTracker NPC matched the WOM metric. */
      npcs: z
        .array(
          z.object({
            slug: z.string(),
            name: z.string().nullable(),
            npc_id: z.number().int().nullable(),
          }),
        )
        .optional(),
      display: z.string().nullable().optional(),
    })
    .nullable(),
});
export type WomCompetitionPreview = z.infer<typeof WomCompetitionPreviewSchema>;

/** GET /events/meta/wom-readiness — create-on-WOM gating (boolean-only; the
 * verification code itself never leaves the server). */
export const WomReadinessSchema = z.object({
  wom_group_id: z.number().int().nullable(),
  has_verification_code: z.boolean(),
  can_create: z.boolean(),
  reason: z.enum(["no_wom_id", "no_code"]).nullable(),
});
export type WomReadiness = z.infer<typeof WomReadinessSchema>;

/** The `competition` block on POST/PATCH /events (draft-only after creation).
 * Bonus rules are sent without ids (the server assigns them). */
export const EventCompetitionInputSchema = z.object({
  metric: z
    .object({
      key: z.string().optional(),
      display: z.string().optional(),
    })
    .optional(),
  skill: z.string().optional(),
  npcs: z.array(z.string()).max(10).optional(),
  ranking: z
    .object({
      mode: z.enum(COMPETITION_RANKING_MODES),
      gained_per_point: z.number().int().positive().optional(),
    })
    .optional(),
  bonus_rules: z
    .array(
      z.object({
        type: z.enum(COMPETITION_BONUS_RULE_TYPES),
        points: z.number().int().positive(),
        max_awards: z.number().int().positive().optional(),
        /** No per-player cap. The server ignores it on a rule that can only
         * pay once. */
        unlimited: z.boolean().optional(),
        label: z.string().max(120).optional(),
        pets: z.array(z.string()).optional(),
        /** pet rules: duplicates of an owned pet pay too. Stored only when false. */
        duplicate_pets: z.boolean().optional(),
        npc: z.string().optional(),
        threshold_ms: z.number().int().positive().optional(),
        /** milestone rules: gained units per payout. */
        step: z.number().int().positive().optional(),
        /** party / learner rules (boss races). */
        scaling: z.enum(COMPETITION_KILL_RULE_SCALINGS).optional(),
        bonus_pct: z.number().int().positive().optional(),
        max_kc: z.number().int().positive().optional(),
        /** task rules: price each listed item on its own (see the read schema). */
        drops: z
          .object({
            mode: z.string(),
            set_bonus: z.number().int().positive().optional(),
          })
          .nullable()
          .optional(),
        /** task rules: the criteria, in the shape the task builder emits.
         * The server re-validates it through the very same validator a real
         * task goes through, then INJECTS the raced boss(es) into its source
         * restriction — so anything sent here about scoping is overwritten,
         * deliberately. `config` is a JSON string, like EventTaskInput's. */
        task: z
          .object({
            type: z.enum(EVENT_TASK_TYPES),
            // Nullable, not just optional: the backend serializes a blanked
            // target as JSON null (every embedded type but pb_target,
            // skill_target and a single-item collection blanks it), and the
            // wizard round-trips that value straight back — a bare
            // `.optional()` rejected the manager's own payload.
            target: z.string().nullable().optional(),
            target_value: z.number().int().nonnegative().nullable().optional(),
            config: z.string().nullable().optional(),
          })
          .optional(),
      }),
    )
    .max(12)
    .optional(),
  participation: z.enum(COMPETITION_PARTICIPATION_MODES).optional(),
  format: z.enum(COMPETITION_FORMATS).optional(),
  team_scoring: z.enum(COMPETITION_TEAM_SCORING_MODES).optional(),
  /** Group content. Omitted or null = none. */
  party: z
    .object({
      require: z.enum(COMPETITION_PARTY_REQUIRE_MODES),
      mates: z.enum(COMPETITION_PARTY_MATE_SCOPES),
      min_mates: z.number().int().positive(),
    })
    .nullable()
    .optional(),
});
export type EventCompetitionInput = z.infer<typeof EventCompetitionInputSchema>;

/** Sentinel `type_key` on an event rate limit: the rule caps the tier's TOTAL
 * events across every kind, not one kind. */
export const EVENT_RATE_LIMIT_ALL_TYPES = "*" as const;

/** One per-tier event frequency cap (GET/PUT /admin/event-rate-limits,
 * web65a): groups on `tier_key` may activate at most `max_events` events of
 * `type_key` ("*" = all kinds combined) per rolling `window_days` days. No
 * rule = unlimited; an enabled rule > 0 also grants rate-limited event access
 * to tiers without the events entitlement. */
export const AdminEventRateLimitSchema = z.object({
  id: z.number().int(),
  tier_key: z.string(),
  type_key: z.string(),
  max_events: z.number().int().nonnegative(),
  window_days: z.number().int().positive(),
  enabled: z.boolean(),
});
export type AdminEventRateLimit = z.infer<typeof AdminEventRateLimitSchema>;

/* ── Data API (v2) keys ─────────────────────────────────────────────────────
 * Keys for the external /v2 data API. A key belongs to a user OR a group and
 * sits in a tier; the tier supplies its limits and per-key overrides beat
 * them field by field. Tiers are a property of the KEY, not of any
 * subscription — every key starts on the entry tier and staff promote it once
 * its usage proves itself.
 */
export const ApiKeyStates = ["active", "revoked", "expired"] as const;
/** What a key may read. `global` is every group and player — staff-issued to
 *  third-party integrations, and never a visibility override: hidden players
 *  stay hidden to every scope. */
export const ApiKeyScopes = ["user", "group", "global"] as const;

export const ApiKeyOverridesSchema = z.object({
  requests_per_min: z.number().int().positive().optional(),
  cost_units_per_min: z.number().int().positive().optional(),
  requests_per_day: z.number().int().positive().optional(),
  max_concurrency: z.number().int().positive().optional(),
});
export type ApiKeyOverrides = z.infer<typeof ApiKeyOverridesSchema>;

export const ApiKeySchema = z.object({
  id: z.number().int(),
  label: z.string(),
  state: z.enum(ApiKeyStates),
  tier: z.string(),
  scope: z.enum(ApiKeyScopes).default("group"),
  owner_type: z.enum(ApiKeyScopes),
  owner_user_id: z.number().int().nullable(),
  group_id: z.number().int().nullable(),
  /** "dtk_12_ab34cd..." — enough to recognise, useless to authenticate with. */
  display: z.string(),
  created_at: z.string().nullable(),
  last_used_at: z.string().nullable(),
  expires_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  overrides: ApiKeyOverridesSchema,
  /** May POST /v2/submissions (group keys only, granted at mint). Defaulted
   *  so a backend that predates the submission API still parses. */
  can_submit: z.boolean().default(false),
  /** The group already reviews what this key sends: no manual-submission
   *  review for that group, plugin-level trust on its events. */
  submit_preapproved: z.boolean().default(false),
  /** May add/remove the group's clan points via
   *  POST /v2/groups/{id}/points/adjustments (ticket #591). Group keys only,
   *  granted at mint; defaulted for older backends. */
  can_adjust_points: z.boolean().default(false),
  /** Present on the mint response ONLY, and never again. */
  token: z.string().optional(),
  warning: z.string().optional(),
  /** Present when the key was minted for one-time link delivery. */
  reveal_url: z.string().optional(),
  reveal_dm_sent: z.boolean().optional(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

export const ApiKeyTierSchema = z.object({
  tier_key: z.string(),
  display_name: z.string(),
  requests_per_min: z.number().int(),
  cost_units_per_min: z.number().int(),
  requests_per_day: z.number().int(),
  max_concurrency: z.number().int(),
  enabled: z.boolean(),
  sort_order: z.number().int(),
  /** Live keys on this tier — how consequential editing it is. */
  active_keys: z.number().int().optional(),
});
export type ApiKeyTier = z.infer<typeof ApiKeyTierSchema>;

export const AdminApiKeyListSchema = z.object({
  keys: ApiKeySchema.array(),
  tiers: ApiKeyTierSchema.array(),
});
export type AdminApiKeyList = z.infer<typeof AdminApiKeyListSchema>;

// ── Asking for a Data API key (web163a) ────────────────────────────────────
// A group admin or a signed-in user asks; staff approve or deny in the support
// ticket the request opens. See disc db/api_key_requests.py.

export const ApiKeyRequestStatuses = ["pending", "approved", "denied", "cancelled"] as const;
export type ApiKeyRequestStatus = (typeof ApiKeyRequestStatuses)[number];

export const ApiKeyRequestSchema = z.object({
  id: z.number().int(),
  scope: z.enum(["user", "group"]),
  group_id: z.number().int().nullable(),
  requested_by_user_id: z.number().int().nullable(),
  label: z.string(),
  purpose: z.string(),
  status: z.enum(ApiKeyRequestStatuses),
  ticket_id: z.number().int().nullable(),
  api_key_id: z.number().int().nullable(),
  /** Unix seconds. */
  created_at: z.number().int().nullable(),
  decided_at: z.number().int().nullable(),
  /** The one-time link to the key. Only ever sent to the person who asked,
   *  and only until it is opened or expires. */
  claim_url: z.string().nullable().default(null),
  /** Staff listing only. */
  requested_by_name: z.string().nullable().optional(),
  group_name: z.string().nullable().optional(),
  decided_by_user_id: z.number().int().nullable().optional(),
});
export type ApiKeyRequest = z.infer<typeof ApiKeyRequestSchema>;

export const ApiKeyRequestListSchema = z.object({
  requests: ApiKeyRequestSchema.array(),
  /** Is the viewer in the DropTracker Discord? null = unknown. */
  discord_member: z.boolean().nullable().default(null),
});
export type ApiKeyRequestList = z.infer<typeof ApiKeyRequestListSchema>;

export const AdminApiKeyRequestListSchema = z.object({
  requests: ApiKeyRequestSchema.array(),
  pending: z.number().int().default(0),
});
export type AdminApiKeyRequestList = z.infer<typeof AdminApiKeyRequestListSchema>;

/** The keys one user or one group holds (never carries a token). */
export const OwnedApiKeyListSchema = z.object({ keys: ApiKeySchema.array() });
export type OwnedApiKeyList = z.infer<typeof OwnedApiKeyListSchema>;

// ── Discord delivery relay (web153a) ───────────────────────────────────────
// A group's own Discord bot posts DropTracker's messages in its server. Staff
// only for now; see disc services/discord_relay_core.py.

export const DiscordRelayFeatures = ["events", "notifications"] as const;
export type DiscordRelayFeature = (typeof DiscordRelayFeatures)[number];
export const DiscordRelayStatuses = ["active", "paused"] as const;
export type DiscordRelayStatus = (typeof DiscordRelayStatuses)[number];

/** Live counters from Redis. Counters are strings there; absent until used. */
export const DiscordRelayStatsSchema = z
  .object({
    pending: z.number().int().default(0),
    leased: z.number().int().default(0),
    sent: z.coerce.number().int().optional(),
    failed: z.coerce.number().int().optional(),
    expired: z.coerce.number().int().optional(),
    retried: z.coerce.number().int().optional(),
    /** Unix seconds. */
    last_poll: z.coerce.number().int().optional(),
    last_ack: z.coerce.number().int().optional(),
  })
  .passthrough();
export type DiscordRelayStats = z.infer<typeof DiscordRelayStatsSchema>;

export const DiscordRelayIntegrationSchema = z.object({
  id: z.number().int(),
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  label: z.string(),
  application_id: z.string().nullable(),
  guild_ids: z.string().array(),
  features: z.enum(DiscordRelayFeatures).array(),
  status: z.enum(DiscordRelayStatuses),
  hold_minutes: z.number().int(),
  notes: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  api_key: z
    .object({
      id: z.number().int(),
      display: z.string(),
      revoked: z.boolean(),
      last_used_at: z.string().nullable(),
    })
    .nullable(),
  stats: DiscordRelayStatsSchema.optional(),
  /** Present on create / rotate-key ONLY, and never again. */
  token: z.string().optional(),
  warning: z.string().optional(),
});
export type DiscordRelayIntegration = z.infer<typeof DiscordRelayIntegrationSchema>;

export const DiscordRelayListSchema = z.object({
  integrations: DiscordRelayIntegrationSchema.array(),
  features: z.string().array(),
});
export type DiscordRelayList = z.infer<typeof DiscordRelayListSchema>;

export const DiscordRelayLogEntrySchema = z
  .object({
    id: z.number().int(),
    op: z.string(),
    status: z.string(),
    channel_id: z.string(),
    ref: z.string().nullable().optional(),
    error: z.string().nullable().optional(),
    at: z.number().int(),
  })
  .passthrough();
export type DiscordRelayLogEntry = z.infer<typeof DiscordRelayLogEntrySchema>;

export const DiscordRelayLogSchema = z.object({
  entries: DiscordRelayLogEntrySchema.array(),
  stats: DiscordRelayStatsSchema,
});
export type DiscordRelayLog = z.infer<typeof DiscordRelayLogSchema>;

/** One endpoint's share of a usage window: how often, what it cost, how slow.
 *  `duration_ms` excludes long-polls (relay_messages), whose wait is `held_ms`. */
export const ApiEndpointStatSchema = z.object({
  requests: z.number().int().default(0),
  cost: z.number().int().default(0),
  duration_ms: z.number().int().default(0),
  avg_ms: z.number().optional(),
});
export type ApiEndpointStat = z.infer<typeof ApiEndpointStatSchema>;

/** One hour (or minute) of platform or key traffic. */
export const ApiUsagePointSchema = z.object({
  hour: z.number().int().optional(),
  minute: z.number().int().optional(),
  requests: z.number().int().default(0),
  cost: z.number().int().default(0),
  duration_ms: z.number().int().default(0),
  errors: z.number().int().default(0),
  limited: z.number().int().default(0),
});
export type ApiUsagePoint = z.infer<typeof ApiUsagePointSchema>;

/** One key's spend over the usage window. */
export const ApiKeyUsageSchema = z.object({
  key_id: z.number().int(),
  requests: z.number().int(),
  cost: z.number().int(),
  players: z.number().int(),
  duration_ms: z.number().int(),
  slow: z.number().int(),
  limited: z.number().int(),
  max_ms: z.number().int(),
  errors: z.number().int(),
  avg_ms: z.number().optional(),
  label: z.string().optional(),
  tier: z.string().optional(),
  owner_type: z.enum(ApiKeyScopes).optional(),
  group_id: z.number().int().nullable().optional(),
  owner_user_id: z.number().int().nullable().optional(),
  // Usage detail (ticket #574 follow-up). All optional so an older backend
  // still parses.
  held_ms: z.number().int().default(0),
  owner_id: z.number().int().nullable().optional(),
  owner_name: z.string().nullable().optional(),
  state: z.enum(ApiKeyStates).optional(),
  error_rate: z.number().optional(),
  cost_share: z.number().default(0),
  time_share: z.number().default(0),
  codes: z.record(z.string(), z.number()).default({}),
  sections: z.record(z.string(), z.number()).default({}),
  top_endpoints: z
    .object({ endpoint: z.string() })
    .merge(ApiEndpointStatSchema)
    .array()
    .default([]),
});
export type ApiKeyUsage = z.infer<typeof ApiKeyUsageSchema>;

/** A group's (or user's) keys summed: key-hopping does not hide spend. */
export const ApiOwnerUsageSchema = z.object({
  owner_type: z.enum(ApiKeyScopes).nullable(),
  owner_id: z.number().int().nullable(),
  owner_name: z.string().nullable().optional(),
  key_ids: z.number().int().array().default([]),
  requests: z.number().int().default(0),
  cost: z.number().int().default(0),
  duration_ms: z.number().int().default(0),
  errors: z.number().int().default(0),
  limited: z.number().int().default(0),
  slow: z.number().int().default(0),
  avg_ms: z.number().optional(),
  cost_share: z.number().default(0),
  time_share: z.number().default(0),
  endpoints: z.record(z.string(), z.number()).default({}),
});
export type ApiOwnerUsage = z.infer<typeof ApiOwnerUsageSchema>;

/** A key named by unauthenticated calls — typically revoked but still calling. */
export const ApiUnauthKeySchema = z.object({
  key_id: z.number().int(),
  count: z.number().int(),
  label: z.string().nullable().optional(),
  state: z.string(),
});
export type ApiUnauthKey = z.infer<typeof ApiUnauthKeySchema>;

export const ApiUsageWindowSchema = z.object({
  /** False when Redis is unreachable — the dashboard says so rather than
   *  rendering zeros as though nobody called. */
  available: z.boolean(),
  hours: z.number().int(),
  totals: z.record(z.string(), z.number()).default({}),
  endpoints: z.record(z.string(), z.number()).default({}),
  statuses: z.record(z.string(), z.number()).default({}),
  keys: ApiKeyUsageSchema.array().default([]),
  endpoint_stats: z.record(z.string(), ApiEndpointStatSchema).default({}),
  codes: z.record(z.string(), z.number()).default({}),
  sections: z.record(z.string(), z.number()).default({}),
  series: ApiUsagePointSchema.array().default([]),
  minutes: ApiUsagePointSchema.array().default([]),
  unauthenticated: z.record(z.string(), z.number()).default({}),
  owners: ApiOwnerUsageSchema.array().default([]),
  unauthenticated_keys: ApiUnauthKeySchema.array().default([]),
});
export type ApiUsageWindow = z.infer<typeof ApiUsageWindowSchema>;

/** One failed Data API request. Never carries the token; `key_id` is the key
 *  the token claimed when the request was refused at authentication. */
export const ApiFailureSchema = z.object({
  ts: z.number().int(),
  key_id: z.number().int().nullable().optional(),
  label: z.string().nullable().optional(),
  authenticated: z.boolean().default(false),
  auth_reason: z.string().nullable().optional(),
  method: z.string().default("GET"),
  path: z.string().default(""),
  query: z.string().nullable().optional(),
  endpoint: z.string().nullable().optional(),
  status: z.number().int(),
  error: z.string().nullable().optional(),
  detail: z.string().nullable().optional(),
  ms: z.number().default(0),
  user_agent: z.string().nullable().optional(),
});
export type ApiFailure = z.infer<typeof ApiFailureSchema>;

export const ApiFailuresSchema = z.object({ failures: ApiFailureSchema.array().default([]) });

/** Effective limits: per-key override, else the tier's value. */
export const ApiKeyLimitsSchema = z.object({
  requests_per_min: z.number().int(),
  cost_units_per_min: z.number().int(),
  requests_per_day: z.number().int(),
  max_concurrency: z.number().int(),
});

/** One key in full, for /admin/api-keys/[id]. */
export const ApiKeyUsageDetailSchema = z.object({
  available: z.boolean(),
  hours: z.number().int(),
  key: ApiKeySchema.extend({
    owner_id: z.number().int().nullable().optional(),
    owner_name: z.string().nullable().optional(),
    limits: ApiKeyLimitsSchema.partial().nullable().optional(),
  }),
  totals: z.record(z.string(), z.number()).default({}),
  series: ApiUsagePointSchema.array().default([]),
  endpoints: z.record(z.string(), ApiEndpointStatSchema).default({}),
  sections: z.record(z.string(), z.number()).default({}),
  statuses: z.record(z.string(), z.number()).default({}),
  codes: z.record(z.string(), z.number()).default({}),
  failures: ApiFailureSchema.array().default([]),
  owner_keys: ApiKeySchema.array().default([]),
});
export type ApiKeyUsageDetail = z.infer<typeof ApiKeyUsageDetailSchema>;

/** The payload of a claimed one-time key link. Shown once, never refetchable. */
export const ApiKeyRevealResultSchema = z.object({
  token: z.string(),
  key_id: z.number().int(),
  label: z.string(),
  tier: z.string().nullable(),
  scope: z.string().nullable(),
  group_id: z.number().int().nullable(),
  warning: z.string().optional(),
});
export type ApiKeyRevealResult = z.infer<typeof ApiKeyRevealResultSchema>;

/** Clan-vs-clan participant roster (web_event_groups). */
export const EVENT_PARTICIPANT_ROLES = ["host", "opponent"] as const;
/** web119a: "withdrawn" = the clan pulled out of a staff-hosted event before
 * the start; "dropped" = its roster was under the minimum when it started. */
export const EVENT_PARTICIPANT_STATUSES = [
  "invited",
  "accepted",
  "declined",
  "withdrawn",
  "dropped",
] as const;

/** Which submissions the event engine accepts: everything, non-plugin ones
 * queued for admin confirmation, or plugin-API ones only. */
export const EVENT_SUBMISSION_POLICIES = ["all", "confirm_non_api", "api_only"] as const;

/** Event-level audience (web_events.visibility): "public" — anyone can see it
 * (default); "private" — only participating-group members + event admins ever
 * see it, at any lifecycle status. Distinct from EVENT_TASK_VISIBILITIES,
 * which only governs task-library reuse. */
export const EVENT_VISIBILITIES = ["public", "private"] as const;

/** Prize-pot ledger (web52a): a buy-in (a stake to enter, with a paid tick) vs.
 * a donation (extra/standalone GP, possibly from a non-participant). */
export const EVENT_BUYIN_KINDS = ["buyin", "donation"] as const;
export type EventBuyinKind = (typeof EVENT_BUYIN_KINDS)[number];
/** Only "paid" rows count toward the pot; the tick flips pledged→paid;
 * donations default paid; "void" = soft-removed (kept for audit). */
export const EVENT_BUYIN_STATUSES = ["pledged", "paid", "void"] as const;
export type EventBuyinStatus = (typeof EVENT_BUYIN_STATUSES)[number];
/** Who is *advertised* as taking the pot (advisory display, not a transfer):
 * first place only, the top N teams, or a custom percentage split by place. */
export const EVENT_PRIZE_DISTRIBUTIONS = ["first_only", "top_n", "custom_split"] as const;
export type EventPrizeDistribution = (typeof EVENT_PRIZE_DISTRIBUTIONS)[number];

/** Ledger row lifecycle for event completions (events-prd.md D3). */
export const EVENT_COMPLETION_STATUSES = [
  "auto",
  "pending",
  "confirmed",
  "rejected",
  "manual",
  "revoked",
] as const;

/** Per-event Discord destination kinds (events-prd.md D8). */
export const EVENT_CHANNEL_KINDS = [
  "announcements",
  "completions",
  "leaderboard",
  "admin",
] as const;

/** When the mirrored Discord scheduled event goes live: on activation
 * (default — drafts create nothing on Discord) or immediately at creation. */
export const EVENT_DISCORD_POLICIES = ["on_activate", "immediate", "none"] as const;
export type EventDiscordPolicy = (typeof EVENT_DISCORD_POLICIES)[number];

/** Role-ping slots (web_events.ping_config): the companion message posted
 * when the Discord scheduled event is created, plus the start/end
 * announcements. */
/** `event_window_opened` only fires for events on a recurring schedule
 * (web82a) — one ping each time a scoring window opens. */
export const EVENT_PING_KEYS = [
  "event_created",
  "event_started",
  "event_ended",
  "event_window_opened",
] as const;
export type EventPingKey = (typeof EVENT_PING_KEYS)[number];

/** Per-event message-verbosity toggles (web_events.message_config). Each key
 * is one Discord notification type a group leader can silence for the event;
 * the backend rejects unknown keys on PUT. */
export const EVENT_MESSAGE_TOGGLE_KEYS = [
  "event_started",
  "event_ended",
  /** Recurring schedules (web82a): a scoring window opened / closed. */
  "event_window_opened",
  "event_window_closed",
  "event_completion",
  "event_task_progress",
  "event_line",
  "event_blackout",
  "event_lead_change",
  /** SOTW/BOTW: the in-game half of a new leader, on its own switch. */
  "event_lead_change_in_game",
  "event_pending",
  "event_activation_failed",
  /** A scheduled end failed / wrap-up incomplete — an admin should look. */
  "event_end_failed",
  "event_board_turn",
  /** Board game: "task done — roll the dice" nudge (default OFF for the
   * event's main channels; per-team channels carry it by default). */
  "event_board_roll_prompt",
  /** Board game: a team used an item (an attack on a rival, a block, or a
   * self item), picked a task, or ran out of time on one. */
  "event_board_action",
  /** Loot Sweep verbosity: per-item receipts (default OFF), subset and
   * whole-set completions (default ON). */
  "event_sweep_item",
  "event_sweep_group",
  "event_sweep_set",
  /** Kind-agnostic lifecycle reminders (web105a): "starts in an hour" /
   * "ends in an hour — top 3 so far". */
  "event_starting_soon",
  "event_ending_soon",
  /** SOTW/BOTW: a bonus-rule award landed (+N pts — pet / fast kill). */
  "event_competition_bonus",
  /** Reserved (nothing sends it yet). */
  "event_competition_milestone",
  /** Conquest (web120a): a tile claimed or captured (default ON). */
  "event_conquest_capture",
  /** Conquest: a dice battle on a defended tile (default OFF, it is chatty). */
  "event_conquest_battle",
  /** Conquest: a team took or lost a whole region (default ON). */
  "event_conquest_region",
  /** Conquest: the periodic map update (settings.summary_hours). */
  "event_conquest_summary",
  /** Conquest (web123a): your tile is under attack, breached or taken. Posts
   * to the defending team's own channel; OFF for the main channels. */
  "event_conquest_alert",
  /** Conquest: a phase begins, or a region becomes a hot zone (default ON). */
  "event_conquest_news",
  /** Lightning rounds (web194a): one starts, or its first-team bonus is
   * claimed (default ON). */
  "event_lightning",
] as const;
export type EventMessageToggleKey = (typeof EVENT_MESSAGE_TOGGLE_KEYS)[number];

/** How chatty task-progress updates are: silent, 25/50/75% milestones, or
 * every qualifying update (gated by the event_task_progress toggle). */
export const EVENT_TASK_PROGRESS_MODES = ["off", "milestones", "all"] as const;
export type EventTaskProgressMode = (typeof EVENT_TASK_PROGRESS_MODES)[number];

/** Square bingo boards only; 5×5 is the default. */
export const EVENT_BOARD_SIZES = [3, 4, 5, 6, 7] as const;

/** One icon of a task tile. `id` maps to `/img/{itemdb|npcdb}/{id}.png`;
 * skill icons are keyed by name (`/img/metrics/{name}.png`) with `id: null`. */
export const TaskTileIconSchema = z.object({
  type: z.enum(["item", "npc", "skill"]),
  id: z.number().int().nullable().optional(),
  name: z.string(),
  /** Required count shown as a chip on the icon (present when > 1). */
  quantity: z.number().int().optional(),
});
export type TaskTileIcon = z.infer<typeof TaskTileIconSchema>;

/** Display metadata for a task's board tile: resolved icon refs plus a
 * legacy-style badge ("KC TARGET", "FULL SET", …) and short value string
 * ("100.00M GP"). The frontend composes tile art from these. */
export const TaskTileSchema = z.object({
  badge: z.string().nullable().optional(),
  value: z.string().nullable().optional(),
  icons: z.array(TaskTileIconSchema),
  /** Icons dropped past the server-side cap; render as a "+N" chip. */
  icon_overflow: z.number().int().default(0),
});
export type TaskTile = z.infer<typeof TaskTileSchema>;

export const EventTaskSchema = z.object({
  id: z.number().int(),
  type: z.enum(EVENT_TASK_TYPES),
  label: z.string(),
  /** e.g. boss/skill/item name the task is scoped to. */
  target: z.string().nullable().optional(),
  /** Numeric goal (kc, xp, level, seconds…), interpreted per `type`. */
  target_value: z.number().int().nullable().optional(),
  points: z.number().int().default(0),
  /** Completions of this task queue for admin review instead of auto-applying. */
  requires_confirmation: z.boolean().default(false),
  /** Library-copy publicity: public (any clan can reuse) or private (this clan only). */
  visibility: z.enum(EVENT_TASK_VISIBILITIES).default("public"),
  /** Board-game tier (web44a); null on tasks that never set one. */
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  /** web187a: the key of the event tab this task shows under (EventSummary
   * `task_tabs`); null, or a key the event no longer has, shows under "Other". */
  tab: z.string().nullable().optional(),
  /** web188a: parked in the board designers' holding area. Still the
   * event's task, but a board-game difficulty tile never draws it. */
  set_aside: z.boolean().optional(),
  /** JSON string: any_of/assembly/point_collection item lists etc. */
  config: z.string().nullable().optional(),
  /** SOTW/BOTW race task (web105a): managed by the event's Competition
   * settings — task UIs render it read-only/hidden. */
  managed: z.boolean().optional(),
  /** Board-tile display metadata (absent on payloads from before the
   * tile-resurrection pass). */
  tile: TaskTileSchema.nullable().optional(),
});
export type EventTask = z.infer<typeof EventTaskSchema>;

/** Roster entry. `joined_at` (unix) is the credit cutoff (events-prd.md D10). */
/** Leadership roles a roster row may carry (web48a); null = plain member. */
export const EVENT_TEAM_ROLES = ["leader", "co_leader"] as const;
export type EventTeamRole = (typeof EVENT_TEAM_ROLES)[number];

export const EventMemberSchema = z.object({
  player_id: z.number().int(),
  player_name: z.string(),
  joined_at: z.number().int().nullable(),
  /** "leader" / "co_leader" when the event runs team leadership (web48a). */
  role: z.enum(EVENT_TEAM_ROLES).nullable().optional(),
  /** EHE (Efficient Hours towards Event) — the scalar only. The per-boss
   * breakdown is on the team and player endpoints; a clan-vs-clan roster is
   * 400+ members and the detail read is already the heaviest payload.
   * Optional: absent on payloads predating the feature. */
  effort_ehb: z.number().optional(),
  /** Derived-rate portion of `effort_ehb` — >0 marks it as an estimate. */
  effort_ehb_estimated: z.number().optional(),
  /** Added by a manager from outside the event's clans (web160a); absent
   * for members. */
  guest: z.boolean().optional(),
});
export type EventMember = z.infer<typeof EventMemberSchema>;

/** Projected partial points on a team row (web169a). Present only while a
 * running event has `partial_points` on and the team is owed some: what an
 * unfinished "points from a list" task would pay if the event ended now.
 * With `partial_points_display: "folded"` the row's `score` already includes
 * it (and ranks on it); with `"separate"` `score` is the banked figure and
 * the UI shows `+partial_projected` beside it. `score_banked` is always what
 * the team has actually been paid. */
const PartialScoreShape = {
  score_banked: z.number().optional(),
  partial_projected: z.number().int().optional(),
};

export const EventTeamSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  /** Decimal-valued for loot_sweep events (2dp); integral elsewhere. */
  score: z.number().default(0),
  ...PartialScoreShape,
  member_count: z.number().int().default(0),
  /** The clan this team represents (clan_vs_clan only; null on standard). */
  group_id: z.number().int().nullable().optional(),
  /** Admin-assigned accent color ("#rrggbb"); null = index-based palette. */
  color: z.string().nullable().optional(),
  /** In-game clan-chat badge (web103a). `short_tag` is the admin's override
   * (null = never set); `chat_tag` is what the plugin actually prints, derived
   * from the team name when there is no override. Absent on legacy payloads. */
  short_tag: z.string().nullable().optional(),
  chat_tag: z.string().nullable().optional(),
  /** Board game (web44a): coin wallet + OSRS-item game piece. */
  coins: z.number().int().default(0),
  piece_item_id: z.number().int().nullable().optional(),
  /** Present on EventDetail reads (Task 16); absent on legacy payloads. */
  members: z.array(EventMemberSchema).optional(),
  /** Prize pot (web52a): this team's paid buy-ins + donations. Present on
   * EventDetail reads once the pot feature ships; absent on legacy payloads. */
  pot_total: MoneySchema.optional(),
  /** Roster total EHE — the team's summed effort hours. */
  ehb_hours: z.number().optional(),
  /** Derived-rate portion of `ehb_hours` — >0 marks it as an estimate. */
  ehb_estimated_hours: z.number().optional(),
});
export type EventTeam = z.infer<typeof EventTeamSchema>;

/** A single buy-in / donation row (web52a). `rsn` is the live player name or a
 * free-text external-donor label; `note`/pledged rows are admin-only. */
export const EventBuyinSchema = z.object({
  id: z.number().int(),
  player_id: z.number().int().nullable().optional(),
  rsn: z.string().nullable().optional(),
  team_id: z.number().int().nullable().optional(),
  kind: z.enum(EVENT_BUYIN_KINDS),
  amount: MoneySchema,
  status: z.enum(EVENT_BUYIN_STATUSES),
  note: z.string().nullable().optional(),
  /** Screenshot backing this contribution (web75a) — a CDN URL the backend
   * derives from an uploaded object key. Unlike `note` this is NOT admin-only:
   * it rides with the row, so it shows to whoever may see the contribution. */
  proof_url: z.string().nullable().optional(),
  created_at: z.number().int().nullable().optional(),
});
export type EventBuyin = z.infer<typeof EventBuyinSchema>;

/** Prize-pot configuration (web_events.prize_config) as returned by the pot
 * read — every GP figure is a Money envelope. */
export const EventPrizeConfigSchema = z.object({
  default_buyin: MoneySchema,
  distribution: z.enum(EVENT_PRIZE_DISTRIBUTIONS).default("first_only"),
  top_n: z.number().int().default(1),
  splits: z.array(z.number().int()).default([100]),
  advertise: z.boolean().default(false),
  show_contributors: z.boolean().default(true),
  allow_leader_mark: z.boolean().default(false),
  /** Payouts split only across members who took part (vs the whole roster). */
  payout_active_only: z.boolean().default(false),
  /** Paid buy-ins and donations count in the clan bank until prizes are paid. */
  count_in_bank: z.boolean().default(false),
});
export type EventPrizeConfig = z.infer<typeof EventPrizeConfigSchema>;

/** Contributions carrying no team (web71a): buy-ins recorded at sign-up before
 * the draft, plus pot-wide donations. Same shape as a `per_team` entry, so
 * sum(per_team) + unassigned === total. `member_count` counts the distinct
 * players holding a live team-less buy-in. */
export const EventPrizePotUnassignedSchema = z.object({
  total: MoneySchema,
  paid_count: z.number().int().default(0),
  member_count: z.number().int().default(0),
});
export type EventPrizePotUnassigned = z.infer<typeof EventPrizePotUnassignedSchema>;

/** Full prize-pot read (GET /events/{id}/pot). `contributors` is null when the
 * viewer may not see the list (show_contributors off and not an admin). */
export const EventPrizePotSchema = z.object({
  enabled: z.boolean().default(false),
  total: MoneySchema,
  buyin_total: MoneySchema,
  donation_total: MoneySchema,
  config: EventPrizeConfigSchema,
  per_team: z
    .array(
      z.object({
        team_id: z.number().int(),
        name: z.string(),
        total: MoneySchema,
        paid_count: z.number().int().default(0),
        member_count: z.number().int().default(0),
      }),
    )
    .default([]),
  // Optional: a backend that predates web71a omits it entirely.
  unassigned: EventPrizePotUnassignedSchema.optional(),
  contributors: z.array(EventBuyinSchema).nullable().optional(),
  can_manage: z.boolean().default(false),
  /** False for a pot several clans share, which no single bank can hold. */
  can_count_in_bank: z.boolean().default(false),
  /** The clan bank this pot can be funded from. Null unless the viewer may
   * move GP out of it and the event hasn't ended. */
  bank: z.object({ balance: MoneySchema }).nullable().optional(),
});
export type EventPrizePot = z.infer<typeof EventPrizePotSchema>;

/** One member's cut of a placed team's payout. `eligible` is false when the
 * split is "took part only" and this member didn't — they're listed at 0. */
export const EventPayoutMemberSchema = z.object({
  player_id: z.number().int(),
  player_name: z.string(),
  amount: MoneySchema,
  eligible: z.boolean().default(true),
  took_part: z.boolean().default(false),
  paid_buyin: z.boolean().default(false),
});
export type EventPayoutMember = z.infer<typeof EventPayoutMemberSchema>;

/** A team (or, on an individual SOTW/BOTW, a player) in a paid place. Tied
 * entries pool the places they share, so `share_pct` can be e.g. 45 on 60/30/10. */
export const EventPayoutWinnerSchema = z.object({
  kind: z.enum(["team", "player"]),
  id: z.number().int(),
  name: z.string(),
  place: z.number().int(),
  tied: z.boolean().default(false),
  share_pct: z.number(),
  amount: MoneySchema,
  member_remainder: MoneySchema,
  members: z.array(EventPayoutMemberSchema).default([]),
});
export type EventPayoutWinner = z.infer<typeof EventPayoutWinnerSchema>;

/** Admin payout checklist (GET /events/{id}/payouts) — the reverse of the
 * buy-in ledger. `final` once the event is over; live standings before that.
 * Every GP figure is whole GP rounded down: amounts + unclaimed + rounding +
 * unallocated always add back up to `total`. */
export const EventPayoutsSchema = z.object({
  enabled: z.boolean().default(false),
  final: z.boolean().default(false),
  status: z.string(),
  distribution: z.enum(EVENT_PRIZE_DISTRIBUTIONS).default("first_only"),
  top_n: z.number().int().default(1),
  splits: z.array(z.number().int()).default([100]),
  active_only: z.boolean().default(false),
  individual: z.boolean().default(false),
  total: MoneySchema,
  winners: z.array(EventPayoutWinnerSchema).default([]),
  /** Share of places nobody reached (two teams on a top-3 split). */
  unclaimed: MoneySchema,
  unclaimed_places: z.array(z.number().int()).default([]),
  /** GP left by rounding each share down to whole GP. */
  rounding: MoneySchema,
  /** A placed team's share with no eligible member to pay it to. */
  unallocated: MoneySchema,
  /** The clan bank's side: whether this pot counts there, and whether the
   * prizes have been taken out of it. */
  bank: z
    .object({
      counts: z.boolean().default(false),
      recorded: z.boolean().default(false),
      paid_out: MoneySchema,
      recorded_at: z.number().int().nullable().default(null),
    })
    .optional(),
});
export type EventPayouts = z.infer<typeof EventPayoutsSchema>;

/** Lightweight pot block folded into EventDetail (rides the event SSE refresh)
 * so the standings banner shows a live headline without a second fetch. */
export const EventPrizePotSummarySchema = z.object({
  enabled: z.boolean().default(false),
  total: MoneySchema,
  advertise: z.boolean().default(false),
  distribution: z.enum(EVENT_PRIZE_DISTRIBUTIONS).default("first_only"),
  top_n: z.number().int().default(1),
  count_in_bank: z.boolean().default(false),
  /** Expected GP per player; 0 = no fixed stake. Absent on older payloads. */
  default_buyin: z.number().int().optional(),
});
export type EventPrizePotSummary = z.infer<typeof EventPrizePotSummarySchema>;

/* --- Clan-point awards (web114a) -------------------------------------------
 * An event paying out a clan's custom points for placement and EHE
 * participation. One payout ("scope") per clan: a standard event's own group,
 * or each accepted clan of a clan-vs-clan event. Backend:
 * services/event_point_awards.py + web_api/routes/event_points.py. */

/** "auto" awards as the event ends; "review" waits for an admin to confirm. */
export const EVENT_POINT_AWARD_MODES = ["auto", "review"] as const;
export type EventPointAwardMode = (typeof EVENT_POINT_AWARD_MODES)[number];

/** pending → (deferred) → awarded → (revoked). "deferred" = an auto award
 * that couldn't price EHE at the end and is being retried. */
export const EVENT_POINT_STATUSES = ["pending", "deferred", "awarded", "revoked"] as const;
export type EventPointStatus = (typeof EVENT_POINT_STATUSES)[number];

/** Input ceilings — mirror services/event_point_awards.py. */
export const EVENT_CLAN_POINTS_LIMITS = {
  places: 10,
  points: 1_000_000,
  perHour: 10_000,
  minHours: 1_000,
  /** SOTW/BOTW gain floor / step, in XP or KC. */
  gained: 5_000_000_000,
} as const;

export const EventClanPointsConfigSchema = z.object({
  enabled: z.boolean().default(false),
  award_mode: z.enum(EVENT_POINT_AWARD_MODES).default("auto"),
  /** Points each member of the team (player, on SOTW/BOTW) finishing 1st,
   * 2nd, … receives. */
  placement: z.array(z.number().int()).default([]),
  /** Placement pays only members who took part. */
  placement_active_only: z.boolean().default(true),
  participation: z
    .object({
      /** For everyone who took part (and met min_hours). */
      flat: z.number().int().default(0),
      /** Per EHE hour, rounded half-up per player. */
      per_hour: z.number().default(0),
      /** EHE floor below which nothing is paid (0 = none). */
      min_hours: z.number().default(0),
      /** Per-player participation cap (0 = uncapped). */
      max: z.number().int().default(0),
      /** SOTW/BOTW only: gain floor (XP or KC) below which nothing is paid. */
      min_gained: z.number().int().default(0),
      /** SOTW/BOTW only: points for every whole `gained_step` gained. */
      per_gained: z.number().int().default(0),
      /** SOTW/BOTW only: the step size (0 = no per-gain pricing). */
      gained_step: z.number().int().default(0),
    })
    .default({ flat: 0, per_hour: 0, min_hours: 0, max: 0,
               min_gained: 0, per_gained: 0, gained_step: 0 }),
});
export type EventClanPointsConfig = z.infer<typeof EventClanPointsConfigSchema>;

/** One player's award (placement + participation folded). On a public read
 * of an event that keeps EHE to its admins, `participation`/`hours` are null
 * (the amount is the hours with a multiplier) and a hidden player's
 * `player_id` is null. */
export const EventClanPointsRowSchema = z.object({
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable().optional(),
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
  place: z.number().int().nullable().optional(),
  placement: z.number().int().default(0),
  participation: z.number().int().nullable().optional(),
  hours: z.number().nullable().optional(),
  /** SOTW/BOTW: the player's race gain (XP or KC). Null elsewhere. */
  gained: z.number().int().nullable().optional(),
  total: z.number().int().default(0),
});
export type EventClanPointsRow = z.infer<typeof EventClanPointsRowSchema>;

/** A roster player the payout can't reach: `not_member` (the clan pays only
 * its own members) or `inactive` (on a placed team but took no part). */
export const EventClanPointsSkippedSchema = z.object({
  player_id: z.number().int(),
  player_name: z.string().nullable().optional(),
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
  reason: z.string(),
});
export type EventClanPointsSkipped = z.infer<typeof EventClanPointsSkippedSchema>;

/** A paid place: a team (or, on SOTW/BOTW, a player) and what each earns. */
export const EventClanPointsPlacementSchema = z.object({
  place: z.number().int(),
  team_id: z.number().int().nullable().optional(),
  player_id: z.number().int().nullable().optional(),
  label: z.string().default(""),
  amount: z.number().int(),
  /** Players actually paid for this place. */
  players: z.number().int().default(0),
  team: z.boolean().default(true),
});
export type EventClanPointsPlacement = z.infer<typeof EventClanPointsPlacementSchema>;

const ClanPointsTotalsShape = {
  total_points: z.number().int().default(0),
  players: z.number().int().default(0),
  placement_points: z.number().int().default(0),
  participation_points: z.number().int().default(0),
  participation_players: z.number().int().default(0),
};

export const EventClanPointsAwardedSchema = z.object({
  ...ClanPointsTotalsShape,
  rows: z.array(EventClanPointsRowSchema).default([]),
});
export type EventClanPointsAwarded = z.infer<typeof EventClanPointsAwardedSchema>;

/** Admin-only: what the event would pay right now. */
export const EventClanPointsPreviewSchema = z.object({
  ...ClanPointsTotalsShape,
  rows: z.array(EventClanPointsRowSchema).default([]),
  skipped: z.array(EventClanPointsSkippedSchema).default([]),
  placements: z.array(EventClanPointsPlacementSchema).default([]),
  competition: z.boolean().default(false),
  /** False on SOTW/BOTW: no EHE is recorded there, so participation is
   * priced from the race gain (`gained` on each row) instead. */
  ehe_supported: z.boolean().default(true),
  /** False = the WOM rate table is cold; hours read low, awarding refuses. */
  rates_known: z.boolean().default(true),
  roster_size: z.number().int().default(0),
  /** Why it can't be awarded right now (null = it can). */
  blocker: z.string().nullable().optional(),
  /** Drift between an award and the current standings (awarded only). */
  changes: z
    .object({
      insert: z.number().int(),
      update: z.number().int(),
      remove: z.number().int(),
      reset: z.number().int(),
    })
    .nullable()
    .optional(),
  out_of_sync: z.boolean().default(false),
});
export type EventClanPointsPreview = z.infer<typeof EventClanPointsPreviewSchema>;

export const EventClanPointsScopeSchema = z.object({
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  /** The clan's points system (Clan Points entitlement) is live. */
  available: z.boolean().default(false),
  can_manage: z.boolean().default(false),
  config: EventClanPointsConfigSchema,
  status: z.enum(EVENT_POINT_STATUSES).default("pending"),
  awarded_at: z.number().int().nullable().optional(),
  last_error: z.string().nullable().optional(),
  awarded: EventClanPointsAwardedSchema.nullable().optional(),
  preview: EventClanPointsPreviewSchema.optional(),
});
export type EventClanPointsScope = z.infer<typeof EventClanPointsScopeSchema>;

/** GET /events/{id}/clan-points (+ the award/revoke responses, which add a
 * `summary`). */
export const EventClanPointsSchema = z.object({
  event_id: z.number().int(),
  status: z.string(),
  kind: z.string().default("standard"),
  scopes: z.array(EventClanPointsScopeSchema).default([]),
  summary: z.record(z.string(), z.unknown()).optional(),
});
export type EventClanPoints = z.infer<typeof EventClanPointsSchema>;

/** PUT /events/{id}/clan-points body — any subset of the config. */
export type EventClanPointsConfigInput = Partial<
  Omit<EventClanPointsConfig, "participation"> & {
    participation: Partial<EventClanPointsConfig["participation"]>;
  }
>;

/** One team's (or player's) completion of a cell, with enough context for the
 * public board's popover (who + when). `completed_at` comes from the task's
 * progress rollup; free cells have none. */
export const BingoCellCompletionSchema = z.object({
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
  player_id: z.number().int().nullable().optional(),
  player_name: z.string().nullable().optional(),
  completed_at: z.number().int().nullable().optional(),
});
export type BingoCellCompletion = z.infer<typeof BingoCellCompletionSchema>;

export const BingoCellSchema = z.object({
  index: z.number().int(),
  label: z.string(),
  task_id: z.number().int().nullable().optional(),
  /** Team (or player) names that have completed this cell. */
  completed_by: z.array(z.string()).default([]),
  /** Structured per-team completion state (Task 20 live board). */
  completions: z.array(BingoCellCompletionSchema).optional(),
  /** Pending-review overlay (web53a): teams whose pending submissions would
   * FINISH this cell ("done, awaiting review" — amber tile), and teams with
   * some parts pending but the tile not yet fully covered. */
  pending_teams: z.array(z.number().int()).optional(),
  pending_partial_teams: z.array(z.number().int()).optional(),
});
export type BingoCell = z.infer<typeof BingoCellSchema>;

export const BingoBoardSchema = z.object({
  /** Board is `size` × `size`. */
  size: z.number().int(),
  cells: z.array(BingoCellSchema),
});
export type BingoBoard = z.infer<typeof BingoBoardSchema>;

// --------------------------------------------------------------------------
// Board game (web44a)
// --------------------------------------------------------------------------
/** Tile roles. `required` (2026-09, replaces the semantics-free `special`) is a
 * checkpoint: a team whose move would carry it past the tile stops on it and
 * must complete its task before rolling on. */
export const EVENT_BOARD_TILE_KINDS = ["start", "normal", "required", "finish"] as const;
export type EventBoardTileKind = (typeof EVENT_BOARD_TILE_KINDS)[number];
/** Pre-rename rows still say "special" until the web115a migration runs —
 * read them as "required" so an unmigrated board still parses. */
const BoardTileKindSchema = z.preprocess(
  (v) => (v === "special" ? "required" : v),
  z.enum(EVENT_BOARD_TILE_KINDS),
);
export const BOARD_TILE_RENDER_MODES = ["rune", "invisible", "outline"] as const;
/** Where the live standings banner sits over the board, or "hidden". */
export const BOARD_STANDINGS_POSITIONS = [
  "bottom-right",
  "bottom-left",
  "top-right",
  "top-left",
  "hidden",
] as const;
export type BoardStandingsPosition = (typeof BOARD_STANDINGS_POSITIONS)[number];
/** Board styles (settings.style): a designer/copy preset — the engine reads
 * tiles. `chutes_ladders` = the numbered grid with tile links. */
export const BOARD_STYLES = ["race", "chutes_ladders"] as const;
export type BoardStyle = (typeof BOARD_STYLES)[number];
/** When a tile link fires: on landing (classic) or, ladders only, once the
 * tile's task is completed (an earned climb). */
export const BOARD_JUMP_TRIGGERS = ["land", "complete"] as const;
export type BoardJumpTrigger = (typeof BOARD_JUMP_TRIGGERS)[number];
/** settings.win.exact_finish: what an overshooting roll does. */
export const BOARD_EXACT_FINISH_MODES = ["off", "stay", "bounce"] as const;
export type BoardExactFinishMode = (typeof BOARD_EXACT_FINISH_MODES)[number];

/** The §2.5 board settings document — the backend always returns it fully
 * defaulted, so every key is present on reads. */
export const BoardSettingsSchema = z.object({
  /** Board style preset (2026-09). Defaulted so older payloads still parse. */
  style: z.enum(BOARD_STYLES).default("race"),
  movement: z.object({
    mode: z.enum(["dice", "fixed_step"]),
    dice_count: z.number().int(),
    dice_sides: z.number().int(),
    fixed_step: z.number().int(),
    trigger: z.enum(["auto", "manual"]),
    manual_roller: z.enum(["team", "group_admin", "either"]),
  }),
  tile_render: z.object({
    mode: z.enum(BOARD_TILE_RENDER_MODES),
    outline_width: z.number().int(),
    outline_color: z.string(),
    show_labels: z.boolean(),
    /** Rune-icon px size (rune render mode only). Backend returns this
     * fully-defaulted; older payloads without it fall back to 20. */
    icon_size: z.number().int().min(8).max(64).default(20),
    /** Standings banner corner over the board; older payloads lack it. */
    standings_position: z.enum(BOARD_STANDINGS_POSITIONS).default("bottom-right"),
  }),
  coins: z.object({
    enabled: z.boolean(),
    per_difficulty: z.record(z.string(), z.number().int()),
    default: z.number().int(),
    starting: z.number().int(),
  }),
  shop: z
    .object({
      enabled: z.boolean(),
      /** Shop restock cadence: "none" never refreshes; "turns"/"hours"/"days"
       * restock every `refresh_interval` of that unit. Defaulted for back-compat. */
      refresh_mode: z.enum(["none", "turns", "hours", "days"]).default("none"),
      refresh_interval: z.number().default(0),
      /** Time modes only (web61a): jitter each restock to a random moment in
       * 50–150% of the interval so players can't time it. */
      refresh_random: z.boolean().default(false),
    })
    .passthrough(),
  /** Item/power-up config (web45a+). Kept permissive so older/newer backend
   * payloads still parse; the backend always returns fully-defaulted values.
   * `behaviors.roadblock` (Dinh's Bulwark tuning) lives under `behaviors`. */
  items: z
    .object({
      enabled_item_ids: z.array(z.number().int()).nullable().optional(),
      disabled_effects: z.array(z.string()).optional(),
      behaviors: z.record(z.string(), z.any()).optional(),
    })
    .partial()
    .passthrough()
    .optional(),
  mercy: z.object({
    enabled: z.boolean(),
    base_hours: z.number(),
    step_hours: z.number(),
  }),
  win: z
    .object({
      rule: z.string(),
      /** Overshooting rolls: land on the finish anyway (off), lose the move
       * (stay) or bounce back by the excess (bounce). */
      exact_finish: z.enum(BOARD_EXACT_FINISH_MODES).default("off"),
    })
    .passthrough(),
  /** Whether a chute / ladder moves each team only the first time it lands
   * there. A tile's `jump_once` overrides this. */
  links: z
    .object({
      chutes_once: z.boolean().default(true),
      ladders_once: z.boolean().default(false),
    })
    .default({}),
});
export type BoardSettings = z.infer<typeof BoardSettingsSchema>;

export const BoardTileSchema = z.object({
  idx: z.number().int(),
  /** Fractional 0..1 position on the background image. */
  x: z.number(),
  y: z.number(),
  label: z.string().nullable().optional(),
  /** Difficulty-roll tile: draws a random pool task of this tier per landing. */
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  /** Pinned tile: one specific event task. */
  task_id: z.number().int().nullable().optional(),
  task_label: z.string().nullable().optional(),
  tile_kind: BoardTileKindSchema.default("normal"),
  /** Chute / ladder (2026-09): the tile a landing here sends the piece to —
   * lower = chute, higher = ladder. Links never chain. */
  jump_to: z.number().int().nullable().optional(),
  /** "land" (the moment a piece lands) or "complete" (ladders only: after the
   * tile's task is done). */
  jump_when: z.enum(BOARD_JUMP_TRIGGERS).nullable().optional(),
  /** This link's own once-per-team rule; null = the board's (settings.links). */
  jump_once: z.boolean().nullable().optional(),
});
export type BoardTile = z.infer<typeof BoardTileSchema>;

export const BoardPositionSchema = z.object({
  team_id: z.number().int(),
  team_name: z.string(),
  color: z.string().nullable().optional(),
  piece_item_id: z.number().int().nullable().optional(),
  piece_icon_url: z.string().nullable().optional(),
  coins: z.number().int().default(0),
  score: z.number().int().default(0),
  tile_idx: z.number().int(),
  status: z.enum(["active", "awaiting_roll", "blocked", "finished"]),
  turns_completed: z.number().int().default(0),
  /** Tiles whose chute or ladder this team has already taken. */
  used_links: z.array(z.number().int()).default([]),
  current_task: z
    .object({
      id: z.number().int(),
      label: z.string(),
      type: z.string(),
      difficulty: z.string().nullable().optional(),
      progress: z.number().int(),
      target: z.number().int(),
    })
    .nullable()
    .optional(),
  last_roll: z
    .object({
      dice: z.array(z.number().int()),
      from: z.number().int(),
      to: z.number().int(),
      at: z.number().int(),
    })
    .nullable()
    .optional(),
  mercy_deadline: z.number().int().nullable().optional(),
  /** Live buffs/debuffs sitting on this team (web61a) — frozen, shield armed,
   * coin boost, extra dice, … — so the view can badge what's affecting a team.
   * `kind` is "buff" | "debuff"; `icon` is a plain emoji; `detail` is optional
   * context (e.g. "2 rolls left"). */
  active_effects: z
    .array(
      z.object({
        effect_type: z.string(),
        label: z.string(),
        kind: z.string(),
        icon: z.string(),
        detail: z.string().nullable().optional(),
      }),
    )
    .optional()
    .default([]),
  /** Pending task choice (web50a — choose_task items like Cache of Runes):
   * the backend rolled N candidate tasks and parked them on the position; the
   * team picks one via POST /events/{id}/board/choice before it can proceed. */
  pending_choice: z
    .array(
      z.object({
        index: z.number().int(),
        label: z.string(),
        task_id: z.number().int().nullable().optional(),
        difficulty: z.string().nullable().optional(),
      }),
    )
    .nullable()
    .optional(),
});
export type BoardPosition = z.infer<typeof BoardPositionSchema>;

/** A live tile-bound effect (web49a) — e.g. a placed Dinh's Bulwark roadblock.
 * Surfaced to every viewer so the board shows current obstacles. */
export const BoardEffectSchema = z.object({
  id: z.number().int(),
  effect_type: z.string(),
  target_tile_idx: z.number().int(),
  placed_by_team_id: z.number().int().nullable().optional(),
  /** OSRS item id for the marker icon (resolved from the shop catalog). */
  icon_item_id: z.number().int().nullable().optional(),
  name: z.string().nullable().optional(),
  visible_to_all: z.boolean().optional().default(true),
});
export type BoardEffect = z.infer<typeof BoardEffectSchema>;

export const BoardDetailSchema = z.object({
  event_id: z.number().int(),
  background_url: z.string().nullable().optional(),
  bg_width: z.number().int().nullable().optional(),
  bg_height: z.number().int().nullable().optional(),
  settings: BoardSettingsSchema,
  tiles: z.array(BoardTileSchema),
  finish_idx: z.number().int().nullable().optional(),
  positions: z.array(BoardPositionSchema),
  effects: z.array(BoardEffectSchema).optional().default([]),
});
export type BoardDetail = z.infer<typeof BoardDetailSchema>;

// --------------------------------------------------------------------------- //
// Loot Sweep (loot_sweep kind)
// --------------------------------------------------------------------------- //

/** How an item's points decay on each successive team receipt. `linear` sheds
 * `decay_percent` percentage-points of the base each time (100/80/60/40/20 for
 * 20); `geometric` multiplies by (1 − decay_percent/100) each time. */
export const LOOT_SWEEP_DECAY_MODES = ["linear", "geometric"] as const;
export type LootSweepDecayMode = (typeof LOOT_SWEEP_DECAY_MODES)[number];

/** How a `loot_sweep` entry is credited (see LootSweepConfigItemSchema). */
export const LOOT_SWEEP_ITEM_SOURCES = ["drop", "pet", "xp", "kc"] as const;
export type LootSweepItemSource = (typeof LOOT_SWEEP_ITEM_SOURCES)[number];
/** xp/kc entries: amount-based (receipts = floor(total / per)). */
export const LOOT_SWEEP_METRIC_SOURCES = ["xp", "kc"] as const;
export const isLootSweepMetric = (source: string | null | undefined): boolean =>
  source === "xp" || source === "kc";

/** One item in a `loot_sweep` group. */
export const LootSweepConfigItemSchema = z.object({
  item_name: z.string(),
  /** Resolved game id for the icon (server-filled from the item DB). */
  item_id: z.number().int().nullable().optional(),
  /** Base points for the FIRST receipt (decays from here, 2dp). */
  points: z.number(),
  /** Alternate drop names that credit THIS entry's counter/decay/cap (the
   * vestige + gold-ring rule, or an "any ancestral piece" pool). */
  match_names: z.array(z.string()).optional(),
  /** Receipts (any mix of names) the group demands before the entry counts
   * toward its completion. Omitted = 1. */
  required: z.number().int().optional(),
  /** The item_name is a custom label ("Any ancestral piece"), not a real
   * droppable item — the pieces live in match_names. */
  virtual: z.boolean().optional(),
  /** Count each drop once, whatever the stack (3 hides in one drop = one
   * receipt). Omitted = every unit of a drop counts. */
  per_drop: z.boolean().optional(),
  /** Board only: resolved game ids for every piece this entry displays
   * (primary first for a real item, then each match name). */
  icon_ids: z.array(z.number().int()).optional(),
  /** Receipts sharing each decay tier — full points for this many before the
   * first 20% step (the sheet's duplicate rows). Omitted = 1. */
  awards_per_tier: z.number().int().optional(),
  /** Total scoring receipts; omitted = 5 tiers × awards_per_tier. */
  max_awards: z.number().int().optional(),
  /** Whether the item gates its GROUP's bonus (false = a scoring extra like a
   * pet or mega-rare). Omitted = true. */
  counts_for_group: z.boolean().optional(),
  /** How it's credited: "drop" (NPC-scoped drop, default), "pet" (a `pet`
   * submission matched by name — a pet only comes from its boss), or a running
   * amount: "xp" (every `per` XP in `skill`) / "kc" (every `per` kills of
   * `npcs`, else the group's). For xp/kc, `item_name` is a display label. */
  source: z.enum(LOOT_SWEEP_ITEM_SOURCES).optional(),
  /** xp/kc: raw XP or kills that make one receipt. */
  per: z.number().int().optional(),
  /** xp: the skill (OSRS skill name). */
  skill: z.string().nullable().optional(),
  /** kc: the NPCs whose kills count; omitted = the group's NPCs. */
  npcs: z.array(z.string()).optional(),
  /** Board only, xp/kc: the NPCs actually counted (own or the group's). */
  metric_npcs: z.array(z.string()).optional(),
});
export type LootSweepConfigItem = z.infer<typeof LootSweepConfigItemSchema>;

/** One group (sub-set) of a `loot_sweep` task: items tied to source NPC(s) with
 * their own completion bonus. A simple boss is one group; Barrows is many. */
export const LootSweepGroupSchema = z.object({
  label: z.string().optional(),
  /** Source NPC name(s) — a drop only counts from these. */
  npcs: z.array(z.string()),
  /** Custom uploaded boss/category image (config); board falls back to `npc_id`
   * art when unset. */
  image_url: z.string().nullable().optional(),
  /** Board only: the primary NPC's game id, for `npcdb/{id}.png` artwork. */
  npc_id: z.number().int().nullable().optional(),
  /** Scored each time all this group's gating items are collected once (a
   * "clear"); repeatable and decaying like an item, up to `bonus_max` clears. */
  bonus_points: z.number().int(),
  bonus_max: z.number().int(),
  items: z.array(LootSweepConfigItemSchema),
});
export type LootSweepGroup = z.infer<typeof LootSweepGroupSchema>;

/** A `loot_sweep` task's normalized config (one task = one set of groups). */
export const LootSweepConfigSchema = z.object({
  kind: z.literal("loot_sweep"),
  decay_percent: z.number().int(),
  decay_mode: z.enum(LOOT_SWEEP_DECAY_MODES),
  /** Scored each time EVERY group is cleared (0 = no whole-set bonus);
   * repeatable and decaying like an item, up to `set_bonus_max` clears. */
  set_bonus_points: z.number().int(),
  set_bonus_max: z.number().int(),
  groups: z.array(LootSweepGroupSchema),
});
export type LootSweepConfig = z.infer<typeof LootSweepConfigSchema>;

/** One team's per-item receipts — SAME-INDEXED to the group's `items`. */
export const LootSweepTeamItemSchema = z.object({
  count: z.number().int(),
  scored: z.number().int(),
  points: z.number(),
  /** xp/kc entries: the raw XP or kills so far (`count` = progress / per). */
  progress: z.number().int().optional(),
});
export type LootSweepTeamItem = z.infer<typeof LootSweepTeamItemSchema>;

/** One team's standing within a group — SAME-INDEXED to the set's `groups`. */
export const LootSweepTeamGroupSchema = z.object({
  /** Times every gating item has been collected. */
  completions: z.number().int(),
  awarded: z.number().int(),
  bonus_total: z.number(),
  item_total: z.number(),
  items: z.array(LootSweepTeamItemSchema),
});

/** One team's standing within a set. */
export const LootSweepTeamSchema = z.object({
  team_id: z.number().int(),
  total: z.number(),
  set_completions: z.number().int(),
  set_awarded: z.number().int(),
  set_total: z.number(),
  groups: z.array(LootSweepTeamGroupSchema),
});

/** One set (one loot_sweep task) with its group defs + every team's progress. */
export const LootSweepSetSchema = z.object({
  task_id: z.number().int(),
  label: z.string(),
  /** Content heading for the board's tabs (raids, gwd, dt2, group, bosses,
   * slayer, wilderness, skilling, other), from the set's NPCs. Absent on
   * older payloads, which the board files under "other". */
  category: z.string().optional(),
  decay_percent: z.number().int(),
  decay_mode: z.enum(LOOT_SWEEP_DECAY_MODES),
  set_bonus_points: z.number().int(),
  set_bonus_max: z.number().int(),
  groups: z.array(LootSweepGroupSchema),
  teams: z.array(LootSweepTeamSchema),
});
export type LootSweepSet = z.infer<typeof LootSweepSetSchema>;

/** GET /events/{id}/loot-sweep — the live board data. */
export const LootSweepBoardSchema = z.object({
  event_id: z.number().int(),
  kind: z.string(),
  teams: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      color: z.string().nullable().optional(),
      score: z.number(),
    }),
  ),
  sets: z.array(LootSweepSetSchema),
});
export type LootSweepBoard = z.infer<typeof LootSweepBoardSchema>;

/** One applied ledger row for an item × team (the board's hover card). `n` is
 * the 1-based ordinal of the row's FIRST receipt — a quantity-3 stack consumes
 * ordinals n..n+2 — and `points` is exactly what the row credited under the
 * decay schedule (0 once past the cap). */
export const LootSweepReceiptSchema = z.object({
  n: z.number().int(),
  quantity: z.number().int(),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable(),
  received_at: z.number().int().nullable(),
  points: z.number(),
  /** The name that actually dropped (may be one of the entry's aliases). */
  matched_name: z.string().nullable().optional(),
  proof_url: z.string().nullable().optional(),
  source_type: z.string().nullable().optional(),
});
export type LootSweepReceipt = z.infer<typeof LootSweepReceiptSchema>;

/** GET /events/{id}/loot-sweep/receipts?task_id&item[&group] — per-team
 * receipt ledger for one loot_sweep item, teams in credit order. `group` (the
 * group's index in the set) picks the entry when the item repeats across
 * groups, e.g. Dragon 2h under two wilderness bosses. */
export const LootSweepReceiptsSchema = z.object({
  event_id: z.number().int(),
  task_id: z.number().int(),
  group: z.number().int().nullable().optional(),
  item_name: z.string(),
  item_id: z.number().int().nullable().optional(),
  virtual: z.boolean().optional(),
  required: z.number().int().optional(),
  match_names: z.array(z.string()).optional(),
  icon_ids: z.array(z.number().int()).optional(),
  /** xp/kc entries: listed receipts are the rows that crossed a step. */
  source: z.enum(LOOT_SWEEP_ITEM_SOURCES).optional(),
  per: z.number().int().optional(),
  skill: z.string().nullable().optional(),
  metric_npcs: z.array(z.string()).optional(),
  teams: z.array(
    z.object({
      team_id: z.number().int(),
      receipts: z.array(LootSweepReceiptSchema),
      /** xp/kc entries: the team's raw XP or kills so far. */
      progress: z.number().int().optional(),
    }),
  ),
});
export type LootSweepReceipts = z.infer<typeof LootSweepReceiptsSchema>;

/* ── Conquest (web120a) ─────────────────────────────────────────────────── */

/** Scoring: points per hour a tile/region is held, or the map at the end. */
export const CONQUEST_SCORING_MODES = ["hold_time", "final"] as const;
export type ConquestScoringMode = (typeof CONQUEST_SCORING_MODES)[number];
/** Battles on defended tiles: Risk dice, or a flat point per troop. */
export const CONQUEST_BATTLE_MODES = ["dice", "attrition"] as const;
export type ConquestBattleMode = (typeof CONQUEST_BATTLE_MODES)[number];
/** Who owns the map at the start: nobody (a land grab), every tile dealt out
 * evenly, one random tile per team spread apart, or one tile per team the
 * organiser picked (its home, where a wiped-out team re-enters). */
export const CONQUEST_START_MODES = ["neutral", "dealt", "scattered", "homes"] as const;
export type ConquestStartMode = (typeof CONQUEST_START_MODES)[number];
/** Where a team's troops count (web122a): its own tiles and the ones bordering
 * them (fronts), or anywhere. */
export const CONQUEST_ATTACK_RANGES = ["adjacent", "anywhere"] as const;
export type ConquestAttackRange = (typeof CONQUEST_ATTACK_RANGES)[number];
/** Fairness rules (web123a). A team's home tile can be a safe capital (never
 * captured); a team that fought back from nothing gets a shield or a troop
 * boost for a while; the team with the fewest tiles defends harder. */
export const CONQUEST_CAPITAL_MODES = ["normal", "safe"] as const;
export const CONQUEST_COMEBACK_MODES = ["none", "shield", "boost"] as const;
export const CONQUEST_COMEBACK_HOURS = [6, 12, 24, 48] as const;
export const CONQUEST_UNDERDOG_MODES = ["on", "off"] as const;
export const CONQUEST_CONTESTED_MULTIPLIERS = [2, 3, 5] as const;
export const CONQUEST_MAX_PHASES = 4;
/** Hot zones multiply the troops earned on their tiles. */
export const CONQUEST_HOT_MULTIPLIER = 2;
/** Hours between the periodic Discord map update (0 = never). */
export const CONQUEST_SUMMARY_HOURS = [0, 6, 12, 24, 48] as const;
/** Tile roles: a territory, or a respawn point nobody can own. */
export const CONQUEST_TILE_KINDS = ["normal", "respawn"] as const;
export type ConquestTileKind = (typeof CONQUEST_TILE_KINDS)[number];

export const ConquestSettingsSchema = z.object({
  scoring_mode: z.enum(CONQUEST_SCORING_MODES).catch("hold_time"),
  summary_hours: z.number().int(),
  battle_mode: z.enum(CONQUEST_BATTLE_MODES).catch("dice"),
  attack_dice: z.number().int(),
  defense_dice: z.number().int(),
  max_defense: z.number().int(),
  capture_defense: z.number().int(),
  start_mode: z.enum(CONQUEST_START_MODES).catch("neutral"),
  start_defense: z.number().int(),
  neutral_defense: z.number().int(),
  /** web122a; missing on an older API = the old behaviour (anywhere). */
  attack_range: z.enum(CONQUEST_ATTACK_RANGES).optional().catch("anywhere").default("anywhere"),
  /** What troops earned out of reach do ("ignore": recorded, never fight). */
  out_of_reach: z.string().optional().catch("ignore").default("ignore"),
  /** web123a fairness rules; defaults match the server's. */
  retreat_defense: z.number().int().optional().catch(1).default(1),
  capitals: z.enum(CONQUEST_CAPITAL_MODES).optional().catch("normal").default("normal"),
  comeback: z.enum(CONQUEST_COMEBACK_MODES).optional().catch("none").default("none"),
  comeback_hours: z.number().int().optional().catch(12).default(12),
  underdog_defense: z.enum(CONQUEST_UNDERDOG_MODES).optional().catch("off").default("off"),
  bounty_points: z.number().int().optional().catch(0).default(0),
  contested_multiplier: z.number().int().optional().catch(3).default(3),
  phase_count: z.number().int().optional().catch(1).default(1),
});
export type ConquestSettings = z.infer<typeof ConquestSettingsSchema>;

/** What earns troops on a tile: every `target` of progress on the task pays
 * `troops`. `progress` is each team's progress toward its NEXT troop. */
export const ConquestRuleSchema = z.object({
  id: z.number().int(),
  task_id: z.number().int(),
  label: z.string(),
  type: z.string(),
  troops: z.number().int(),
  /** A one-time award: pays only the first time the target is reached. */
  once: z.boolean().optional().catch(false).default(false),
  /** Phases (web123a): 0 = every phase, N = only phase N; `active` = in play now. */
  phase: z.number().int().optional().catch(0).default(0),
  active: z.boolean().optional().catch(true).default(true),
  target: z.number().int(),
  progress: z.record(z.string(), z.number()).default({}),
});
export type ConquestRule = z.infer<typeof ConquestRuleSchema>;

export const ConquestTileSchema = z.object({
  id: z.number().int(),
  idx: z.number().int(),
  label: z.string(),
  x: z.number(),
  y: z.number(),
  kind: z.string(),
  value: z.number(),
  region_id: z.number().int().nullable(),
  icon_npc_id: z.number().int().nullable(),
  icon_item_id: z.number().int().nullable(),
  owner_team_id: z.number().int().nullable(),
  defense: z.number().int(),
  owner_since: z.number().int().nullable(),
  captures: z.number().int(),
  rules: z.array(ConquestRuleSchema),
  /** Troops each team has earned on this tile (team id → count). */
  troops: z.record(z.string(), z.number()).default({}),
  /** Troops each team earned here while it couldn't reach the tile (web122a);
   * they never fought. */
  held: z.record(z.string(), z.number()).optional().catch({}).default({}),
  /** Organiser overrides (web122a): this tile's defense cap and its garrison
   * while unowned (null = the map's rule), and the team that starts here in
   * the "homes" start mode. `defense_cap` is the cap in force. */
  max_defense: z.number().int().nullable().optional().catch(null).default(null),
  garrison: z.number().int().nullable().optional().catch(null).default(null),
  home_team_id: z.number().int().nullable().optional().catch(null).default(null),
  defense_cap: z.number().int().nullable().optional().catch(null).default(null),
  /** The territory it covers (web121a): SVG path data in the map's shape
   * space (`shape_width` × `shape_height`). Null = drawn as a badge only.
   * Tolerant so the site can ship before the API does. */
  shape: z.string().nullable().optional().catch(null),
});
export type ConquestTile = z.infer<typeof ConquestTileSchema>;

export const ConquestRegionSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable(),
  bonus: z.number(),
  sort: z.number().int(),
  label_x: z.number().nullable(),
  label_y: z.number().nullable(),
  owner_team_id: z.number().int().nullable(),
  owner_since: z.number().int().nullable(),
  tile_ids: z.array(z.number().int()),
  /** The region's whole outline (web121a), same space as the tile shapes. */
  shape: z.string().nullable().optional().catch(null),
  /** The contested centre (web123a): its bonus and tiles count extra. */
  contested: z.boolean().optional().catch(false).default(false),
});
export type ConquestRegion = z.infer<typeof ConquestRegionSchema>;

export const ConquestTeamSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  color: z.string().nullable().optional(),
  /** Stored score (written by the per-minute settle). */
  score: z.number(),
  /** Score recomputed at read time — what the map shows. */
  live_score: z.number(),
  tiles: z.number().int(),
  regions: z.number().int(),
  /** Points per hour it earns right now (hold_time), or its end result if
   * the event stopped now (final). */
  holding: z.number(),
});
export type ConquestTeam = z.infer<typeof ConquestTeamSchema>;

/** One troop in the battle log. `outcome`: claim | capture | attack | breach |
 * repelled | adjust (fortify/full never reach the feed). */
export const ConquestBattleSchema = z.object({
  id: z.number().int(),
  tile_id: z.number().int(),
  team_id: z.number().int().nullable(),
  outcome: z.string(),
  owner_before: z.number().int().nullable(),
  owner_after: z.number().int().nullable(),
  defense_before: z.number().int(),
  defense_after: z.number().int(),
  attack_dice: z.array(z.number().int()),
  defense_dice: z.array(z.number().int()),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable(),
  source: z.string(),
  at: z.number().int().nullable(),
  /** Bonus points this troop won (a bounty for a capture, web123a). */
  points: z.number().optional().catch(0).default(0),
});
export type ConquestBattle = z.infer<typeof ConquestBattleSchema>;

/** GET /events/{id}/conquest — the map and its live state. */
export const ConquestMapSchema = z.object({
  event_id: z.number().int(),
  status: z.string().nullable(),
  settings: ConquestSettingsSchema,
  preset: z.string().nullable(),
  revision: z.number().int(),
  /** False until the event starts and the map is dealt. */
  seeded: z.boolean(),
  background_url: z.string().nullable(),
  bg_width: z.number().int().nullable(),
  bg_height: z.number().int().nullable(),
  /** The coordinate space tile/region shapes are drawn in (web121a); kept
   * apart from the background's size. Null on a map without shapes. */
  shape_width: z.number().int().nullable().optional().catch(null),
  shape_height: z.number().int().nullable().optional().catch(null),
  rules_hidden: z.boolean(),
  regions: z.array(ConquestRegionSchema),
  tiles: z.array(ConquestTileSchema),
  edges: z.array(z.tuple([z.number().int(), z.number().int()])),
  /** Per team id: the tiles its troops count on right now (web122a, fronts).
   * Missing on an older API: every tile. */
  reach: z.record(z.string(), z.array(z.number().int())).optional().catch(undefined),
  /** Phases (web123a): the one in play, how many, and when each starts. */
  phase: z
    .object({
      current: z.number().int(),
      count: z.number().int(),
      starts: z.array(z.number().int().nullable()),
    })
    .optional()
    .catch(undefined),
  /** Regions that are (or will be) hot: troops there count double. */
  hotzones: z
    .array(
      z.object({
        id: z.number().int(),
        region_id: z.number().int(),
        starts_at: z.number().int().nullable(),
        ends_at: z.number().int().nullable(),
        active: z.boolean(),
      }),
    )
    .optional()
    .catch([])
    .default([]),
  /** Per team id: a comeback shield/boost in force, and whether it has no land. */
  team_states: z
    .record(
      z.string(),
      z.object({
        shield_until: z.number().int().nullable(),
        boost_until: z.number().int().nullable(),
        landless: z.boolean(),
        comebacks: z.number().int(),
      }),
    )
    .optional()
    .catch({})
    .default({}),
  teams: z.array(ConquestTeamSchema),
  battles: z.array(ConquestBattleSchema),
  window_start: z.number().int().nullable(),
  window_end: z.number().int().nullable(),
  now: z.number().int().nullable(),
  /** Present on a preset build's response only. */
  preset_summary: z
    .object({
      regions: z.number().int(),
      tiles: z.number().int(),
      edges: z.number().int().optional(),
      tasks_removed: z.number().int(),
      skipped: z.array(z.string()),
      troop_hours: z.number(),
    })
    .optional(),
});
export type ConquestMap = z.infer<typeof ConquestMapSchema>;

/** GET /events/{id}/conquest/battles — one page of the log, newest first. */
export const ConquestBattlesPageSchema = z.object({
  battles: z.array(ConquestBattleSchema),
  next_before: z.number().int().nullable(),
});
export type ConquestBattlesPage = z.infer<typeof ConquestBattlesPageSchema>;

/** GET /events/{id}/conquest/troops — troops raised per team and player
 * (web123a): what they did with them, and how many were wasted. */
const ConquestTroopCountsSchema = z.object({
  troops: z.number().int(),
  captures: z.number().int(),
  attacks: z.number().int(),
  reinforced: z.number().int(),
  wasted: z.number().int(),
});
export const ConquestTroopBoardSchema = z.object({
  teams: z.array(
    ConquestTroopCountsSchema.extend({ team_id: z.number().int(), name: z.string() }),
  ),
  players: z.array(
    ConquestTroopCountsSchema.extend({
      player_id: z.number().int(),
      name: z.string(),
      team_id: z.number().int(),
    }),
  ),
});
export type ConquestTroopBoard = z.infer<typeof ConquestTroopBoardSchema>;

/** GET /events/{id}/conquest/presets — the designer's preset panel. */
/** One tile the preset can build. `available` is false when this server
 * can't price it (unknown NPC, no kill rate, no known items). */
export const ConquestPresetTileSchema = z.object({
  key: z.string(),
  label: z.string(),
  available: z.boolean(),
  icon_item_id: z.number().int().nullable().optional(),
  icon_npc_id: z.number().int().nullable().optional(),
});
export type ConquestPresetTile = z.infer<typeof ConquestPresetTileSchema>;

export const ConquestPresetRegionSchema = z.object({
  key: z.string(),
  name: z.string(),
  color: z.string().nullable().optional(),
  /** A region of open water (The Seas): each tile is a patch of sea. */
  sea: z.boolean().default(false),
  tiles: z.array(ConquestPresetTileSchema),
});
export type ConquestPresetRegion = z.infer<typeof ConquestPresetRegionSchema>;

export const ConquestPresetOptionsSchema = z.object({
  presets: z.array(z.object({ key: z.string(), label: z.string() })),
  /** The preset's regions and tiles, for picking what the map holds. */
  regions: z.array(ConquestPresetRegionSchema).default([]),
  troop_hours_choices: z.array(z.number()),
  default_troop_hours: z.number(),
  /** For every available tile; `suggested_troop_hours_by_tiles[n]` is the
   * suggestion for a map of n tiles. */
  suggested_troop_hours: z.number(),
  suggested_troop_hours_by_tiles: z.array(z.number()).default([]),
  default_unique_troops: z.number().int(),
});
export type ConquestPresetOptions = z.infer<typeof ConquestPresetOptionsSchema>;

/** POST /events/{id}/conquest/preset. `regions` (default all) picks the
 * regions to build and `exclude_tiles` leaves tiles out of them. Anything
 * short of the whole preset redraws the board for that pick (~20 s): until
 * it's ready the API answers 202 with a {@link ConquestPresetPending}. */
export const ConquestPresetPendingSchema = z.object({
  status: z.enum(["generating", "queued"]),
  message: z.string().optional(),
});
export type ConquestPresetPending = z.infer<typeof ConquestPresetPendingSchema>;

export type ConquestPresetInput = {
  preset: string;
  troop_hours?: number;
  unique_troops?: number;
  regions?: string[];
  exclude_tiles?: string[];
  /** Split the event into phases (1-4): boss tiles alternate steady/hunt. */
  phases?: number;
};

/** PUT /events/{id}/conquest/map — the designer's save. Rules either reuse an
 * event task or create one (`new_task`, the task builder's payload). */
export type ConquestMapInput = {
  revision?: number;
  regions: {
    key: string;
    name: string;
    color?: string | null;
    bonus?: number;
    label_x?: number | null;
    label_y?: number | null;
    shape?: string | null;
    contested?: boolean;
  }[];
  tiles: {
    key: string;
    label: string;
    x: number;
    y: number;
    kind?: ConquestTileKind;
    value?: number;
    region_key?: string | null;
    icon_npc_id?: number | null;
    icon_item_id?: number | null;
    shape?: string | null;
    max_defense?: number | null;
    garrison?: number | null;
    home_team_id?: number | null;
    rules: {
      task_id?: number;
      new_task?: Record<string, unknown>;
      troops: number;
      once?: boolean;
      phase?: number;
    }[];
  }[];
  /** Tiles that border each other, as [tile key, tile key] (the fronts rule). */
  edges?: [string, string][];
  /** Hot zones: a region, when it goes hot (unix seconds) and for how long. */
  hotzones?: { region_key: string; starts_at: number; hours: number }[];
};

/** GET /events/{id}/loot-sweep/summary — the compact standings the Discord
 * board image renders (a leaderboard, NOT the full per-item matrix, which is
 * far too tall to screenshot for a game-wide sweep). */
export const LootSweepSummaryTeamSchema = z.object({
  team_id: z.number().int(),
  rank: z.number().int(),
  name: z.string(),
  color: z.string().nullable().optional(),
  score: z.number(),
  sets_completed: z.number().int(),
  top_sets: z.array(
    z.object({
      label: z.string().nullable(),
      npc_id: z.number().int().nullable().optional(),
      points: z.number(),
    }),
  ),
});
export const LootSweepSummarySchema = z.object({
  event_id: z.number().int(),
  event_name: z.string(),
  status: z.string(),
  sets_total: z.number().int(),
  teams: z.array(LootSweepSummaryTeamSchema),
});
export type LootSweepSummary = z.infer<typeof LootSweepSummarySchema>;

/** PUT /events/{id}/board — the designer's autosave payload. Exactly one of
 * difficulty / task_id / library_item_id per tile (or none = rest tile). */
export const BoardTileInputSchema = z.object({
  idx: z.number().int().nonnegative(),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  label: z.string().max(255).optional(),
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  task_id: z.number().int().nullable().optional(),
  library_item_id: z.number().int().nullable().optional(),
  tile_kind: BoardTileKindSchema.optional(),
  jump_to: z.number().int().nonnegative().nullable().optional(),
  jump_when: z.enum(BOARD_JUMP_TRIGGERS).nullable().optional(),
  jump_once: z.boolean().nullable().optional(),
});
export const BoardInputSchema = z.object({
  background_url: z.string().max(255).nullable().optional(),
  bg_width: z.number().int().nullable().optional(),
  bg_height: z.number().int().nullable().optional(),
  tiles: z.array(BoardTileInputSchema).max(512),
});
export type BoardInput = z.infer<typeof BoardInputSchema>;

/** What a player picks when USING an item (services/boardgame_effects.TARGETING).
 * Drives both the buy-time explanation and the use-time input. */
export const BOARDGAME_TARGETING = ["self", "team", "tile", "value"] as const;
export type BoardgameTargeting = (typeof BOARDGAME_TARGETING)[number];

/** Explanation fields every shop surface shares (buy list, bag, admin config).
 *
 * `description` is the superadmin's static catalog prose; `effect_summary` is
 * generated from the effect's RESOLVED behavior, so an event that re-tunes a
 * freeze to 3 turns stops advertising 2. Prefer the summary and treat the
 * description as flavour. */
const EffectExplanationFields = {
  description: z.string().nullable().optional(),
  effect_summary: z.string().nullable().optional(),
  targeting: z.enum(BOARDGAME_TARGETING).optional(),
  /** Sits on a board tile and interacts with movement (roadblock-likes). */
  tile_bound: z.boolean().optional(),
  /** The resolved behavior knobs behind the summary (turns, tiles, coins…). */
  behavior: z.record(z.string(), z.unknown()).optional(),
};

/** One purchasable power-up as offered by an event's shop (web45a). */
export const BoardShopItemSchema = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  ...EffectExplanationFields,
  icon_item_id: z.number().int().nullable().optional(),
  item_type: z.enum(["movement", "offensive", "defensive", "economy", "utility"]),
  effect: z.string(),
  cost_coins: z.number().int(),
  type_cooldown_turns: z.number().int(),
  stock: z.number().int().nullable().optional(),
  usable_now: z.boolean().default(true),
  /** Per-event purchase limits (web50a). All backward-compatible defaults so
   * older shop payloads still parse. */
  per_team_cap: z.number().int().nullable().optional(),
  // null when the shop is fetched without a team context (no purchases to count).
  bought_by_team: z.number().int().nullable().default(0),
  stock_per_refresh: z.number().int().nullable().optional(),
  enabled: z.boolean().optional(),
});
export type BoardShopItem = z.infer<typeof BoardShopItemSchema>;

export const BoardInventoryItemSchema = z.object({
  inventory_id: z.number().int(),
  shop_item_id: z.number().int(),
  key: z.string(),
  name: z.string(),
  ...EffectExplanationFields,
  icon_item_id: z.number().int().nullable().optional(),
  item_type: z.string(),
  effect: z.string(),
  status: z.enum(["owned", "used", "expired"]),
  acquired_turn: z.number().int(),
  used_turn: z.number().int().nullable().optional(),
  cooldown_ready: z.boolean(),
  cooldown_ready_turn: z.number().int().nullable().optional(),
  usable_now: z.boolean().default(true),
});
export type BoardInventoryItem = z.infer<typeof BoardInventoryItemSchema>;

export const BoardShopStateSchema = z.object({
  items: z.array(BoardShopItemSchema),
  team: z
    .object({
      team_id: z.number().int(),
      coins: z.number().int(),
      turns_completed: z.number().int(),
      inventory: z.array(BoardInventoryItemSchema),
    })
    .nullable()
    .optional(),
});
export type BoardShopState = z.infer<typeof BoardShopStateSchema>;

/** Superadmin catalog row (/admin/boardgame-shop). */
export const AdminShopItemSchema = BoardShopItemSchema.extend({
  effect_config: z.string().nullable().optional(),
  sort: z.number().int().default(0),
  active: z.boolean(),
}).omit({ stock: true, usable_now: true });
export type AdminShopItem = z.infer<typeof AdminShopItemSchema>;

/** One row of the per-event shop-config editor (web50a): the catalog item's
 * display fields plus this event's overrides. Blank/null override = fall back
 * to the catalog default (price), unlimited (stock) or uncapped (per-team). */
export const BoardShopConfigItemSchema = z.object({
  shop_item_id: z.number().int(),
  key: z.string(),
  name: z.string(),
  ...EffectExplanationFields,
  icon_item_id: z.number().int().nullable().optional(),
  item_type: z.string(),
  effect: z.string(),
  /** Turns before the team may use ANOTHER item of this item_type. */
  type_cooldown_turns: z.number().int().optional(),
  /** Catalog default price — shown as the price input's placeholder. */
  default_cost_coins: z.number().int(),
  enabled: z.boolean().default(true),
  price_override: z.number().int().nullable().optional(),
  stock_per_refresh: z.number().int().nullable().optional(),
  per_team_cap: z.number().int().nullable().optional(),
});
export type BoardShopConfigItem = z.infer<typeof BoardShopConfigItemSchema>;

/** GET /events/{id}/board/shop/config — the refresh cadence (mirrored from
 * settings.shop) plus a row per active catalog item. */
export const BoardShopConfigSchema = z.object({
  refresh_mode: z.enum(["none", "turns", "hours", "days"]).default("none"),
  refresh_interval: z.number().int().default(0),
  /** Time modes only: jitter each restock to a random moment in 50–150% of the
   * interval so players can't time it (web61a). */
  refresh_random: z.boolean().default(false),
  items: z.array(BoardShopConfigItemSchema),
});
export type BoardShopConfig = z.infer<typeof BoardShopConfigSchema>;

/** PUT /events/{id}/board/shop/config body — per-item overrides only. */
export const BoardShopConfigInputSchema = z.object({
  items: z.array(
    z.object({
      shop_item_id: z.number().int(),
      enabled: z.boolean().optional(),
      price_override: z.number().int().nullable().optional(),
      stock_per_refresh: z.number().int().nullable().optional(),
      per_team_cap: z.number().int().nullable().optional(),
    }),
  ),
});
export type BoardShopConfigInput = z.infer<typeof BoardShopConfigInputSchema>;

export const BoardRollResultSchema = z.object({
  dice: z.array(z.number().int()),
  from: z.number().int(),
  to: z.number().int(),
  turn: z.number().int(),
  won: z.boolean(),
  /** An active freeze zeroed this roll's movement (P3). */
  frozen: z.boolean().optional(),
  /** Movement stopped short on a rival's trap (P3). */
  roadblock: z
    .object({ tile_idx: z.number().int(), placed_by_team_id: z.number().int() })
    .optional(),
  task_id: z.number().int().optional(),
  task_label: z.string().optional(),
  task_difficulty: z.string().nullable().optional(),
  /** A chute or ladder the landing triggered (2026-09). */
  jump: z
    .object({
      kind: z.enum(["ladder", "chute"]),
      from: z.number().int(),
      to: z.number().int(),
    })
    .nullable()
    .optional(),
  /** Landed on a once-per-team link the team had already used: it stayed. */
  spent_link: z
    .object({
      kind: z.enum(["ladder", "chute"]),
      from: z.number().int(),
      to: z.number().int(),
    })
    .nullable()
    .optional(),
  /** The move stopped short on a required tile the team hasn't cleared. */
  required_stop: z
    .object({ tile_idx: z.number().int(), short_by: z.number().int().optional() })
    .nullable()
    .optional(),
  /** The exact-finish rule caught an overshooting roll. */
  overshoot: z
    .object({
      mode: z.enum(["stay", "bounce"]),
      by: z.number().int(),
      to: z.number().int().optional(),
    })
    .nullable()
    .optional(),
  /** Reached a finish tile that carries a task — complete it to win. */
  finish_task: z.boolean().optional(),
});
export type BoardRollResult = z.infer<typeof BoardRollResultSchema>;

/** POST /events/{id}/board/teams/{team_id}/position (admin placement). */
export const BoardTeamMoveResultSchema = z.object({
  team_id: z.number().int(),
  team_name: z.string().nullable().optional(),
  from: z.number().int(),
  to: z.number().int(),
  won: z.boolean().default(false),
  jump: z
    .object({ kind: z.string(), from: z.number().int(), to: z.number().int() })
    .nullable()
    .optional(),
  task_label: z.string().nullable().optional(),
  finish_task: z.boolean().optional(),
});
export type BoardTeamMoveResult = z.infer<typeof BoardTeamMoveResultSchema>;

export const EVENT_STATUS = ["draft", "active", "past"] as const;

/* --- Recurring activation schedules (web82a) ------------------------------
 * An event may score only inside repeating windows ("every weekend, for a
 * month — one event, one winner") instead of continuously. The RULE is always
 * authored against the UTC clock (OSRS game time) so international rosters and
 * DST can never make it ambiguous; only the *display* is converted to the
 * viewer's timezone. Between windows the event stays active — pages, channels
 * and standings stay up — but submissions credit nothing.
 *
 * `dow` is 0 = Monday … 6 = Sunday (Python `weekday()` numbering — NOT JS
 * `getDay()`, which starts on Sunday). Board-game events cannot carry a
 * schedule: their turn timers keep running between windows.
 */
export const EVENT_SCHEDULE_RULE_TYPES = ["weekly", "daily", "custom"] as const;
export type EventScheduleRuleType = (typeof EVENT_SCHEDULE_RULE_TYPES)[number];

/** Nth occurrence of each calendar month a weekly rule may be pinned to;
 * -1 is "the last one". Mutually exclusive with `interval_weeks` > 1. */
export const EVENT_SCHEDULE_MONTH_ORDINALS = [1, 2, 3, 4, -1] as const;
export type EventScheduleMonthOrdinal = (typeof EVENT_SCHEDULE_MONTH_ORDINALS)[number];

/** Backend ceilings, mirrored so the builder can refuse before the round trip
 * (services/event_schedule.py). */
export const EVENT_SCHEDULE_LIMITS = {
  weeklyWindows: 7,
  customWindows: 120,
  intervalWeeks: 8,
  materializedWindows: 600,
} as const;

const ScheduleClockSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour HH:MM time.");

/** One weekly day/time span — e.g. Sat 00:00 → Mon 00:00 is a full weekend.
 * An end at/before the start rolls forward a day (the span crosses midnight). */
export const EventScheduleWeeklyWindowSchema = z.object({
  start_dow: z.number().int().min(0).max(6),
  start_time: ScheduleClockSchema,
  end_dow: z.number().int().min(0).max(6),
  end_time: ScheduleClockSchema,
});
export type EventScheduleWeeklyWindow = z.infer<typeof EventScheduleWeeklyWindowSchema>;

/** One hand-entered window (unix SECONDS) — the `custom` escape hatch. */
export const EventScheduleCustomWindowSchema = z.object({
  start: z.number().int(),
  end: z.number().int(),
});
export type EventScheduleCustomWindow = z.infer<typeof EventScheduleCustomWindowSchema>;

export const EventScheduleRuleSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("weekly"),
    windows: z
      .array(EventScheduleWeeklyWindowSchema)
      .min(1)
      .max(EVENT_SCHEDULE_LIMITS.weeklyWindows),
    /** 1 (the default) = every week, 2 = every other week. */
    interval_weeks: z.number().int().min(1).max(EVENT_SCHEDULE_LIMITS.intervalWeeks).optional(),
    /** Only the Nth occurrence of each month; the API rejects it alongside an
     * `interval_weeks` above 1. */
    month_ordinal: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)])
      .nullable()
      .optional(),
  }),
  z.object({
    type: z.literal("daily"),
    start_time: ScheduleClockSchema,
    end_time: ScheduleClockSchema,
  }),
  z.object({
    type: z.literal("custom"),
    windows: z
      .array(EventScheduleCustomWindowSchema)
      .min(1)
      .max(EVENT_SCHEDULE_LIMITS.customWindows),
  }),
]);
export type EventScheduleRule = z.infer<typeof EventScheduleRuleSchema>;

/** The `schedule` key on POST /events and PATCH /events/{id}. `null` (or an
 * omitted key on create) means a continuous event; on PATCH an explicit null
 * clears an existing schedule, an absent key leaves it alone. */
export const EventScheduleInputSchema = z.object({
  /** Only the UTC clock is accepted (game time). */
  tz: z.literal("UTC").default("UTC"),
  rule: EventScheduleRuleSchema,
});
export type EventScheduleInput = z.infer<typeof EventScheduleInputSchema>;

/** One materialized [start, end) scoring window (unix seconds). */
export const EventScheduleWindowSchema = z.object({
  starts_at: z.number().int(),
  ends_at: z.number().int(),
});
export type EventScheduleWindow = z.infer<typeof EventScheduleWindowSchema>;

/** Event-detail `schedule`: the stored rule plus the windows the backend
 * actually scores against. The compiled windows are the authority — the client
 * only mirrors the rules to preview an unsaved edit. */
export const EventScheduleStateSchema = z.object({
  /** Null when a stored rule can't be read: the backend degrades such an event
   * to continuous scoring, so never fail the whole payload over it. */
  rule: EventScheduleRuleSchema.nullable().catch(null),
  tz: z.string().default("UTC"),
  summary: z.string().nullable().optional(),
  window_count: z.number().int().default(0),
  windows: z.array(EventScheduleWindowSchema).default([]),
  /** Server-side answer at request time — cached pages re-derive from
   * `windows` after hydration rather than trusting a stale boolean. */
  scoring_open: z.boolean().default(false),
  current_window: EventScheduleWindowSchema.nullable().optional(),
  next_window: EventScheduleWindowSchema.nullable().optional(),
});
export type EventScheduleState = z.infer<typeof EventScheduleStateSchema>;

/** web187a: an event's tasks split into named tabs (Easy / Medium / Hard, or
 * "Raids", "Bonus"…). Kept while switched off, so the names survive. */
export const EventTaskTabSchema = z.object({ key: z.string(), label: z.string() });
export type EventTaskTab = z.infer<typeof EventTaskTabSchema>;
export const EventTaskTabsSchema = z.object({
  enabled: z.boolean().default(false),
  tabs: z.array(EventTaskTabSchema).default([]),
});
export type EventTaskTabs = z.infer<typeof EventTaskTabsSchema>;
export const EVENT_TASK_TAB_LIMITS = { maxTabs: 12, labelMax: 40 } as const;
/** PATCH /events/{id} `task_tabs`: either key alone; tabs without a key get one
 * from their label server-side, and a sent key keeps tasks through a rename. */
export const EventTaskTabsPatchSchema = z.object({
  enabled: z.boolean().optional(),
  tabs: z
    .array(z.object({ key: z.string().max(24).optional(), label: z.string().trim().min(1).max(40) }))
    .max(12)
    .optional(),
});
export type EventTaskTabsPatch = z.infer<typeof EventTaskTabsPatchSchema>;

export const EventSummarySchema = z.object({
  id: z.number().int(),
  group_id: z.number().int().nullable(),
  name: z.string(),
  // Backend serializes an empty description as null (not omitted), so accept
  // both null and undefined here — a plain .optional() rejects null and made
  // the whole list parse throw once any event lacked a description.
  description: z.string().nullable().optional(),
  /** 5:2 picture above the event page, also the Discord event's cover. */
  banner_url: z.string().nullable().optional(),
  status: z.enum(EVENT_STATUS),
  /** "private" hides the event from the public site/lists — only
   * participating-group members + event admins see it. Defaulted for payloads
   * predating the visibility column. */
  visibility: z.enum(EVENT_VISIBILITIES).default("public"),
  starts_at: z.number().int().nullable(),
  ends_at: z.number().int().nullable(),
  has_bingo: z.boolean().default(false),
  /** clan_vs_clan events keep `group_id` = the HOST clan; opponents live in
   * the participants roster (GET /events/{id}/participants). */
  mode: z.enum(EVENT_MODES).default("standard"),
  /** Game format (web43a). Defaulted for payloads predating the kind column,
   * and caught for a kind newer than this build (web120a): one unknown kind
   * must not fail every event list it appears in. */
  kind: z.enum(EVENT_KINDS).catch("standard"),
  formation_mode: z.enum(EVENT_FORMATION_MODES).default("admin_assign"),
  /** web187a: task tabs; absent on older payloads (= off). */
  task_tabs: EventTaskTabsSchema.catch({ enabled: false, tabs: [] }).optional(),
  /** Event-level force: all completions queue for admin review. */
  requires_confirmation: z.boolean().default(false),
  submission_policy: z.enum(EVENT_SUBMISSION_POLICIES).default("all"),
  board_size: z.number().int().default(5),
  bonus_line_points: z.number().int().default(0),
  bonus_blackout_points: z.number().int().default(0),
  /** Team-leadership knobs (web48a); defaulted for pre-web48a payloads. */
  leadership: z
    .object({
      enabled: z.boolean().default(false),
      co_leaders: z.boolean().default(false),
      selection: z.enum(["admin", "election"]).default("admin"),
    })
    .default({ enabled: false, co_leaders: false, selection: "admin" }),
  /** clan_vs_clan: each accepted clan runs its own Discord config (web48a). */
  per_group_discord: z.boolean().default(false),
  /** Live edits (web68a): opt-in toggle that keeps the bingo board editable
   * after activation. Flippable at any status via PATCH; audited. Defaulted
   * for payloads predating the column. */
  allow_live_edits: z.boolean().default(false),
  /** EHE visibility (web74a): whether a player's Efficient Hours towards Event
   * shows on the public team/player surfaces, or stays in the managers' effort
   * report. When "admins" and the viewer isn't one, the API omits the effort
   * fields entirely rather than sending zeroes. */
  effort_visibility: z.enum(EVENT_EFFORT_VISIBILITIES).default("public"),
  /** Board/task visibility (web112a): the setting itself, so the manager form
   * can render it. When "admins" and the viewer isn't one, the detail payload
   * omits `tasks`, `bingo` and `progress` entirely and sets `tasks_hidden`. */
  hide_until_start: z.boolean().default(false),
  tasks_visibility: z.enum(EVENT_TASKS_VISIBILITIES).default("public"),
  /** Late sign-ups (web70a): OFF (the default) means self sign-ups close the
   * moment the event begins — the Discord prompt drops its button and the
   * join panel stops offering to enter. ON keeps them open to the end. */
  allow_late_signups: z.boolean().default(false),
  /** Clan roster sync (web152a): while on, the roster follows the clan —
   * current members are entered automatically and anyone who leaves the clan
   * is taken out (checked about once a minute). */
  roster_clan_sync: z.boolean().default(false),
  /** Clan-chat team tags (web152a): whether the RuneLite plugin badges
   * teammates in clan chat. Off suits free-for-all events. */
  team_chat_tags: z.boolean().default(true),
  /** Partial points (web156a): when the event ends, an unfinished "points
   * from a list" task pays the share of its task points matching the share of
   * the points goal reached (rounded down). Off = unfinished tasks score 0. */
  partial_points: z.boolean().default(false),
  /** web169a: while the event runs, the partial points each team would be
   * paid now are added to its standings score ("folded") or shown beside it
   * ("separate"). */
  partial_points_display: z.enum(EVENT_PARTIAL_DISPLAYS).default("folded"),
  /** Derived: is the sign-up window open right now? Prefer this over
   * re-deriving from status/allow_late_signups — the API is the authority
   * and it refuses joins on the same answer. */
  signups_open: z.boolean().default(true),
  /** Derived: when the window shuts — the start, or the end when late
   * sign-ups are allowed. Null when unscheduled (closes at activation). */
  signups_close_at: z.number().int().nullable().optional(),
  /** Recurring schedule (web82a): whether scoring runs in repeating windows,
   * plus the one-line rule summary ("Weekly: Sat 00:00 → Mon 00:00 UTC, every
   * other week"). The window list and open/paused state cost a query, so they
   * ride on the detail payload only (`schedule`). */
  has_schedule: z.boolean().default(false),
  schedule_summary: z.string().nullable().optional(),
  /** Staff-hosted clan-vs-clan (web119a): a clan_vs_clan event with no host
   * group, run by DropTracker staff. Each accepted clan fields one team of
   * `clan_roster_min`..`clan_roster_max` players (null = no limit), picked by
   * its own leaders from its sign-ups. */
  staff_hosted: z.boolean().optional(),
  clan_roster_min: z.number().int().nullable().optional(),
  clan_roster_max: z.number().int().nullable().optional(),
  /** Clan leaders can't change their roster once the event is live. */
  clan_roster_locked_at_start: z.boolean().optional(),
  /** List-card context (GET /events only): the owning group's name and the
   * event's team / player counts. Absent on single-event reads. */
  group_name: z.string().nullable().optional(),
  team_count: z.number().int().optional(),
  player_count: z.number().int().optional(),
  activated_at: z.number().int().nullable().optional(),
  ended_at: z.number().int().nullable().optional(),
});
export type EventSummary = z.infer<typeof EventSummarySchema>;

/** The signed-in viewer's stake in an event (Task 16). */
export const EventViewerSchema = z.object({
  /** Ids of the viewer's linked players already on a team in this event. */
  player_ids_on_event: z.array(z.number().int()).default([]),
  /** Team of the viewer's first joined player, if any. */
  team_id: z.number().int().nullable().optional(),
  /** Viewer's players in the sign-up pool but not yet placed (signup_pool). */
  signed_up_player_ids: z.array(z.number().int()).default([]),
  /** Leadership role any of the viewer's players holds on their team
   * (web48a) — gates board roll/shop buttons client-side. */
  team_role: z.enum(EVENT_TEAM_ROLES).nullable().optional(),
  /** Staff-hosted events (web119a): the clans the viewer runs their side of
   * the event for (roster, leaders, Discord). Empty elsewhere. */
  managed_clan_ids: z.array(z.number().int()).optional(),
});
export type EventViewer = z.infer<typeof EventViewerSchema>;

/** Per-(task, team) rollup driven by the completion engine. */
export const EventProgressSchema = z.object({
  task_id: z.number().int(),
  team_id: z.number().int(),
  /** loot_sweep running point totals are 2-decimal values. */
  progress: z.number().default(0),
  completed: z.boolean().default(false),
  completed_at: z.number().int().nullable().optional(),
  /** Team-aware completion threshold (whole_team pb tasks scale to the
   * roster; counted pb goals carry their times/players need). Absent on
   * older payloads — the client falls back to its pure threshold mirror. */
  target: z.number().int().optional(),
  /** Pending-review overlay (web53a): how many ledger rows await manual
   * review, and whether confirming them all would finish the task. Absent
   * when nothing is pending (the common case). */
  pending: z.number().int().optional(),
  pending_complete: z.boolean().optional(),
  /** Repeatable tasks only (config.repeatable): laps finished so far.
   * `progress` stays the running total; `completed` means the cap
   * (config.max_completions) was reached, so it never sets with no limit. */
  completions: z.number().int().optional(),
});
export type EventProgress = z.infer<typeof EventProgressSchema>;

export const EventDetailSchema = EventSummarySchema.extend({
  tasks: z.array(EventTaskSchema).default([]),
  /** True when the organisers keep the tasks to themselves (web112a) and the
   * viewer isn't one: `tasks` is empty, `bingo` null and `progress` absent by
   * omission, not because the event has none. Pages show why instead of an
   * empty board, and skip the board/loot-sweep reads that would be refused. */
  tasks_hidden: z.boolean().default(false),
  teams: z.array(EventTeamSchema).default([]),
  /** Per-team per-task rollups — powers 35/50-style public progress bars.
   * Absent on payloads from before the participant-UI pass. */
  progress: z.array(EventProgressSchema).optional(),
  bingo: BingoBoardSchema.nullable().optional(),
  /** Present (possibly null) for signed-in requesters; null when signed out. */
  viewer: EventViewerSchema.nullable().optional(),
  /** True when self-join requires a join code (the code itself never appears
   * on public reads). */
  join_requires_code: z.boolean().default(false),
  /** Whether the requester administers this event (group owner/admin or
   * superadmin) — drives review affordances in the Activity. Absent on
   * payloads from before the Activity review pass. */
  can_manage: z.boolean().optional(),
  /** Admin-only: present only when the requester administers the event. */
  join_code: z.string().nullable().optional(),
  discord_guild_id: z.string().nullable().optional(),
  /** Prize pot headline (web52a) — rides the event-detail SSE refresh so the
   * standings banner updates live. Full contributor list is GET
   * /events/{id}/pot. Absent on payloads from before the pot feature. */
  prize_pot: EventPrizePotSummarySchema.optional(),
  /** Recurring schedule (web82a) — null for a continuous event, absent on
   * payloads predating the feature. */
  schedule: EventScheduleStateSchema.nullable().optional(),
  /** SOTW/BOTW (web105a): the competition config + WOM linkage state.
   * Present only on competition-kind events; standings live on
   * GET /events/{id}/competition. */
  competition: EventCompetitionSchema.nullable().optional(),
});
export type EventDetail = z.infer<typeof EventDetailSchema>;

/** One reason an event can't activate yet. `target` names the manager section
 * to fix it in (teams / board / tasks / dates) so the UI can link there. */
export const EventReadinessBlockerSchema = z.object({
  code: z.string(),
  message: z.string(),
  /** Manager section to fix it in: teams / board / tasks / dates. */
  target: z.string(),
});
export type EventReadinessBlocker = z.infer<typeof EventReadinessBlockerSchema>;

/** GET /events/{id}/readiness — pre-flight of the activation checks. */
export const EventReadinessSchema = z.object({
  status: z.string(),
  ready: z.boolean(),
  blockers: z.array(EventReadinessBlockerSchema),
  /** Heads-ups that don't stop the start (web119a: a staff-hosted clan whose
   * roster is under the minimum will be left out). */
  warnings: z
    .array(EventReadinessBlockerSchema.extend({ group_id: z.number().int().optional() }))
    .optional(),
  starts_at: z.number().int().nullable().optional(),
  auto_start: z.boolean().default(false),
  already_active: z.boolean().default(false),
});
export type EventReadiness = z.infer<typeof EventReadinessSchema>;

/** An item credited toward event tasks (per player or per team). `item_id`
 * resolves the icon (`/img/itemdb/{id}.png` via `<ItemDbIcon>`); null when the
 * name didn't resolve (non-drop credits carry no item). Declared ahead of the
 * team payloads so both the team and player surfaces share it. */
export const EventPlayerItemSchema = z.object({
  name: z.string(),
  item_id: z.number().int().nullable(),
  quantity: z.number().int().default(0),
  drops: z.number().int().default(0),
});
export type EventPlayerItem = z.infer<typeof EventPlayerItemSchema>;

/** GET /events/{id}/teams/{teamId} — public team page payload. */
export const EventTeamTaskSchema = EventTaskSchema.extend({
  progress: z.number().default(0),
  completed: z.boolean().default(false),
  completed_at: z.number().int().nullable().optional(),
  /** Repeatable tasks only: laps finished (see EventProgressSchema). */
  completions: z.number().int().optional(),
});
export type EventTeamTask = z.infer<typeof EventTeamTaskSchema>;

/** The newest thing a roster member did — the applied ledger row that most
 * recently credited them, shaped for the roster's "last contribution" line. */
export const EventMemberLastContributionSchema = z.object({
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  task_type: z.string().nullable().optional(),
  quantity: z.number().int().default(1),
  source_type: z.string().nullable().optional(),
  /** Item name this row credited (item tasks), e.g. "Bones" on a collect-all. */
  matched_target: z.string().nullable().optional(),
  /** Organizer's reason on a manual award. */
  note: z.string().nullable().optional(),
  created_at: z.number().int().nullable(),
});
export type EventMemberLastContribution = z.infer<typeof EventMemberLastContributionSchema>;

/** One task a roster member has pushed forward, with the contributions they
 * made toward it. `contributions` is already folded by task type — a metric
 * task (xp/kc/GP) counts once no matter how many progress updates it took. */
export const EventMemberTaskSchema = z.object({
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  task_type: z.string().nullable().optional(),
  contributions: z.number().int().default(0),
  quantity: z.number().int().default(0),
});
export type EventMemberTask = z.infer<typeof EventMemberTaskSchema>;

/** One boss a player put kills into during an event, whether or not anything
 * dropped. `ehb_hours` is 0 when nobody publishes OR derives a rate for that
 * boss — real activity we can't price, not zero activity. `estimated` means
 * the hours were priced with a DropTracker-derived rate because WOM publishes
 * none (render with a tilde). `frozen` means every task this boss fed is
 * complete, so it stopped counting. */
export const EventEffortBossSchema = z.object({
  npc_id: z.number().int().nullable(),
  name: z.string().nullable(),
  metric: z.string().nullable(),
  kills: z.number().int().default(0),
  ehb_hours: z.number().default(0),
  estimated: z.boolean().default(false),
  frozen: z.boolean().default(false),
  /** Clue tiers only (null everywhere else): scrolls the player was DEALT
   * inside the event window. A casket can be banked from before the event, so
   * `kills` (caskets opened) alone measures nothing — see
   * services/event_effort.CLUE_TIERS. */
  rolled: z.number().int().nullable().default(null),
  /** Clue tiers only: `min(rolled, kills)`, the openings actually priced.
   * Non-null is what marks a row as a clue tier on the client. */
  paired: z.number().int().nullable().default(null),
});
export type EventEffortBoss = z.infer<typeof EventEffortBossSchema>;

/** XP one player gained toward an event's skill tasks (suggestion #321).
 * `hours` is what counted toward EHE and `full_hours` what the XP is worth on
 * its own: combat XP only counts beyond the time already counted for kills.
 * `frozen` means every task on this skill is complete. */
export const EventEffortSkillSchema = z.object({
  skill: z.string(),
  xp: z.number().int().default(0),
  hours: z.number().default(0),
  full_hours: z.number().default(0),
  frozen: z.boolean().default(false),
  last_at: z.number().int().nullable().optional(),
});
export type EventEffortSkill = z.infer<typeof EventEffortSkillSchema>;

/** Bingo EHB: effort a player put into an event's relevant bosses, credited or
 * not. Absent (undefined) when they have no recorded effort — the surfaces
 * render that the same as zero. */
export const EventEffortSchema = z.object({
  /** Efficient hours spent on this event's tasks: kills at the bosses they
   * care about, plus XP for its skill tasks (`skill_hours`). */
  ehb_hours: z.number().default(0),
  /** The part of `ehb_hours` that came from XP. Absent on an older API. */
  skill_hours: z.number().optional(),
  skills: z.array(EventEffortSkillSchema).optional(),
  /** The portion of `ehb_hours` priced with DropTracker-derived rates rather
   * than WOM's published ones (a subset, not an addition) — >0 means the
   * figure should be labelled an estimate ("~12h"). */
  ehb_estimated_hours: z.number().default(0),
  kills: z.number().int().default(0),
  bosses: z.array(EventEffortBossSchema).default([]),
  /** Total distinct bosses, which can exceed the capped `bosses` preview. */
  boss_count: z.number().int().default(0),
  /** Unix seconds of their most recent relevant kill or XP (null = never). */
  last_at: z.number().int().nullable().optional(),
  /** How many of their bosses have frozen (their tasks are all done). */
  frozen: z.number().int().default(0),
  /** False when the WOM rate table could not be read, in which case every
   * WOM-priced boss scored 0 and `ehb_hours` is an undercount rather than a
   * measurement — show "unavailable", never a confident number. Defaults true
   * so an older API (which omits it) keeps rendering normally. */
  rates_known: z.boolean().default(true),
});
export type EventEffort = z.infer<typeof EventEffortSchema>;

/** Roster entry + contribution rollup from the applied ledger. */
export const EventTeamMemberStatsSchema = EventMemberSchema.extend({
  /** Contributions, NOT raw ledger rows: repeated progress updates on one
   * metric task (xp / kills / GP) fold into a single contribution, while each
   * separately-acquired item stays its own. */
  completions: z.number().int().default(0),
  quantity: z.number().int().default(0),
  /** How many distinct tasks this member has moved forward. */
  tasks_contributed: z.number().int().default(0),
  /** Contribution points: sum of (task points × net share) over completed tasks. */
  points: z.number().default(0),
  /** Total tracked loot over the event window — ALL sources, not just
   * task-credited drops (hourly-rollup granularity). */
  loot_gp: MoneySchema.optional(),
  /** Newest applied ledger row for this member (null before they score). */
  last_contribution: EventMemberLastContributionSchema.nullable().optional(),
  /** Bingo EHB — the work that credited nothing. */
  effort: EventEffortSchema.nullable().optional(),
  /** Items this member personally pulled toward tasks (capped preview). */
  items: z.array(EventPlayerItemSchema).default([]),
  /** Per-task breakdown of their contributions (capped preview). */
  tasks: z.array(EventMemberTaskSchema).default([]),
});
export type EventTeamMemberStats = z.infer<typeof EventTeamMemberStatsSchema>;

/** One applied ledger row, public-safe (no proof URLs; `note` only ever
 * carries the organizer's manual-award reason — auto rows have none). This is
 * the raw live feed; the readable submission log with screenshots is
 * `EventTeamContributions` below, served by its own paginated endpoint. */
export const EventTeamActivitySchema = z.object({
  id: z.number().int(),
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable().optional(),
  quantity: z.number().int().default(1),
  source_type: z.string().nullable().optional(),
  /** Item name this row credited (item tasks), e.g. "Bones" on a collect-all. */
  matched_target: z.string().nullable().optional(),
  /** Organizer's reason on a manual award. */
  note: z.string().nullable().optional(),
  created_at: z.number().int().nullable(),
});
export type EventTeamActivity = z.infer<typeof EventTeamActivitySchema>;

/** One line of a team's submission log (t62).
 *
 * Carries `proof_url` **on purpose**: this is the same applied ledger row the
 * public completion history already publishes proof for, under the same
 * visibility rule (public tasks only; a hidden player reads as "Hidden
 * player" unless the viewer is an event admin).
 *
 * `collapsed` marks a rolled-up line: the progress ticks a metric task mints
 * per drop/kill are folded into one entry per (player, task), with `quantity`
 * summed, `created_at` the newest tick, `collapsed_since` the oldest, and no
 * item name or proof (a run spans many). */
export const EventTeamContributionSchema = z.object({
  completion_id: z.number().int(),
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  task_type: z.string().nullable().optional(),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable().optional(),
  /** The player opted out of public attribution and is masked. */
  hidden: z.boolean().default(false),
  /** Item name this row credited, e.g. "Twisted bow". */
  matched_target: z.string().nullable().optional(),
  /** Resolved id for `matched_target`'s icon; null when unknown. */
  item_id: z.number().int().nullable().optional(),
  quantity: z.number().int().default(1),
  /** What this row scored (0 on a progress line). */
  points: z.number().default(0),
  source_type: z.string().nullable().optional(),
  /** Organizer's reason on a manual award. */
  note: z.string().nullable().optional(),
  proof_url: z.string().nullable().optional(),
  created_at: z.number().int().nullable(),
  collapsed: z.number().int().optional(),
  collapsed_since: z.number().int().nullable().optional(),
});
export type EventTeamContribution = z.infer<typeof EventTeamContributionSchema>;

/** GET /events/{id}/teams/{teamId}/contributions — one team's paginated
 * submission log, newest-first. */
export const EventTeamContributionsSchema = z.object({
  event_id: z.number().int(),
  team_id: z.number().int(),
  team_name: z.string().nullable().optional(),
  is_admin: z.boolean().default(false),
  entries: z.array(EventTeamContributionSchema).default([]),
  meta: z.object({
    page: z.number().int(),
    limit: z.number().int(),
    total: z.number().int(),
    /** Raw metric ticks the fold swallowed — the "N progress updates" note. */
    folded_updates: z.number().int().default(0),
    /** The team's ledger is longer than the log's cap; the full timeline
     * lives in the event's completion history. */
    truncated: z.boolean().default(false),
  }),
});
export type EventTeamContributions = z.infer<typeof EventTeamContributionsSchema>;

export const EventTeamDetailSchema = z.object({
  event: EventSummarySchema,
  team: z.object({
    id: z.number().int(),
    name: z.string(),
    score: z.number().default(0),
    ...PartialScoreShape,
    group_id: z.number().int().nullable().optional(),
    /** Admin-assigned accent color ("#rrggbb"); null = palette default. */
    color: z.string().nullable().optional(),
    rank: z.number().int(),
    team_count: z.number().int(),
    member_count: z.number().int().default(0),
    /** Board-game coin wallet (0 for other kinds). */
    coins: z.number().int().default(0),
    /** Roster total tracked loot over the event window (all sources). */
    loot_gp: MoneySchema.optional(),
    /** The team's generated event lootboard image (hourly; public events
     * only). Absent/null until the first render. `url` is cache-busted. */
    lootboard: z
      .object({ url: z.string(), updated_at: z.number().int() })
      .nullable()
      .optional(),
    /** Roster total EHE — the team's summed effort hours. */
    ehb_hours: z.number().optional(),
    /** Derived-rate portion of `ehb_hours` — >0 marks it as an estimate. */
    ehb_estimated_hours: z.number().optional(),
  }),
  members: z.array(EventTeamMemberStatsSchema).default([]),
  /** Everything the team pulled to earn points (applied ledger, capped). */
  items: z.array(EventPlayerItemSchema).default([]),
  tasks: z.array(EventTeamTaskSchema).default([]),
  /** Tasks withheld from this viewer (web112a) — `tasks` is empty and the
   * activity rows carry no task names by omission, not for lack of any. */
  tasks_hidden: z.boolean().default(false),
  activity: z.array(EventTeamActivitySchema).default([]),
  /** Signed-in roster context (web48a): the viewer's player on THIS team,
   * their leadership role, their live election vote, and admin standing. */
  viewer: z
    .object({
      player_id: z.number().int().nullable(),
      role: z.enum(EVENT_TEAM_ROLES).nullable().optional(),
      vote: z.number().int().nullable().optional(),
      is_admin: z.boolean().default(false),
    })
    .nullable()
    .optional(),
});
export type EventTeamDetail = z.infer<typeof EventTeamDetailSchema>;

/** One team on the GET /events/{id}/teams standings rollup (Teams tab):
 * rank/score plus tasks-done, prize-pot share, event-window loot GP, the top
 * items its members pulled to earn points, and its top contributors. */
export const EventTeamsRowSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  score: z.number().default(0),
  ...PartialScoreShape,
  rank: z.number().int(),
  group_id: z.number().int().nullable().optional(),
  color: z.string().nullable().optional(),
  /** Board-game coin wallet (0 for other kinds). */
  coins: z.number().int().default(0),
  piece_item_id: z.number().int().nullable().optional(),
  member_count: z.number().int().default(0),
  tasks_done: z.number().int().default(0),
  /** Roster total tracked loot over the event window (all sources). */
  loot_gp: MoneySchema.optional(),
  /** Roster total EHE — the team's summed effort hours. */
  ehb_hours: z.number().optional(),
  /** Derived-rate portion of `ehb_hours` — >0 marks it as an estimate. */
  ehb_estimated_hours: z.number().optional(),
  pot_total: MoneySchema.optional(),
  /** Top task-credited items (icon strip; full list on the team detail). */
  items: z.array(EventPlayerItemSchema).default([]),
  /** Top contributors by split points; player_id null = privacy-masked. */
  top_contributors: z
    .array(
      z.object({
        player_id: z.number().int().nullable(),
        player_name: z.string(),
        points: z.number().default(0),
      }),
    )
    .default([]),
});
export type EventTeamsRow = z.infer<typeof EventTeamsRowSchema>;

/** GET /events/{id}/teams — self-sufficient Teams-tab payload. */
export const EventTeamsResponseSchema = z.object({
  event: EventSummarySchema,
  teams: z.array(EventTeamsRowSchema).default([]),
  totals: z.object({
    teams: z.number().int().default(0),
    players: z.number().int().default(0),
    tasks: z.number().int().default(0),
    loot_gp: MoneySchema.optional(),
  }),
});
export type EventTeamsResponse = z.infer<typeof EventTeamsResponseSchema>;

/* -------------------------------------------------------------------------- */
/* Event-wide player contribution — GET /events/{id}/players[/{playerId}]      */
/* Per-player rollup aggregated ACROSS teams: split points, completions, the   */
/* items they pulled (with icon ids), and per-task contribution.               */
/* (EventPlayerItemSchema is declared above the team payloads, which share it.)*/
/* -------------------------------------------------------------------------- */

/** One row of the event-wide contribution leaderboard. `player_id` is null for
 * a privacy-opted-out contributor (masked to "Hidden player", not linkable). */
export const EventPlayerRowSchema = z.object({
  player_id: z.number().int().nullable(),
  player_name: z.string(),
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
  team_color: z.string().nullable().optional(),
  role: z.enum(EVENT_TEAM_ROLES).nullable().optional(),
  points: z.number().default(0),
  completions: z.number().int().default(0),
  quantity: z.number().int().default(0),
  tasks_contributed: z.number().int().default(0),
  /** Total tracked loot over the event window — ALL sources, not just
   * task-credited drops (hourly-rollup granularity). */
  loot_gp: MoneySchema.optional(),
  /** Top contributed items (icon strip); full list is on the detail endpoint. */
  items: z.array(EventPlayerItemSchema).default([]),
  /** Bingo EHB — the work that credited nothing. */
  effort: EventEffortSchema.nullable().optional(),
});
export type EventPlayerRow = z.infer<typeof EventPlayerRowSchema>;

export const EventPlayersResponseSchema = z.object({
  event: EventSummarySchema,
  players: z.array(EventPlayerRowSchema).default([]),
  totals: z.object({
    contributors: z.number().int().default(0),
    participants: z.number().int().default(0),
    completions: z.number().int().default(0),
    points: z.number().default(0),
    tasks: z.number().int().default(0),
    loot_gp: MoneySchema.optional(),
    /** Summed EHE across every contributor. */
    ehb_hours: z.number().optional(),
    /** Derived-rate portion of `ehb_hours` — >0 marks it as an estimate. */
    ehb_estimated_hours: z.number().optional(),
  }),
});
export type EventPlayersResponse = z.infer<typeof EventPlayersResponseSchema>;

/* -------------------------------------------------------------------------- */
/* Bingo EHB participation report — GET /events/{id}/effort (managers only)    */
/* Whole roster, quietest first, INCLUDING members with no recorded effort:    */
/* "who has gone quiet" is the question, and they are the answer.              */
/* -------------------------------------------------------------------------- */

export const EventEffortReportRowSchema = EventEffortSchema.extend({
  player_id: z.number().int(),
  player_name: z.string().nullable(),
  team_id: z.number().int().nullable().optional(),
  team_name: z.string().nullable().optional(),
  /** Days since their last relevant kill, or since they joined if never. */
  days_idle: z.number().nullable(),
  never_active: z.boolean().default(false),
});
export type EventEffortReportRow = z.infer<typeof EventEffortReportRowSchema>;

export const EventEffortReportSchema = z.object({
  event: EventSummarySchema,
  players: z.array(EventEffortReportRowSchema).default([]),
  totals: z.object({
    participants: z.number().int().default(0),
    active: z.number().int().default(0),
    ehb_hours: z.number().default(0),
    /** Derived-rate portion of `ehb_hours` — >0 marks it as an estimate. */
    ehb_estimated_hours: z.number().default(0),
    kills: z.number().int().default(0),
  }),
  /** False when the WOM rate table hasn't been fetched — the UI says "EHB
   * unavailable" instead of showing a confident 0. */
  rates_known: z.boolean().default(true),
});
export type EventEffortReport = z.infer<typeof EventEffortReportSchema>;

/** One task a player contributed to (drill-down). */
export const EventPlayerTaskSchema = z.object({
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  task_type: z.string().nullable().optional(),
  completions: z.number().int().default(0),
  quantity: z.number().int().default(0),
  points: z.number().default(0),
});
export type EventPlayerTask = z.infer<typeof EventPlayerTaskSchema>;

/** Per-player drill-down: full item list + per-task contribution + activity. */
export const EventPlayerDetailSchema = z.object({
  event: EventSummarySchema,
  player: z.object({
    player_id: z.number().int(),
    player_name: z.string(),
    team_id: z.number().int().nullable().optional(),
    team_name: z.string().nullable().optional(),
    team_color: z.string().nullable().optional(),
    role: z.enum(EVENT_TEAM_ROLES).nullable().optional(),
    points: z.number().default(0),
    completions: z.number().int().default(0),
    quantity: z.number().int().default(0),
    tasks_contributed: z.number().int().default(0),
    /** Total tracked loot over the event window (all sources). */
    loot_gp: MoneySchema.optional(),
    /** Full EHE breakdown — the drill-down is where "what did they actually
     * grind" is the question, so the per-boss list rides along here. */
    effort: EventEffortSchema.nullable().optional(),
  }),
  items: z.array(EventPlayerItemSchema).default([]),
  tasks: z.array(EventPlayerTaskSchema).default([]),
  /** Tasks withheld from this viewer (web112a) — `tasks` is empty and the
   * activity rows carry no task names by omission, not for lack of any. */
  tasks_hidden: z.boolean().default(false),
  activity: z
    .array(
      z.object({
        id: z.number().int(),
        task_id: z.number().int(),
        task_label: z.string().nullable().optional(),
        quantity: z.number().int().default(1),
        source_type: z.string().nullable().optional(),
        matched_target: z.string().nullable().optional(),
        /** Organizer's reason on a manual award. */
        note: z.string().nullable().optional(),
        created_at: z.number().int().nullable(),
      }),
    )
    .default([]),
});
export type EventPlayerDetail = z.infer<typeof EventPlayerDetailSchema>;

/* -------------------------------------------------------------------------- */
/* Task detail breakdown — GET /events/{id}/tasks/{taskId}/breakdown          */
/* Per-(task, team) item-level "what's obtained / what's left" view,          */
/* reconstructed from the applied completion ledger (web_api/event_breakdown).*/
/* -------------------------------------------------------------------------- */

/** One item on a requirement's have/need checklist. `obtained ≥ required`
 * ⇒ satisfied. `icon` reuses the resolved tile icon ref (compose the art with
 * the same `/img/{itemdb|npcdb|metrics}` sources the tiles use). */
export const TaskBreakdownItemSchema = z.object({
  name: z.string(),
  icon: TaskTileIconSchema.nullable().optional(),
  required: z.number().int().default(1),
  obtained: z.number().int().default(0),
  satisfied: z.boolean().default(false),
  /** point_collection weight, when the task scores by points. */
  points: z.number().optional(),
  /** Pending-review overlay (web53a): quantity awaiting review, and whether
   * confirming it would satisfy this item. */
  pending: z.number().int().optional(),
  pending_satisfied: z.boolean().optional(),
});
export type TaskBreakdownItem = z.infer<typeof TaskBreakdownItemSchema>;

/** One requirement bucket. `mode`: all_of (distinct items), any_of (N of a
 * list), points (weighted), count (single-target running tally). */
export const TaskBreakdownGroupSchema = z.object({
  mode: z.enum(["all_of", "any_of", "points", "count"]),
  need: z.number().int().default(0),
  obtained: z.number().int().default(0),
  satisfied: z.boolean().default(false),
  /** An any_of bucket whose items each count once (`any_of_distinct` tasks,
   * "any 4 DIFFERENT of these 8"): a repeat of a held item adds nothing. */
  distinct: z.boolean().optional(),
  /** Unit for the bucket total, e.g. "pts" for point_collection. */
  unit: z.string().optional(),
  items: z.array(TaskBreakdownItemSchema).default([]),
  /** Pending-review overlay (web53a): confirming the pending rows would
   * satisfy this whole bucket. */
  pending_satisfied: z.boolean().optional(),
});
export type TaskBreakdownGroup = z.infer<typeof TaskBreakdownGroupSchema>;

/** One either-or path of an `any_path` task. `closest` marks the path the team
 * is furthest along (dryness-protection tasks complete when ANY path fills).
 * A METRIC path ("boss pet OR 5,000 GWD kills") carries `metric`/`unit`/`npcs`
 * and no item groups — its `got`/`need` are raw KC or GP totals. */
export const TaskBreakdownPathSchema = z.object({
  label: z.string(),
  closest: z.boolean().default(false),
  pct: z.number().int().default(0),
  need: z.number().int().default(0),
  got: z.number().int().default(0),
  groups: z.array(TaskBreakdownGroupSchema).default([]),
  /** Metric alternative (any_path v2): kill count or GP instead of items. */
  metric: z.enum(["kc", "loot_value"]).optional(),
  /** Unit for got/need on a metric path ("KC" / "GP"). */
  unit: z.string().optional(),
  /** NPCs a metric path is scoped to (empty/absent = any source for GP). */
  npcs: z
    .array(
      z.object({
        name: z.string(),
        icon: TaskTileIconSchema.nullable().optional(),
      }),
    )
    .optional(),
  /** Pending-review overlay: amount awaiting review on this path, and whether
   * confirming it would finish the path. */
  pending: z.number().int().optional(),
  pending_satisfied: z.boolean().optional(),
});
export type TaskBreakdownPath = z.infer<typeof TaskBreakdownPathSchema>;

/** Single progress meter for non-item tasks (kc/xp/pb/skill/ehp/ehb/loot). */
export const TaskBreakdownMeterSchema = z.object({
  progress: z.number().int().default(0),
  target: z.number().int().default(1),
  unit: z.string().default(""),
  /** pb/skill tasks are pass/fail — render as complete / not yet, not a bar. */
  binary: z.boolean().default(false),
  label: z.string().nullable().optional(),
  target_value: z.number().int().nullable().optional(),
  /** Pending-review overlay (web53a): meter amount awaiting review. */
  pending: z.number().int().optional(),
});
export type TaskBreakdownMeter = z.infer<typeof TaskBreakdownMeterSchema>;

/** A contributor's applied contributions to this (task, team). `items` groups
 * by credited item name (`null` = a wildcard/manual award with no item). */
export const TaskBreakdownContributorSchema = z.object({
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable().optional(),
  quantity: z.number().int().default(0),
  items: z
    .array(
      z.object({
        name: z.string().nullable(),
        quantity: z.number().int().default(1),
      }),
    )
    .default([]),
  /** Organizer's reason on a manual award (newest, when one was written). */
  note: z.string().nullable().optional(),
  last_at: z.number().int().nullable().optional(),
});
export type TaskBreakdownContributor = z.infer<typeof TaskBreakdownContributorSchema>;

export const TaskBreakdownSchema = z.object({
  task_id: z.number().int(),
  team_id: z.number().int(),
  team_name: z.string().nullable().optional(),
  type: z.enum(EVENT_TASK_TYPES),
  /** Requirement config kind (any_of/all_of/assembly/point_collection/groups/
   * any_path), or null for single-target / non-item tasks. */
  kind: z.string().nullable().optional(),
  progress: z.number().int().default(0),
  target: z.number().int().default(1),
  completed: z.boolean().default(false),
  /** Manual wildcard awards folded into progress (no specific item). */
  wildcard: z.number().int().default(0),
  /** Which shape to render: item checklist, either-or paths, or a lone meter. */
  structure: z.enum(["checklist", "paths", "meter"]),
  groups: z.array(TaskBreakdownGroupSchema).optional(),
  paths: z.array(TaskBreakdownPathSchema).optional(),
  meter: TaskBreakdownMeterSchema.nullable().optional(),
  contributors: z.array(TaskBreakdownContributorSchema).default([]),
  /** Pending-review overlay (web53a). */
  pending_count: z.number().int().optional(),
  pending_complete: z.boolean().optional(),
});
export type TaskBreakdown = z.infer<typeof TaskBreakdownSchema>;

/* -------------------------------------------------------------------------- */
/* Task requirements — "what actually counts", with no team in the picture.   */
/* The companion to the breakdown (web_api/task_requirements.py): that answers */
/* "how far has my team got", this answers the question asked first — WHICH    */
/* pets/items qualify. Team-independent, so it also serves an event with no    */
/* teams yet and an organiser proof-reading a task they just built.            */
/* -------------------------------------------------------------------------- */

/** One qualifying item/pet. `required` > 1 means a counted goal ("6000×"). */
export const TaskRequirementItemSchema = z.object({
  name: z.string(),
  icon: TaskTileIconSchema.nullable().optional(),
  required: z.number().int().default(1),
  /** point_collection weight, when the task scores by points. */
  points: z.number().optional(),
});
export type TaskRequirementItem = z.infer<typeof TaskRequirementItemSchema>;

/** One requirement bucket. `label` is the pre-rendered header ("Any 3 of"). */
export const TaskRequirementGroupSchema = z.object({
  mode: z.enum(["all_of", "any_of", "points", "count"]),
  need: z.number().int().default(0),
  label: z.string().optional(),
  /** Items each count once (`any_of_distinct`); `label` already says so. */
  distinct: z.boolean().optional(),
  unit: z.string().optional(),
  items: z.array(TaskRequirementItemSchema).default([]),
});
export type TaskRequirementGroup = z.infer<typeof TaskRequirementGroupSchema>;

export const TaskRequirementPathSchema = z.object({
  label: z.string(),
  need: z.number().int().default(0),
  metric: z.enum(["kc", "loot_value"]).optional(),
  unit: z.string().optional(),
  groups: z.array(TaskRequirementGroupSchema).default([]),
  npcs: z
    .array(z.object({ name: z.string(), icon: TaskTileIconSchema.nullable().optional() }))
    .default([]),
});
export type TaskRequirementPath = z.infer<typeof TaskRequirementPathSchema>;

export const TaskRequirementsSchema = z.object({
  task_id: z.number().int(),
  label: z.string().nullable().optional(),
  type: z.enum(EVENT_TASK_TYPES),
  kind: z.string().nullable().optional(),
  /** One-line plain-English restatement of the goal. */
  summary: z.string().default(""),
  groups: z.array(TaskRequirementGroupSchema).default([]),
  /** Either-or alternatives (`any_path`); complete any ONE of them. */
  paths: z.array(TaskRequirementPathSchema).default([]),
  npcs: z
    .array(z.object({ name: z.string(), icon: TaskTileIconSchema.nullable().optional() }))
    .default([]),
  /** Rules that live in the matcher, not the config — e.g. "duplicate pets
   * don't count". These are the answers to "why didn't this credit?". */
  notes: z.array(z.string()).default([]),
});
export type TaskRequirements = z.infer<typeof TaskRequirementsSchema>;

export const EventInputSchema = z.object({
  /** null ⇒ global event (superadmin only). */
  group_id: z.number().int().nullable(),
  /** clan_vs_clan with a group_id = that clan hosts; with a null group_id =
   * a staff-hosted global clan-vs-clan event (web119a, superadmin only). */
  mode: z.enum(EVENT_MODES).optional(),
  /** Staff-hosted clan-vs-clan only (web119a): players per clan (null = no
   * limit), and whether clan rosters lock once the event is live. */
  clan_roster_min: z.number().int().min(1).max(500).nullable().optional(),
  clan_roster_max: z.number().int().min(1).max(500).nullable().optional(),
  clan_roster_locked_at_start: z.boolean().optional(),
  /** Game format; the backend gates restricted kinds at create time. */
  kind: z.enum(EVENT_KINDS).optional(),
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  /** Keep the event private (participating-group members + admins only). */
  visibility: z.enum(EVENT_VISIBILITIES).optional(),
  starts_at: z.number().int().nullable().optional(),
  ends_at: z.number().int().nullable().optional(),
  /** Recurring activation schedule (web82a): scoring only counts inside the
   * rule's repeating windows. Omit (or send null) for a continuous event; an
   * explicit null on PATCH clears an existing schedule. A schedule needs both
   * dates, and board_game events are refused one. */
  schedule: EventScheduleInputSchema.nullable().optional(),
  formation_mode: z.enum(EVENT_FORMATION_MODES).optional(),
  requires_confirmation: z.boolean().optional(),
  /** Live edits (web68a): keep the bingo board editable after activation.
   * Flippable at any status; every change is audited. */
  allow_live_edits: z.boolean().optional(),
  /** EHE visibility (web74a): "public" or "admins". */
  effort_visibility: z.enum(EVENT_EFFORT_VISIBILITIES).optional(),
  /** Board/task visibility (web112a): "public" or "admins". Flippable at any
   * status — turn it off to reveal a board built in private. */
  hide_until_start: z.boolean().optional(),
  tasks_visibility: z.enum(EVENT_TASKS_VISIBILITIES).optional(),
  /** Late sign-ups (web70a): keep self sign-ups open after the event begins.
   * Off by default — sign-ups close at the start and the posted Discord
   * prompt retires its button then. */
  allow_late_signups: z.boolean().optional(),
  /** web152a: keep the roster equal to the clan's members. */
  roster_clan_sync: z.boolean().optional(),
  /** web152a: badge teammates in clan chat (plugin). */
  team_chat_tags: z.boolean().optional(),
  /** web156a: pay unfinished "points from a list" tasks their share at the end. */
  partial_points: z.boolean().optional(),
  /** web169a: live standings fold projected partial points into the score or
   * show them beside it. */
  partial_points_display: z.enum(EVENT_PARTIAL_DISPLAYS).optional(),
  submission_policy: z.enum(EVENT_SUBMISSION_POLICIES).optional(),
  join_code: z.string().max(32).nullable().optional(),
  board_size: z.number().int().min(3).max(7).optional(),
  bonus_line_points: z.number().int().nonnegative().optional(),
  bonus_blackout_points: z.number().int().nonnegative().optional(),
  /** When the Discord scheduled event is created (default: on_activate). */
  discord_event_policy: z.enum(EVENT_DISCORD_POLICIES).optional(),
  /** "on_activate": minutes before the start it is created (5 minutes to 7 days). */
  discord_event_lead: z.number().int().min(5).max(10080).nullable().optional(),
  /** Role ids to ping per slot (max 10 each). */
  pings: z.record(z.enum(EVENT_PING_KEYS), z.array(z.string().regex(/^\d+$/)).max(10)).optional(),
  /** Team-leadership knobs (web48a); partial objects merge server-side. */
  leadership: z
    .object({
      enabled: z.boolean().optional(),
      co_leaders: z.boolean().optional(),
      selection: z.enum(["admin", "election"]).optional(),
    })
    .optional(),
  /** SOTW/BOTW (web105a): competition settings — metric, ranking, bonus
   * rules, participation. Draft-only after creation (409 once live). */
  competition: EventCompetitionInputSchema.optional(),
});
export type EventInput = z.infer<typeof EventInputSchema>;

export const EventTaskInputSchema = z.object({
  type: z.enum(EVENT_TASK_TYPES),
  label: z.string().min(1),
  target: z.string().optional(),
  target_value: z.number().int().nonnegative().optional(),
  points: z.number().int().nonnegative().default(0),
  requires_confirmation: z.boolean().optional(),
  /** Library-copy publicity; the API defaults an absent value to "public". */
  visibility: z.enum(EVENT_TASK_VISIBILITIES).optional(),
  /** Board-game tier (web44a): tags the task into difficulty-tile roll pools. */
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  /** web187a: the event tab the task shows under (a key from task_tabs). */
  tab: z.string().max(24).nullable().optional(),
  /** JSON string: any_of/assembly/point_collection item lists, and per-type
   * keys the backend validator whitelists — e.g. loot_value's `min_value`
   * (drops under it still count but skip review) and `min_value_strict`. */
  config: z.string().nullable().optional(),
});
export type EventTaskInput = z.infer<typeof EventTaskInputSchema>;

/** PATCH /events/{id}/tasks/{taskId} — partial task edit (Task 18). */
export const EventTaskPatchSchema = z.object({
  label: z.string().min(1).max(255).optional(),
  target: z.string().nullable().optional(),
  target_value: z.number().int().nonnegative().nullable().optional(),
  points: z.number().int().nonnegative().optional(),
  requires_confirmation: z.boolean().optional(),
  /** When present, re-saves the task's library copy with this publicity;
   * absent ⇒ the library copy is left alone. */
  visibility: z.enum(EVENT_TASK_VISIBILITIES).optional(),
  /** Board-game tier (web44a); explicit null clears it. */
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  /** web187a: the event tab; explicit null takes it out of every tab. */
  tab: z.string().max(24).nullable().optional(),
  /** web188a: move the task in or out of the designers' holding area. */
  set_aside: z.boolean().optional(),
  /** JSON string — replaces the item-list / source-NPC config (revalidated
   * server-side). Explicit null switches an item_collection back to
   * single-item semantics; absent ⇒ unchanged. */
  config: z.string().nullable().optional(),
  /** Live-edit retroactivity (web68a). Required by the backend when a
   * scoring-affecting field (target/target_value/config/points) changes on an
   * ACTIVE event that already has recorded progress: "recompute" re-folds
   * every team's progress/score against the new goal (awarding AND revoking);
   * "keep" leaves recorded state alone and applies forward-only. */
  retro: z.enum(["recompute", "keep"]).optional(),
});
export type EventTaskPatch = z.infer<typeof EventTaskPatchSchema>;

/** POST /events/{id}/award — manual ledger row + immediate apply (events-prd.md
 * D10: the retro-credit escape hatch; also completes custom/ehp/ehb tasks). */
export const EventAwardInputSchema = z.object({
  task_id: z.number().int(),
  team_id: z.number().int(),
  quantity: z.number().int().positive().optional(),
  /** True ⇒ server sizes the award to whatever progress remains, so this one
   * row completes the task (instead of adding `quantity` toward it). Cannot
   * combine with a part selection (`matched_target`/`path`). */
  complete: z.boolean().optional(),
  /** Which part of a multi-part task this award credits: a configured item
   * name (validated server-side against the task config; point_collection
   * weights apply). Omitted ⇒ generic wildcard progress. */
  matched_target: z.string().min(1).max(120).optional(),
  /** Loot Sweep: the boss `matched_target` came from. Required when the item
   * is listed under more than one group of the set (Dragon 2h under Chaos
   * Elemental AND Venenatis): it picks which group's entry the award credits. */
  matched_npc: z.string().min(1).max(64).optional(),
  /** Index of a KC/GP metric path on an `any_path` task (item/points paths
   * are credited via `matched_target` instead). Mutually exclusive with it. */
  path: z.number().int().nonnegative().optional(),
  /** Credit this player (must be on `team_id`'s roster) instead of the team
   * as a whole. REQUIRED on a sotw/botw race — its standings are per player. */
  player_id: z.number().int().optional(),
  /** sotw/botw only: what the award adds — `gained` (XP/kills, the ranked
   * metric; default) or `bonus` (bonus points, uncapped). On a boss race a
   * gained award may name the raced boss via `matched_target`. */
  credit: z.enum(["gained", "bonus"]).optional(),
  note: z.string().max(255).optional(),
});
export type EventAwardInput = z.infer<typeof EventAwardInputSchema>;

/** POST /events/{id}/revoke — revoke an applied (auto/confirmed/manual) ledger
 * row; the engine recomputes progress/score/bingo from surviving rows. */
export const EventRevokeInputSchema = z.object({
  completion_id: z.number().int(),
  note: z.string().max(255).optional(),
});
export type EventRevokeInput = z.infer<typeof EventRevokeInputSchema>;

/** Ledger entry: one qualifying submission or manual admin action. */
export const EventCompletionSchema = z.object({
  id: z.number().int(),
  event_id: z.number().int(),
  task_id: z.number().int(),
  task_label: z.string().nullable().optional(),
  team_id: z.number().int().nullable(),
  team_name: z.string().nullable().optional(),
  player_id: z.number().int().nullable(),
  player_name: z.string().nullable().optional(),
  status: z.enum(EVENT_COMPLETION_STATUSES),
  quantity: z.number().int().default(1),
  source_type: z.string().nullable().optional(),
  submission_guid: z.string().nullable().optional(),
  proof_url: z.string().nullable().optional(),
  /** Item name this row credited (item tasks / part-specific manual awards). */
  matched_target: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  created_at: z.number().int(),
});
export type EventCompletion = z.infer<typeof EventCompletionSchema>;

/** GET /events/pending-review — one active event the session user administers
 * that has completions awaiting confirmation. `completions` is a newest-first
 * preview (capped upstream); `pending_count` is the true total. Powers the
 * Discord Activity's review pop-up and badges. */
export const PendingReviewEventSchema = z.object({
  event_id: z.number().int(),
  event_name: z.string(),
  group_id: z.number().int().nullable(),
  pending_count: z.number().int(),
  completions: z.array(EventCompletionSchema).default([]),
});
export type PendingReviewEvent = z.infer<typeof PendingReviewEventSchema>;

/** Discord scheduled-event mirror state for the event's target guild
 * (web_event_guilds; the bot creates/edits the real Discord event and writes
 * the state back). `failed` + `last_error` usually means the bot lacks the
 * Manage Events permission in that server. */
export const EventScheduledEventStateSchema = z.object({
  id: z.string().nullable(),
  status: z.enum(["pending", "synced", "delete_pending", "failed"]),
  last_error: z.string().nullable().optional(),
});
export type EventScheduledEventState = z.infer<typeof EventScheduledEventStateSchema>;

/** Lightning rounds (web194a, suggestion #306): timed bonuses inside an event.
 * Only organisers are sent rounds that haven't started. */
export const LIGHTNING_EFFECTS = ["credit_multiplier", "points_multiplier", "first_points"] as const;
export type LightningEffect = (typeof LIGHTNING_EFFECTS)[number];

export const LightningTargetSchema = z.object({
  type: z.enum(["npc", "item", "skill"]),
  id: z.number().nullable().optional(),
  name: z.string(),
});
export type LightningTarget = z.infer<typeof LightningTargetSchema>;

export const LightningRoundSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string(),
  status: z.enum(["upcoming", "active", "ended"]),
  starts_at: z.number(),
  ends_at: z.number(),
  credit_multiplier: z.number(),
  points_multiplier: z.number(),
  first_points: z.number(),
  task_ids: z.array(z.number()),
  task_labels: z.array(z.string()),
  targets: z.array(LightningTargetSchema),
  winner: z
    .object({
      team_id: z.number().nullable(),
      team_name: z.string().nullable(),
      player_name: z.string().nullable(),
    })
    .nullable(),
  earned: z.array(
    z.object({
      team_id: z.number().nullable(),
      team_name: z.string().nullable(),
      points: z.number(),
      credit: z.number(),
      troops: z.number(),
    }),
  ),
});
export type LightningRound = z.infer<typeof LightningRoundSchema>;

export const LightningRoundsSchema = z.object({
  organiser: z.boolean(),
  surprise_rounds: z.boolean(),
  /** What a round can do on this kind of event. */
  effects: z.array(z.enum(LIGHTNING_EFFECTS)),
  now: z.number(),
  limit: z.number(),
  rounds: z.array(LightningRoundSchema),
});
export type LightningRounds = z.infer<typeof LightningRoundsSchema>;

/** Create or change a round. A running round takes only `ends_at`. */
export const LightningRoundInputSchema = z.object({
  title: z.string().max(80).optional(),
  description: z.string().max(500).optional(),
  start_now: z.boolean().optional(),
  starts_at: z.number().int().optional(),
  ends_at: z.number().int().optional(),
  credit_multiplier: z.number().int().optional(),
  points_multiplier: z.number().int().optional(),
  first_points: z.number().int().optional(),
  scope: z
    .object({ task_ids: z.array(z.number()), targets: z.array(LightningTargetSchema) })
    .optional(),
});
export type LightningRoundInput = z.infer<typeof LightningRoundInputSchema>;

/** Per-event message verbosity + live-leaderboard knobs
 * (web_events.message_config). GET always returns this fully merged with the
 * server defaults, so the UI never needs its own default table; the PUT body
 * carries the same shape back. */
export const EventMessageConfigSchema = z.object({
  toggles: z.object({
    event_started: z.boolean(),
    event_ended: z.boolean(),
    event_completion: z.boolean(),
    event_task_progress: z.boolean(),
    event_line: z.boolean(),
    event_blackout: z.boolean(),
    event_lead_change: z.boolean(),
    event_pending: z.boolean(),
    event_activation_failed: z.boolean(),
    /** Board game: optional so pre-web53a payloads keep parsing; the server
     * always returns them merged (defaults: dice rolls ON, roll prompts OFF —
     * roll prompts are team-channel-first). */
    event_board_turn: z.boolean().optional(),
    event_board_roll_prompt: z.boolean().optional(),
    /** Conquest (web120a): optional for the same reason (captures, regions
     * and the map update default ON; dice battles OFF). */
    event_conquest_capture: z.boolean().optional(),
    event_conquest_battle: z.boolean().optional(),
    event_conquest_region: z.boolean().optional(),
    event_conquest_summary: z.boolean().optional(),
    event_conquest_alert: z.boolean().optional(),
    event_conquest_news: z.boolean().optional(),
    event_lightning: z.boolean().optional(),
    /** Reminders (web105a) and SOTW/BOTW bonus awards: optional for the same
     * reason (all default ON). Without them here the panel could not show
     * them, so a leader had no way to switch bonus posts off (bug #266). */
    event_starting_soon: z.boolean().optional(),
    event_ending_soon: z.boolean().optional(),
    event_competition_bonus: z.boolean().optional(),
    /** SOTW/BOTW: new leaders in game. Absent = follows event_lead_change. */
    event_lead_change_in_game: z.boolean().optional(),
    event_end_failed: z.boolean().optional(),
  }),
  task_progress: z.enum(EVENT_TASK_PROGRESS_MODES),
  /** Verbose completion detail: include the item that finished the task and
   * how much of the requirement it filled on completion posts. Default on. */
  item_details: z.boolean(),
  leaderboard: z.object({
    live: z.boolean(),
    top_n: z.number().int().min(3).max(25),
    show_tasks: z.boolean(),
    /** Post the event lootboard (loot, KC and EHE per player) under the board. */
    lootboard: z.boolean().default(true),
    /** Attach the board picture (bingo grid, board-game map, SOTW/BOTW
     * standings table) to the live board and the start/end posts. */
    board_image: z.boolean().default(true),
    /** SOTW/BOTW: a fixed-width table, or the medal list with its picture. */
    style: z.enum(["table", "picture"]).optional(),
  }),
});
export type EventMessageConfig = z.infer<typeof EventMessageConfigSchema>;

/** Per-event Discord destinations (events-prd.md D8). */
export const EventChannelConfigSchema = z.object({
  guild_id: z.string().nullable(),
  guild_name: z.string().nullable().optional(),
  channels: z.record(z.enum(EVENT_CHANNEL_KINDS), z.string()).default({}),
  scheduled_event: EventScheduledEventStateSchema.nullable().optional(),
  discord_event_policy: z.enum(EVENT_DISCORD_POLICIES).default("on_activate"),
  /** "on_activate": minutes before the start it is created. */
  discord_event_lead: z.number().int().default(10),
  pings: z.record(z.enum(EVENT_PING_KEYS), z.array(z.string())).default({}),
  messages: EventMessageConfigSchema,
  /** web48a: whether each clan runs its own Discord config, and which scope
   * this payload is (null = the shared/host scope). */
  per_group_discord: z.boolean().default(false),
  group_id: z.number().int().nullable().optional(),
  /** Shared scope of a clan-vs-clan event only: participating-clan scopes. */
  groups: z
    .array(
      z.object({
        group_id: z.number().int(),
        name: z.string().nullable().optional(),
        role: z.string().optional(),
        configured: z.boolean().default(false),
        guild_id: z.string().nullable().optional(),
      }),
    )
    .optional(),
  /** Participating clans the viewer administers (shared scope only). */
  my_group_ids: z.array(z.number().int()).optional(),
  is_host_admin: z.boolean().optional(),
});
export type EventChannelConfig = z.infer<typeof EventChannelConfigSchema>;

/** One notification-destination kind (announcements/completions/leaderboard/admin). */
export type EventChannelKind = (typeof EVENT_CHANNEL_KINDS)[number];

/** PUT /events/{id}/discord — set (or clear, with guild_id null) the event's
 * Discord destination. Snowflakes travel as digit strings. */
export const EventChannelConfigInputSchema = z.object({
  guild_id: z.string().regex(/^\d+$/, "Discord ids are numeric").nullable(),
  channels: z.record(z.enum(EVENT_CHANNEL_KINDS), z.string().regex(/^\d+$/)).default({}),
  /** Absent keys leave the stored value unchanged (backend contract). */
  discord_event_policy: z.enum(EVENT_DISCORD_POLICIES).optional(),
  discord_event_lead: z.number().int().min(5).max(10080).nullable().optional(),
  pings: z.record(z.enum(EVENT_PING_KEYS), z.array(z.string().regex(/^\d+$/)).max(10)).optional(),
  messages: EventMessageConfigSchema.optional(),
  /** web48a: write a clan's own scope instead of the shared one. Event-level
   * fields (policy/pings/per_group_discord) are rejected with a group_id. */
  group_id: z.number().int().nullable().optional(),
  /** Host admins only, shared scope only. */
  per_group_discord: z.boolean().optional(),
});
export type EventChannelConfigInput = z.infer<typeof EventChannelConfigInputSchema>;

/* -------------------------------------------------------------------------- */
/* Per-team Discord channels & roles (web53a)                                 */
/* GET/PUT /events/{id}/team-discord (+ ?group_id= clan scope),               */
/* PUT /events/{id}/teams/{teamId}/notifications (captain/admin).             */
/* -------------------------------------------------------------------------- */

/** What happens to the auto-created team roles/channels when the event ends
 * naturally: torn down after a ~48h grace window (pings stay usable for
 * wrap-up), or kept forever. Hard delete always tears down immediately. */
export const EVENT_TEAM_DISCORD_RETENTIONS = ["delete_48h", "keep"] as const;
export type EventTeamDiscordRetention = (typeof EVENT_TEAM_DISCORD_RETENTIONS)[number];

/** Notification types a team channel can receive (captain-tunable). */
export const TEAM_MESSAGE_TOGGLE_KEYS = [
  "event_completion",
  "event_task_progress",
  "event_line",
  "event_blackout",
  "event_lead_change",
  "event_board_turn",
  "event_board_roll_prompt",
  "event_board_action",
  /** Conquest (web123a): the team's own tile is under attack. */
  "event_conquest_alert",
] as const;
export type TeamMessageToggleKey = (typeof TEAM_MESSAGE_TOGGLE_KEYS)[number];

/** One team's provisioning state + effective per-team knobs. role_id/
 * channel_id/sync_status are written back by the bot ("pending" ⇒ it will
 * create them within ~30s; "failed" carries last_error). */
export const TeamDiscordTeamStateSchema = z.object({
  team_id: z.number().int(),
  name: z.string(),
  role_enabled: z.boolean(),
  channel_enabled: z.boolean(),
  voice_enabled: z.boolean().default(false),
  toggles: z.record(z.string(), z.boolean()).default({}),
  pings: z.record(z.string(), z.boolean()).default({}),
  task_progress: z.enum(EVENT_TASK_PROGRESS_MODES).default("milestones"),
  /** Which knobs this team set explicitly (everything else inherits the
   * event's configured verbosity). */
  explicit: z
    .object({
      toggles: z.array(z.string()).default([]),
      pings: z.array(z.string()).default([]),
      task_progress: z.boolean().default(false),
    })
    .optional(),
  role_id: z.string().nullable().optional(),
  channel_id: z.string().nullable().optional(),
  voice_channel_id: z.string().nullable().optional(),
  channel_kind: z.enum(["text", "thread"]).nullable().optional(),
  sync_status: z.enum(["pending", "synced", "delete_pending", "failed"]).nullable().optional(),
  last_error: z.string().nullable().optional(),
});
export type TeamDiscordTeamState = z.infer<typeof TeamDiscordTeamStateSchema>;

/** One scope of the team-discord config: the shared/host scope (group_id
 * null, targeting the event's guild) or a participating clan's own scope. */
export const EventTeamDiscordConfigSchema = z.object({
  group_id: z.number().int().nullable(),
  guild_id: z.string().nullable(),
  channels_enabled: z.boolean(),
  roles_enabled: z.boolean(),
  /** Temporary per-team VOICE channels — same access (team-role-gated) and
   * same retention rules as the text channels. */
  voice_enabled: z.boolean().default(false),
  /** Forum-channel snowflake ⇒ team channels are threads inside it (NO
   * per-thread permissions — every team can read every thread). */
  forum_channel_id: z.string().nullable(),
  /** Category-channel snowflake ⇒ each team gets a private text channel inside
   * it, role-restricted so only that team can see it. */
  category_channel_id: z.string().nullable(),
  retention: z.enum(EVENT_TEAM_DISCORD_RETENTIONS),
  /** Team captains (leadership feature) may tune their team's toggles. */
  captain_config: z.boolean(),
  teams: z.array(TeamDiscordTeamStateSchema).default([]),
  /** The scope's inherited baseline — what an untouched team gets (derived
   * from the event's configured verbosity). */
  default_toggles: z.record(z.string(), z.boolean()).default({}),
  default_pings: z.record(z.string(), z.boolean()).default({}),
  default_task_progress: z.enum(EVENT_TASK_PROGRESS_MODES).default("milestones"),
});
export type EventTeamDiscordConfig = z.infer<typeof EventTeamDiscordConfigSchema>;

/** PUT /events/{id}/team-discord — absent keys leave stored values unchanged;
 * per-team entries merge key-wise (captain toggles survive admin saves). */
export const EventTeamDiscordInputSchema = z.object({
  group_id: z.number().int().nullable().optional(),
  channels_enabled: z.boolean().optional(),
  roles_enabled: z.boolean().optional(),
  voice_enabled: z.boolean().optional(),
  forum_channel_id: z.string().regex(/^\d+$/).nullable().optional(),
  category_channel_id: z.string().regex(/^\d+$/).nullable().optional(),
  retention: z.enum(EVENT_TEAM_DISCORD_RETENTIONS).optional(),
  captain_config: z.boolean().optional(),
  teams: z
    .record(
      z.string(),
      z.object({
        role: z.boolean().optional(),
        channel: z.boolean().optional(),
        voice: z.boolean().optional(),
      }),
    )
    .optional(),
});
export type EventTeamDiscordInput = z.infer<typeof EventTeamDiscordInputSchema>;

/** GET/PUT /events/{id}/teams/{teamId}/notifications — the team channel's
 * effective notification state. `toggles` = post it; `pings` = mention
 * @TeamRole when it posts. Untouched knobs inherit the event's configured
 * verbosity (`inherited` is that baseline; `explicit` marks the knobs the
 * team has overridden). Input shape: {toggles?, pings?, task_progress?}. */
export const TeamNotificationsSchema = z.object({
  team_id: z.number().int(),
  toggles: z.record(z.string(), z.boolean()).default({}),
  pings: z.record(z.string(), z.boolean()).default({}),
  task_progress: z.enum(EVENT_TASK_PROGRESS_MODES).default("milestones"),
  explicit: z
    .object({
      toggles: z.array(z.string()).default([]),
      pings: z.array(z.string()).default([]),
      task_progress: z.boolean().default(false),
    })
    .optional(),
  inherited: z
    .object({
      toggles: z.record(z.string(), z.boolean()).default({}),
      task_progress: z.enum(EVENT_TASK_PROGRESS_MODES).default("milestones"),
    })
    .optional(),
});
export type TeamNotifications = z.infer<typeof TeamNotificationsSchema>;

/** Reusable task preset: a curated seed (`source: "legacy_v1"`) or a
 * group-saved task (`source: "group"`). Private rows only reach admins of the
 * owning group; everything else in the listing is public. */
export const EventTaskLibraryItemSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().nullable().optional(),
  type: z.enum(EVENT_TASK_TYPES),
  target: z.string().nullable().optional(),
  target_value: z.number().int().nullable().optional(),
  default_points: z.number().int().default(0),
  /** Board-game tier — the backend validates against the same four values. */
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  config: z.string().nullable().optional(),
  source: z.string().optional(),
  /** Owning group for group-saved rows; null = site-wide/curated. */
  group_id: z.number().int().nullable().optional(),
  visibility: z.enum(EVENT_TASK_VISIBILITIES).default("public"),
});
export type EventTaskLibraryItem = z.infer<typeof EventTaskLibraryItemSchema>;

/** GET /event-task-library?envelope=1 — the same page, plus how many presets
 * exist per board-game tier, so the bulk-preload panel can offer "12 easy /
 * 30 medium / …" without paging the whole library client-side. */
export const EventTaskLibraryPageSchema = z.object({
  items: z.array(EventTaskLibraryItemSchema).default([]),
  difficulty_counts: z.record(z.enum(EVENT_TASK_DIFFICULTIES), z.number().int()),
  /** Presets with no tier set — still usable, just not in a tier pool. */
  untiered: z.number().int().default(0),
});
export type EventTaskLibraryPage = z.infer<typeof EventTaskLibraryPageSchema>;

/** POST /events/{id}/tasks/from-library — copy many presets in one request.
 * `library_item_ids` are explicit picks; `picks` takes N random presets of a
 * tier (`difficulty: null` = the untiered pool). Both may be sent together;
 * the backend caps the combined total. */
export const BulkLibraryTasksInputSchema = z.object({
  library_item_ids: z.array(z.number().int()).optional(),
  picks: z
    .array(
      z.object({
        difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable(),
        count: z.number().int().min(0),
      }),
    )
    .optional(),
  /** Restrict the tier draw to one task type. */
  type: z.enum(EVENT_TASK_TYPES).optional(),
});
export type BulkLibraryTasksInput = z.infer<typeof BulkLibraryTasksInputSchema>;

/** `skipped` names presets that were already in the event (so pressing the
 * button twice tops the pool up) or no longer validate. */
export const BulkLibraryTasksResultSchema = z.object({
  created: z.array(EventTaskSchema).default([]),
  skipped: z.array(z.string()).default([]),
});
export type BulkLibraryTasksResult = z.infer<typeof BulkLibraryTasksResultSchema>;

// --- Task generator ("Fill for me") ---------------------------------------
// GET/POST /events/{id}/tasks/generator|generate|bulk (disc
// web_api/routes/event_task_generator.py, docs/TASK_GENERATOR_PLAN.md). The
// generator sizes tasks in estimated team-hours against the team's capacity
// for the event, so "Hard" means hard for THIS event.

export const TASK_GENERATOR_ACTIVITY = ["casual", "normal", "hardcore"] as const;
export type TaskGeneratorActivity = (typeof TASK_GENERATOR_ACTIVITY)[number];
export const TASK_GENERATOR_CLAN_FOCUS = ["off", "familiar", "fresh"] as const;
export type TaskGeneratorClanFocus = (typeof TASK_GENERATOR_CLAN_FOCUS)[number];

const TaskGeneratorMixSchema = z.object({
  air: z.number().default(0),
  water: z.number().default(0),
  earth: z.number().default(0),
  fire: z.number().default(0),
});
export type TaskGeneratorMix = z.infer<typeof TaskGeneratorMixSchema>;

export const TaskGeneratorOptionsSchema = z.object({
  defaults: z.object({
    count: z.number().int(),
    days: z.number(),
    team_size: z.number().int(),
    activity: z.enum(TASK_GENERATOR_ACTIVITY).catch("normal"),
    mix: TaskGeneratorMixSchema,
    clan_focus: z.enum(TASK_GENERATOR_CLAN_FOCUS).catch("off"),
  }),
  categories: z.array(z.object({ key: z.string(), label: z.string() })).default([]),
  kinds: z.array(z.object({ key: z.string(), label: z.string() })).default([]),
  difficulties: z
    .array(z.object({ key: z.enum(EVENT_TASK_DIFFICULTIES), label: z.string(), points: z.number() }))
    .default([]),
  encounters: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        category: z.string(),
        /** Distinct members of the owning clan with drops there in the last 90 days. */
        clan_players: z.number().int().default(0),
      }),
    )
    .default([]),
  activity_available: z.boolean().default(false),
  clan_members: z.number().int().default(0),
});
export type TaskGeneratorOptions = z.infer<typeof TaskGeneratorOptionsSchema>;

export const TaskGeneratorCriteriaSchema = z.object({
  count: z.number().int().min(1).max(100),
  days: z.number().min(0.5).max(120),
  team_size: z.number().int().min(1).max(500),
  activity: z.enum(TASK_GENERATOR_ACTIVITY),
  mix: TaskGeneratorMixSchema,
  categories: z.array(z.string()).optional(),
  kinds: z.array(z.string()).optional(),
  must_include: z.array(z.string()).optional(),
  exclude_encounters: z.array(z.string()).optional(),
  clan_focus: z.enum(TASK_GENERATOR_CLAN_FOCUS),
  seed: z.number().int().optional(),
  /** Rerolls: keys to leave out, keys still on the board (diversity), and a
   * pinned tier so a rerolled cell keeps its difficulty. */
  exclude_keys: z.array(z.string()).optional(),
  taken_keys: z.array(z.string()).optional(),
  only_tier: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
});
export type TaskGeneratorCriteria = z.infer<typeof TaskGeneratorCriteriaSchema>;

export const GeneratedTaskSchema = z.object({
  key: z.string(),
  kind: z.string(),
  category: z.string(),
  encounter: z.string().nullable().optional(),
  /** "library" when the task is a public (or the clan's own) library task. */
  source: z.enum(["generated", "library"]).default("generated"),
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES),
  /** Estimated team-hours (one player's efficient hours, split any way). */
  hours: z.number(),
  /** True when a rate came from our own estimate rather than WOM / the wiki. */
  estimated: z.boolean().default(false),
  detail: z.string().default(""),
  task: EventTaskInputSchema,
});
export type GeneratedTask = z.infer<typeof GeneratedTaskSchema>;

export const TaskGeneratorResultSchema = z.object({
  seed: z.number().int(),
  capacity_hours: z.number(),
  total_hours: z.number(),
  requested: z.number().int().optional(),
  pool_size: z.number().int().optional(),
  bounds: z.record(z.string(), z.tuple([z.number(), z.number()])).optional(),
  /** Tier → slots that borrowed from a neighbouring tier; `unfilled` = slots
   * nothing could fill. */
  shortfall: z.record(z.string(), z.number()).default({}),
  tasks: z.array(GeneratedTaskSchema).default([]),
});
export type TaskGeneratorResult = z.infer<typeof TaskGeneratorResultSchema>;

/** GET /events/meta/items | /events/meta/npcs — task-form autocomplete rows.
 * `id` is the game id (itemdb/npcdb icon key), `name` the exact in-game name.
 * Also the row shape of /events/meta/resolve (batch name → id, icon
 * hydration for stored task lists). */
export const EventMetaEntrySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  /** Item search only: false = never seen in the drop history (catalog-only
   * fallback rows — a task targeting one may be uncompletable). */
  tracked: z.boolean().optional(),
  /** NPC search only (web105a): the WOM hiscores boss slug, or null when the
   * boss isn't on the hiscores (a botw race stays plugin-only for it). */
  wom_metric: z.string().nullable().optional(),
  /** NPC search only: a one-line note on what this NPC counts for, where that
   * isn't obvious (Doom of Mokhaiotl's kill count, its per-level rows). */
  hint: z.string().nullable().optional(),
  /** Boss drop lists only: the drop rate ("1 in 256"), when it is known. */
  rate: z.string().nullable().optional(),
});
export type EventMetaEntry = z.infer<typeof EventMetaEntrySchema>;

/** A clan's own banner that race bosses are put on (/events/{id}/banner/template). */
export const BannerTemplateSchema = z.object({
  url: z.string(),
  side: z.enum(["left", "right", "center"]),
  show_name: z.boolean(),
});
export type BannerTemplate = z.infer<typeof BannerTemplateSchema>;

/** GET /events/meta/boss-bonuses: what fits a Boss of the Week on these bosses. */
export const BossBonusesSchema = z.object({
  /** Bosses DropTracker receives kill times for (a time bonus can pay). */
  timed: z.array(z.string()).default([]),
  /** Combat Achievement times, slowest first. `team` = "Trio", "5-scale"… */
  times: z
    .array(
      z.object({
        npc: z.string(),
        tier: z.string(),
        team: z.string().nullable(),
        ms: z.number().int().positive(),
      }),
    )
    .default([]),
  /** Every boss can only be fought alone (clanmate bonuses can't pay). */
  solo_only: z.boolean().default(false),
  /** Suggested bonus points per unique and pet. */
  items: z.array(z.object({ name: z.string(), points: z.number().int() })).default([]),
  pets: z.array(z.object({ name: z.string(), points: z.number().int() })).default([]),
});
export type BossBonuses = z.infer<typeof BossBonusesSchema>;

/** GET /events/meta/ai-quota — the caller's remaining AI task generations for
 * a group today. `limit` is the tier's `ai_task_gen_daily` entitlement (0 =
 * the feature is off for that tier, so the builder hides the panel entirely);
 * `remaining` is already clamped by the per-user sub-cap. */
export const AiTaskQuotaSchema = z.object({
  limit: z.number().int(),
  used: z.number().int(),
  remaining: z.number().int(),
  allowed: z.boolean(),
  user_used: z.number().int().optional(),
  user_limit: z.number().int().optional(),
  /** Redis was unreachable — the counter is not being enforced right now. */
  degraded: z.boolean().optional(),
});
export type AiTaskQuota = z.infer<typeof AiTaskQuotaSchema>;

/** GET /events/meta/pet-categories — the full pet taxonomy, one row per
 * category (utils/osrs_pets.py), so the task builder can seed a customizable
 * pet list from a category preset. Unlike the autocomplete, `id` is nullable:
 * a preset must never silently drop a pet that lacks an item row (the id only
 * keys the itemdb icon). */
export const EventPetCategorySchema = z.object({
  key: z.string(),
  pets: z
    .object({
      id: z.number().int().nullable(),
      name: z.string(),
    })
    .array(),
});
export type EventPetCategory = z.infer<typeof EventPetCategorySchema>;

/** GET /events/meta/ca-monsters — every combat achievement by name, and which
 * bosses/activities have them, with per-tier counts. The counts matter: an admin picking
 * "Zulrah, Master" needs to see it is two tasks before saving, and the picker
 * reads the same registry the write validator resolves against, so it can
 * never offer a combination the save would reject. */
export const EventCaCatalogSchema = z.object({
  tiers: z.array(z.string()),
  monsters: z
    .object({
      name: z.string(),
      total: z.number().int(),
      /** Tier name → how many achievements at this monster carry it. */
      tiers: z.record(z.string(), z.number().int()),
    })
    .array(),
  /** Every achievement, for picking by name. Empty from an older backend. */
  tasks: z
    .object({
      name: z.string(),
      tier: z.string(),
      monster: z.string(),
      description: z.string(),
    })
    .array()
    .default([]),
});
export type EventCaTask = z.infer<typeof EventCaCatalogSchema>["tasks"][number];
export type EventCaCatalog = z.infer<typeof EventCaCatalogSchema>;

/** GET /events/meta/slayer-masters — the slayer masters a slayer_target task
 * can name (ids are what the task stores; alternates like Aya share Turael's
 * id) and the assignment names it can pin. `default_excluded` is what a task
 * gets when the builder leaves the masters alone: the streak-reset masters. */
export const EventSlayerCatalogSchema = z.object({
  masters: z
    .object({
      id: z.number().int(),
      name: z.string(),
      aliases: z.array(z.string()),
      awards_points: z.boolean(),
      resets_streak: z.boolean(),
      /** False until the id has been confirmed against live completions. */
      verified: z.boolean(),
    })
    .array(),
  default_excluded: z.array(z.number().int()),
  tasks: z.array(z.string()),
});
export type EventSlayerCatalog = z.infer<typeof EventSlayerCatalogSchema>;

/** One NPC that drops an item, from the ingested OSRS Wiki drop table
 * (`xenforo.dt_npc_loot`). `tracked` = we've observed real drops from this NPC
 * (so the source-restriction picker can warn on never-seen sources). */
export const EventItemSourceNpcSchema = z.object({
  npc_id: z.number().int(),
  name: z.string(),
  icon_url: z.string(),
  quantity: z.string(),
  rarity: z.number(),
  rolls: z.number().int(),
  tracked: z.boolean(),
  /** Present on a merged display alias (e.g. "Wintertodt"): the real NPC
   * names its drops are recorded under. Restrictions must store these —
   * the engine matches drops by the recorded source name. */
  members: z.string().array().optional(),
  /** The same merged rows as `members`, by id — for callers that store an npc
   * id rather than a name (the points include/exclude lists). The entry's own
   * `npc_id` is only the alias's icon representative and may name an NPC no
   * drop is recorded under, so id-keyed callers must store these instead. */
  member_ids: z.number().int().array().optional(),
});
export type EventItemSourceNpc = z.infer<typeof EventItemSourceNpcSchema>;

/** GET /events/meta/item-sources — the NPC drop sources for one item, for the
 * task-form "restrict to specific sources" picker (an item task can require the
 * item to have dropped from a chosen NPC). Response is one entry per requested
 * item name that resolved. */
export const EventItemSourceSchema = z.object({
  item_name: z.string(),
  item_id: z.number().int(),
  total: z.number().int(),
  npcs: EventItemSourceNpcSchema.array(),
});
export type EventItemSource = z.infer<typeof EventItemSourceSchema>;

export const EventItemSourcesSchema = EventItemSourceSchema.array();
export type EventItemSources = z.infer<typeof EventItemSourcesSchema>;

/** POST /event-task-library — create a curated site-wide preset (superadmin).
 * Goal fields (target/target_value/config) are revalidated per type exactly
 * like an event task, so a preset that saves is a preset that instantiates. */
export const EventTaskLibraryItemInputSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).nullable().optional(),
  type: z.enum(EVENT_TASK_TYPES),
  target: z.string().nullable().optional(),
  target_value: z.number().int().nonnegative().nullable().optional(),
  default_points: z.number().int().nonnegative().optional(),
  difficulty: z.enum(EVENT_TASK_DIFFICULTIES).nullable().optional(),
  /** JSON string: any_of/all_of/point_collection item lists, source NPCs… */
  config: z.string().nullable().optional(),
  visibility: z.enum(EVENT_TASK_VISIBILITIES).optional(),
});
export type EventTaskLibraryItemInput = z.infer<typeof EventTaskLibraryItemInputSchema>;

/** PATCH /event-task-library/{id} — absent keys are left unchanged. */
export const EventTaskLibraryItemPatchSchema = EventTaskLibraryItemInputSchema.partial();
export type EventTaskLibraryItemPatch = z.infer<typeof EventTaskLibraryItemPatchSchema>;

/** Saved event structure — the whole-event analogue of the task library
 * ("save/rerun events"). Public rows reach every clan's picker; private rows
 * only the owning group's admins. The snapshot itself stays server-side —
 * instantiation happens on the backend. */
export const EventTemplateSummarySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().nullable().optional(),
  source_event_id: z.number().int().nullable().optional(),
  /** Owning group; null = site-wide (saved from a global event). */
  group_id: z.number().int().nullable().optional(),
  visibility: z.enum(EVENT_TASK_VISIBILITIES).default("private"),
  /** Source event's mode — informational; instantiation always yields a
   * standard draft (clan bindings/invites are per-run). */
  mode: z.enum(EVENT_MODES).default("standard"),
  has_bingo: z.boolean().default(false),
  board_size: z.number().int().default(5),
  task_count: z.number().int().default(0),
  team_count: z.number().int().default(0),
  times_used: z.number().int().default(0),
  created_at: z.number().int().nullable().optional(),
  updated_at: z.number().int().nullable().optional(),
});
export type EventTemplateSummary = z.infer<typeof EventTemplateSummarySchema>;

/** GET /event-templates/{id} — summary + picker preview. Preview task `type`
 * is a plain string: old snapshots may carry types the current enum dropped,
 * and a stale preview row must not fail the whole response. */
export const EventTemplateDetailSchema = EventTemplateSummarySchema.extend({
  preview: z.object({
    description: z.string().nullable().optional(),
    formation_mode: z.enum(EVENT_FORMATION_MODES).default("admin_assign"),
    requires_confirmation: z.boolean().default(false),
    submission_policy: z.enum(EVENT_SUBMISSION_POLICIES).default("all"),
    bonus_line_points: z.number().int().default(0),
    bonus_blackout_points: z.number().int().default(0),
    tasks: z.array(
      z.object({
        type: z.string(),
        label: z.string().nullable().optional(),
        target: z.string().nullable().optional(),
        target_value: z.number().int().nullable().optional(),
        points: z.number().int().default(0),
      }),
    ),
    teams: z.array(z.string()),
    /** Saved Discord settings (suggestion #197), as counts only: templates
     * can be public, so no server/channel/role ids. Null when not saved. */
    discord: z
      .object({
        channels: z.number().int().default(0),
        pings: z.number().int().default(0),
        team_channels: z.boolean().default(false),
      })
      .nullable()
      .optional(),
  }),
});
export type EventTemplateDetail = z.infer<typeof EventTemplateDetailSchema>;

/** POST /events/{id}/save-template — upserts per owning group by lower-cased
 * name (re-saving a same-named template updates it, task-library semantics). */
export const EventTemplateSaveInputSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  visibility: z.enum(EVENT_TASK_VISIBILITIES).default("private"),
  /** Carry team names (never members) into the template. */
  include_teams: z.boolean().default(true),
  /** Carry the server, channels, pings and team channel settings (#197). */
  include_discord: z.boolean().optional(),
});
export type EventTemplateSaveInput = z.infer<typeof EventTemplateSaveInputSchema>;

/** POST /event-templates/{id}/instantiate → a fresh standard draft. */
export const EventTemplateInstantiateInputSchema = z.object({
  group_id: z.number().int().nullable(),
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  starts_at: z.number().int().nullable().optional(),
  ends_at: z.number().int().nullable().optional(),
  include_teams: z.boolean().optional(),
  /** Apply the template's saved Discord settings (default true server-side). */
  include_discord: z.boolean().optional(),
});
export type EventTemplateInstantiateInput = z.infer<typeof EventTemplateInstantiateInputSchema>;

export const EventTemplateInstantiateResultSchema = z.object({
  id: z.number().int(),
  /** Tasks that no longer validate (renamed items/NPCs, tightened rules) —
   * skipped on instantiate; their bingo cells survive unbound so the
   * designer can rebind them. */
  skipped_tasks: z.array(
    z.object({
      index: z.number().int(),
      label: z.string(),
      reason: z.string(),
    }),
  ),
  /** What happened to the saved Discord settings; null when there were none
   * (or include_discord was false). `dropped` counts channels/roles the bot
   * no longer sees on the server. */
  discord: z
    .object({
      applied: z.boolean(),
      reason: z.string().nullable().optional(),
      dropped: z.number().int().default(0),
    })
    .nullable()
    .optional(),
});
export type EventTemplateInstantiateResult = z.infer<typeof EventTemplateInstantiateResultSchema>;

/** PATCH /event-templates/{id} — rename / re-describe / re-scope. */
export const EventTemplatePatchSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).nullable().optional(),
  visibility: z.enum(EVENT_TASK_VISIBILITIES).optional(),
});
export type EventTemplatePatch = z.infer<typeof EventTemplatePatchSchema>;

/** One designer cell for PUT /events/{id}/bingo. Exactly one of `task_id`
 * (existing event task) / `library_item_id` (copy a preset into the event's
 * tasks) / `new_task` (create inline) — or none of them for a free cell. */
export const BingoCellInputSchema = z
  .object({
    idx: z.number().int().nonnegative(),
    /** Display label; defaults to the bound task's label ("Free space" for
     * free cells) when omitted. */
    label: z.string().max(255).optional(),
    task_id: z.number().int().optional(),
    library_item_id: z.number().int().optional(),
    new_task: EventTaskInputSchema.optional(),
    /** Points override for a library pick (defaults to the preset's
     * default_points). */
    points: z.number().int().nonnegative().optional(),
  })
  .superRefine((cell, ctx) => {
    const bindings = [cell.task_id, cell.library_item_id, cell.new_task].filter(
      (v) => v != null,
    ).length;
    if (bindings > 1) {
      ctx.addIssue({
        code: "custom",
        message:
          "Each cell takes exactly one of task_id, library_item_id or new_task — or none for a free cell.",
      });
    }
  });
export type BingoCellInput = z.infer<typeof BingoCellInputSchema>;

/** PUT /events/{id}/bingo — replaces the whole board (drafts / not-started
 * events only; the API answers 409 once the event has started). */
export const BingoBoardInputSchema = z
  .object({
    size: z
      .number()
      .int()
      .refine((n) => (EVENT_BOARD_SIZES as readonly number[]).includes(n), {
        message: `size must be one of ${EVENT_BOARD_SIZES.join(", ")}`,
      }),
    cells: z.array(BingoCellInputSchema),
  })
  .superRefine((board, ctx) => {
    if (board.cells.length !== board.size * board.size) {
      ctx.addIssue({
        code: "custom",
        message: `A ${board.size}×${board.size} board needs exactly ${board.size * board.size} cells.`,
      });
      return;
    }
    const idxs = new Set(board.cells.map((c) => c.idx));
    if (
      idxs.size !== board.cells.length ||
      [...idxs].some((i) => i < 0 || i >= board.cells.length)
    ) {
      ctx.addIssue({
        code: "custom",
        message: `Cell idx values must cover 0…${board.cells.length - 1} exactly once.`,
      });
    }
  });
export type BingoBoardInput = z.infer<typeof BingoBoardInputSchema>;

export const EventTeamInputSchema = z.object({
  name: z.string().min(1).max(80),
  /** Required on clan_vs_clan events: the accepted participant clan this
   * team represents. Omit for standard/global events. */
  group_id: z.number().int().optional(),
});
export type EventTeamInput = z.infer<typeof EventTeamInputSchema>;

/** Editable fields of an existing team — cosmetics only (the clan a
 * clan_vs_clan team represents is fixed at create time). `color` is
 * "#rrggbb", or null to reset to the palette default. */
export const EventTeamPatchSchema = z
  .object({
    name: z.string().min(1).max(80).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Color must be "#rrggbb" hex')
      .nullable()
      .optional(),
    /** Board-game piece: an OSRS item id (null clears it). */
    piece_item_id: z.number().int().positive().nullable().optional(),
    /** Short label for the in-game clan-chat badge (web103a). Null resets to
     * the tag derived from the team's name. The charset is what the game's
     * chat font can actually draw — anything else renders as empty boxes in
     * the one place this exists to be read. */
    short_tag: z
      .string()
      .max(8)
      .regex(/^[A-Za-z0-9 ]*$/, "Chat tag can only use letters, numbers and spaces")
      .nullable()
      .optional(),
  })
  .refine(
    (p) =>
      p.name !== undefined ||
      p.color !== undefined ||
      p.piece_item_id !== undefined ||
      p.short_tag !== undefined,
    {
      message: "Provide a name, color, chat tag, and/or piece",
    },
  );
export type EventTeamPatch = z.infer<typeof EventTeamPatchSchema>;

/** Per-name outcomes of the bulk "paste a list of names" roster add. Skipped
 * rows carry a human-readable reason (not tracked / wrong clan / already
 * placed); the endpoint never moves a player between teams. Also the response
 * of POST /events/{id}/signups (managers adding players to a sign-up pool). */
export const EventTeamBulkAddResultSchema = z.object({
  /** `guest`: joined from outside the event's clans (web160a). */
  added: z.array(
    z.object({ id: z.number().int(), name: z.string(), guest: z.boolean().optional() }),
  ),
  skipped: z.array(z.object({ name: z.string(), reason: z.string() })),
});
export type EventTeamBulkAddResult = z.infer<typeof EventTeamBulkAddResultSchema>;

// --- Chat (web96a) -----------------------------------------------------------

/**
 * Threaded messaging. Deliberately generic: a thread is anchored to an
 * arbitrary `(subject_type, subject_id)` and its participants are *parties* —
 * a clan (`group`) spoken for by any of its authorized admins, or one person
 * (`user`). The clan-vs-clan challenge is the first surface; nothing in these
 * types knows about events.
 */
export const CHAT_PARTY_TYPES = ["group", "user"] as const;
export type ChatPartyType = (typeof CHAT_PARTY_TYPES)[number];

/** Thread kinds in the wild. `ChatThreadSchema.kind` deliberately stays a
 * plain string so an older client tolerates a kind it doesn't know; this list
 * is for surfaces that branch on kind (the support widget's inbox rows).
 * web102a adds `staff_dm` (staff↔user DM, bridged with Discord) and
 * `group_notice` (bot-raised per-group config problems). */
export const CHAT_THREAD_KINDS = ["event_invite", "staff_dm", "group_notice"] as const;
export type ChatThreadKind = (typeof CHAT_THREAD_KINDS)[number];

export const CHAT_THREAD_STATUSES = ["open", "locked", "archived"] as const;

/** Typed timeline entries. The wording lives in the client, so rephrasing one
 * never needs a backfill; the backend only stores the code and its nouns. */
export const CHAT_SYSTEM_CODES = [
  "invite_sent",
  "invite_accepted",
  "invite_declined",
  "invite_withdrawn",
  // web119a: staff-hosted clan-vs-clan.
  "clan_withdrew",
  "roster_below_min",
  "clan_dropped",
  "event_activated",
  "event_ended",
  // web102a: staff DMs + group notices.
  "staff_dm_opened",
  "dm_bounced",
  "notice_raised",
  "notice_recurred",
  "notice_resolved",
] as const;
export type ChatSystemCode = (typeof CHAT_SYSTEM_CODES)[number];

/** Hard caps, mirrored from services/chat.py so the composer can enforce them
 * before a round-trip. */
export const CHAT_BODY_MAX_CHARS = 2000;
export const CHAT_MAX_ATTACHMENTS = 4;

export const ChatAttachmentSchema = z.object({
  key: z.string(),
  url: z.string(),
});
export type ChatAttachment = z.infer<typeof ChatAttachmentSchema>;

/** What a client POSTS when attaching an image: only the storage KEY that
 * `POST /uploads/proof` returned. The backend re-derives the URL from it
 * (services/chat.py `normalize_attachments`), so a client can never point a
 * stored row at an arbitrary remote address. Shared by chat messages and
 * ticket replies — one contract, one cap. */
export const AttachmentKeySchema = z.object({ key: z.string().min(1) });
export type AttachmentKey = z.infer<typeof AttachmentKeySchema>;

export const ChatPartyRefSchema = z.object({
  party_type: z.string(),
  party_id: z.number().int(),
  name: z.string().nullable().optional(),
});
export type ChatPartyRef = z.infer<typeof ChatPartyRefSchema>;

/** One entry in a thread. A tombstoned (`deleted`) row keeps its id, author and
 * timestamp so the surrounding conversation still reads correctly, but carries
 * no body or attachments. */
export const ChatMessageSchema = z.object({
  id: z.number().int(),
  thread_id: z.number().int(),
  kind: z.enum(["message", "system"]),
  author_user_id: z.number().int().nullable().optional(),
  author_name: z.string().nullable().optional(),
  party_type: z.string().nullable().optional(),
  party_id: z.number().int().nullable().optional(),
  created_at: z.number().int().nullable().optional(),
  deleted: z.boolean().default(false),
  body: z.string().nullable().optional(),
  attachments: ChatAttachmentSchema.array().default([]),
  system_code: z.string().nullable().optional(),
  system_data: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const ChatMessagePageSchema = z.object({
  messages: ChatMessageSchema.array(),
  has_more: z.boolean().default(false),
});
export type ChatMessagePage = z.infer<typeof ChatMessagePageSchema>;

export const ChatThreadSchema = z.object({
  id: z.number().int(),
  kind: z.string(),
  subject_type: z.string(),
  subject_id: z.number().int(),
  title: z.string().nullable().optional(),
  status: z.enum(CHAT_THREAD_STATUSES),
  created_at: z.number().int().nullable().optional(),
  last_message_at: z.number().int().nullable().optional(),
  unread: z.number().int().default(0),
  participants: ChatPartyRefSchema.extend({
    role: z.string(),
  })
    .array()
    .default([]),
  /** Every party the viewer may speak as — usually one, but somebody who
   * administers BOTH clans in a battle gets both rather than having one
   * silently picked for them. */
  my_parties: ChatPartyRefSchema.array().default([]),
  can_post: z.boolean().default(false),
  is_moderator: z.boolean().default(false),
  last_read_message_id: z.number().int().optional(),
  /** Only on the clan-vs-clan resolver (GET /events/{id}/participants/{gid}/thread). */
  participant_status: z.string().optional(),
  participant_role: z.string().optional(),
});
export type ChatThread = z.infer<typeof ChatThreadSchema>;

// --- Thread delivery (web103a) ----------------------------------------------

/** One person a thread reaches, and what became of their notification DM.
 *
 * `delivery: "none"` is not a failure — it means no DM was ever queued for
 * them. That is the normal state for somebody whose rights come from Discord
 * MANAGE_GUILD (the backend cannot enumerate those users to DM them) and for
 * every member of a party nobody was notifying in the first place. */
export const ChatRecipientSchema = z.object({
  user_id: z.number().int().nullable(),
  name: z.string().nullable(),
  discord_id: z.string().nullable(),
  /** "owner" | "admin" | "event_manager", or null for somebody who was DM'd
   * but holds no current grant (a demoted admin, or a legacy bot-side
   * `authed_users` entry). */
  role: z.string().nullable(),
  delivery: z.enum(["sent", "failed", "pending", "none"]),
  /** When the send was processed, if it was. */
  at: z.number().int().nullable().optional(),
  error: z.string().nullable().optional(),
  attempts: z.number().int().default(0),
});
export type ChatRecipient = z.infer<typeof ChatRecipientSchema>;

/** `reached` counts everyone who can read the thread; the rest describe the
 * DM fan-out only. `missed` therefore stays 0 for a party nobody was
 * notifying, rather than reading as a delivery failure. */
export const ChatDeliveryCountsSchema = z.object({
  reached: z.number().int().default(0),
  sent: z.number().int().default(0),
  failed: z.number().int().default(0),
  pending: z.number().int().default(0),
  missed: z.number().int().default(0),
});
export type ChatDeliveryCounts = z.infer<typeof ChatDeliveryCountsSchema>;

/** One party on the thread with its recipients.
 *
 * `visible` is the redaction switch: names come back for parties the viewer
 * belongs to, and for everything to support staff. Everyone else gets
 * `counts` with an empty `recipients` — a clan-vs-clan host learns the
 * challenged clan was notified without receiving its leadership roster. */
export const ChatDeliveryPartySchema = z.object({
  party_type: z.string(),
  party_id: z.number().int(),
  name: z.string().nullable(),
  role: z.string().nullable(),
  visible: z.boolean().default(false),
  /** Whether the fan-out was aimed at this party at all. False for the host of
   * a clan challenge, who is never DM'd about a message they wrote. */
  dm_target: z.boolean().default(false),
  counts: ChatDeliveryCountsSchema,
  recipients: ChatRecipientSchema.array().default([]),
  /** Names withheld by the per-party cap, not by redaction. */
  hidden: z.number().int().default(0),
});
export type ChatDeliveryParty = z.infer<typeof ChatDeliveryPartySchema>;

/** GET /chat/threads/{id}/delivery — who this conversation reached and what
 * happened to each DM. Same 404-for-non-members gate as the thread itself. */
export const ChatDeliverySchema = z.object({
  thread_id: z.number().int(),
  kind: z.string().nullable().optional(),
  /** False for kinds with no fan-out (a staff DM relays per message), so the
   * UI can say "no notifications are sent for this" instead of implying every
   * recipient was missed. */
  dm_expected: z.boolean().default(false),
  parties: ChatDeliveryPartySchema.array().default([]),
  /** Recipients who resolve to no party on the thread. Staff-only; everyone
   * else sees `others_count` alone. */
  others: ChatRecipientSchema.array().default([]),
  others_count: z.number().int().default(0),
  counts: ChatDeliveryCountsSchema,
});
export type ChatDelivery = z.infer<typeof ChatDeliverySchema>;

// --- Clan-vs-clan participants (Implementation Plan B) -----------------------

/** One clan on a clan-vs-clan event's roster (GET /events/{id}/participants). */
export const EventParticipantSchema = z.object({
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  role: z.enum(EVENT_PARTICIPANT_ROLES),
  status: z.enum(EVENT_PARTICIPANT_STATUSES),
  invited_at: z.number().int().nullable().optional(),
  responded_at: z.number().int().nullable().optional(),
  /** This clan's negotiation thread with the host (web96a), if one exists. */
  thread_id: z.number().int().nullable().optional(),
  unread: z.number().int().default(0),
  /** Staff-hosted events (web119a): the clan's team and its roster size. */
  team_id: z.number().int().nullable().optional(),
  roster_count: z.number().int().nullable().optional(),
});
export type EventParticipant = z.infer<typeof EventParticipantSchema>;

/** One clan the invite finder offers (GET /admin/event-invite-candidates,
 * web119a). `active` = members with loot tracked this month. */
export const EventInviteCandidateSchema = z.object({
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  icon_url: z.string().nullable().optional(),
  members: z.number().int(),
  active: z.number().int(),
  monthly_loot: MoneySchema,
  admins: z.number().int(),
  has_guild: z.boolean(),
  /** This clan's participant status on the event being filled, if any. */
  event_status: z.enum(EVENT_PARTICIPANT_STATUSES).nullable().optional(),
});
export type EventInviteCandidate = z.infer<typeof EventInviteCandidateSchema>;

export const EventInviteCandidatesSchema = z.object({
  rows: z.array(EventInviteCandidateSchema),
  /** Matches before the limit. */
  total: z.number().int(),
});
export type EventInviteCandidates = z.infer<typeof EventInviteCandidatesSchema>;

/** Invitation-inbox entry (GET /events/invitations): a pending invite for a
 * clan the caller administers. */
export const EventInvitationSchema = z.object({
  event: EventSummarySchema,
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  host_group_name: z.string().nullable().optional(),
  invited_at: z.number().int().nullable().optional(),
  /**
   * The negotiation thread with the challenging clan (web96a). Null for
   * invitations sent before chat shipped — opening the invitation page
   * creates one, so the UI links there either way and only hides the
   * unread pill.
   */
  thread_id: z.number().int().nullable().optional(),
  unread: z.number().int().default(0),
});
export type EventInvitation = z.infer<typeof EventInvitationSchema>;

/** Recruiting-banner entry (GET /events/recruiting): a clan-vs-clan event one
 * of the caller's clans participates in, open to member opt-in. */
export const EventRecruitingItemSchema = z.object({
  event: EventSummarySchema,
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
});
export type EventRecruitingItem = z.infer<typeof EventRecruitingItemSchema>;

// --- Sign-up pool (formation_mode === "signup_pool") -------------------------

/** One entry in the sign-up pool (GET /events/{id}/signups): a player who
 * opted in, with their current team placement (null while unassigned) plus the
 * roster-building context an admin sorts on — `ehb` (WOM efficient hours
 * bossed), `total_level`, and `monthly_loot` (current-month GP). The three
 * ability fields are optional/nullable: null means "unknown / never fetched",
 * which the UI renders as "—" rather than 0. */
export const EventSignupSchema = z.object({
  player_id: z.number().int(),
  player_name: z.string(),
  group_id: z.number().int().nullable().optional(),
  group_name: z.string().nullable().optional(),
  team_id: z.number().int().nullable(),
  /** "bulk" = a manager's "Sign up all clan members"; "manual" = a manager
   * added this player by hand (POST /events/{id}/signups). */
  source: z.enum(["web", "discord", "bulk", "manual"]).catch("web"),
  /** A manager added this player from outside the event's clans (web160a). */
  guest: z.boolean().optional(),
  signed_up_at: z.number().int().nullable().optional(),
  ehb: z.number().nullable().optional(),
  total_level: z.number().int().nullable().optional(),
  monthly_loot: MoneySchema.nullable().optional(),
});
export type EventSignup = z.infer<typeof EventSignupSchema>;

/** POST /events/{id}/join response — team_id is null when the event pools
 * sign-ups (`pooled` true) rather than placing immediately. */
export const EventJoinResultSchema = z.object({
  team_id: z.number().int().nullable().optional(),
  pooled: z.boolean().optional(),
});
export type EventJoinResult = z.infer<typeof EventJoinResultSchema>;

/** POST /events/{id}/signups/randomize response. */
export const EventRandomizeResultSchema = z.object({
  assigned: z.number().int(),
  unassigned: z.number().int(),
});
export type EventRandomizeResult = z.infer<typeof EventRandomizeResultSchema>;

/** POST /events/{id}/signups/all-members response — every current clan
 * member signed up in one go. `pooled`: left in the sign-up pool (pool mode);
 * otherwise `placed` of the `added` were dealt onto teams (`unplaced` had no
 * team for their clan). `capped`: the per-call ceiling cut it short — run it
 * again for the rest. */
export const EventSignupAllResultSchema = z.object({
  added: z.number().int(),
  placed: z.number().int(),
  unplaced: z.number().int(),
  pooled: z.boolean(),
  already: z.number().int(),
  skipped_alts: z.number().int(),
  skipped_multi_clan: z.number().int(),
  capped: z.boolean(),
});
export type EventSignupAllResult = z.infer<typeof EventSignupAllResultSchema>;

/** POST /events/{id}/populate-random response — admin scale/testing tool that
 * bulk-fills teams with random active members (balanced, clan-aware). */
export const EventPopulateResultSchema = z.object({
  added: z.number().int(),
  source: z.enum(["group", "global"]),
  teams: z.array(
    z.object({
      team_id: z.number().int(),
      team_name: z.string(),
      added: z.number().int(),
      member_count: z.number().int(),
    }),
  ),
});
export type EventPopulateResult = z.infer<typeof EventPopulateResultSchema>;

/** POST /events/{id}/join (Task 16). `team_id` is required for self_join
 * events with more than one team and forbidden for auto_assign. */
export const EventJoinInputSchema = z.object({
  player_id: z.number().int(),
  team_id: z.number().int().optional(),
  join_code: z.string().max(32).optional(),
});
export type EventJoinInput = z.infer<typeof EventJoinInputSchema>;

/** POST /events/{id}/leave and admin roster add (Task 16). */
export const EventMemberInputSchema = z.object({ player_id: z.number().int() });
export type EventMemberInput = z.infer<typeof EventMemberInputSchema>;

// --------------------------------------------------------------------------
// Support tickets (web21a) — created and answered in Discord, archived here.
// Transcript messages are mirrored from the ticket's Discord channel; the
// channel itself is deleted at close time, so this is the permanent record.
// --------------------------------------------------------------------------

/** "closing" = close requested from the web, bot archive pass pending.
 * "pending" (web102a) = created on the web, Discord channel not provisioned
 * yet — replies stay disabled until the bot flips it to "open". */
export const TicketStatusSchema = z.enum(["pending", "open", "closing", "closed"]);
export type TicketStatus = z.infer<typeof TicketStatusSchema>;

export const TicketTypeSchema = z.enum(["players", "clans", "support", "api_token", "other"]);
export type TicketType = z.infer<typeof TicketTypeSchema>;

export const TicketSummarySchema = z.object({
  ticket_id: z.number().int(),
  type: TicketTypeSchema,
  status: TicketStatusSchema,
  subject: z.string().nullable(),
  created_by: z.number().int(),
  created_by_name: z.string().nullable(),
  claimed_by: z.number().int().nullable(),
  claimed_by_name: z.string().nullable(),
  closed_by: z.number().int().nullable(),
  closed_by_name: z.string().nullable(),
  message_count: z.number().int(),
  date_added: z.number().int().nullable(),
  date_updated: z.number().int().nullable(),
  date_closed: z.number().int().nullable(),
});
export type TicketSummary = z.infer<typeof TicketSummarySchema>;

export const TicketPageSchema = z.object({
  items: z.array(TicketSummarySchema),
  meta: PageMetaSchema,
});
export type TicketPage = z.infer<typeof TicketPageSchema>;

export const TicketAttachmentSchema = z.object({
  filename: z.string(),
  /** /img/tickets/... when mirrored locally; a Discord CDN URL otherwise. */
  url: z.string().nullable(),
  content_type: z.string().nullable().optional(),
  size: z.number().int().nullable().optional(),
});
export type TicketAttachment = z.infer<typeof TicketAttachmentSchema>;

/** Discord user-id → display name, for resolving `<@id>` mentions embedded in
 * mirrored message content. Keyed by Discord id (string); only ids the backend
 * could resolve to a known user are present. Defaults to `{}` for backward
 * compatibility with responses/mocks that predate the field. */
export const MentionMapSchema = z.record(z.string(), z.string()).default({});
export type MentionMap = z.infer<typeof MentionMapSchema>;

export const TicketMessageSchema = z.object({
  id: z.number().int(),
  author_name: z.string(),
  author_user_id: z.number().int().nullable(),
  is_staff: z.boolean(),
  is_bot: z.boolean(),
  kind: z.enum(["message", "system"]),
  content: z.string(),
  attachments: z.array(TicketAttachmentSchema),
  date_sent: z.number().int().nullable(),
  date_edited: z.number().int().nullable(),
});
export type TicketMessage = z.infer<typeof TicketMessageSchema>;

export const TicketDetailSchema = TicketSummarySchema.extend({
  messages: z.array(TicketMessageSchema),
  mentions: MentionMapSchema,
  /** Is the VIEWER in the main DropTracker Discord? `null` = unknown (no
   * linked Discord, or the bot's member cache is stale). Drives the join
   * nudge, which shows only on `false`. */
  discord_member: z.boolean().nullable().optional(),
});
export type TicketDetail = z.infer<typeof TicketDetailSchema>;

export const TicketStatsSchema = z.object({
  open: z.number().int(),
  unclaimed: z.number().int(),
  closed: z.number().int(),
  total: z.number().int(),
  open_by_type: z.record(z.string(), z.number().int()),
});
export type TicketStats = z.infer<typeof TicketStatsSchema>;

export const AdminTicketPageSchema = TicketPageSchema.extend({
  stats: TicketStatsSchema,
});
export type AdminTicketPage = z.infer<typeof AdminTicketPageSchema>;

/** PATCH /admin/tickets/{id} body. */
export const TicketActionInputSchema = z.object({
  action: z.enum(["claim", "unclaim", "close"]),
});
export type TicketActionInput = z.infer<typeof TicketActionInputSchema>;

/* -------------------------------------------------------------------------- */
/* File transfers (web95a) — the unlisted /file-transfer hand-off page         */
/* -------------------------------------------------------------------------- */

/** Who supplied a given version: the transfer's owner, or staff answering it. */
export const TransferUploaderRoleSchema = z.enum(["user", "staff"]);
export type TransferUploaderRole = z.infer<typeof TransferUploaderRoleSchema>;

/** One uploaded revision. Version 1 is always the user's original; staff
 *  replies land as 2, 3, … and every version stays downloadable. */
export const FileTransferVersionSchema = z.object({
  id: z.number().int(),
  version: z.number().int(),
  filename: z.string(),
  content_type: z.string(),
  size_bytes: z.number().int(),
  uploaded_by: z.number().int(),
  uploaded_by_name: z.string().nullable(),
  uploaded_by_role: TransferUploaderRoleSchema,
  /** Whether the backend will serve this inline (an inert type — never SVG or
   *  HTML). Drives whether a "View" affordance is offered next to Download. */
  can_preview: z.boolean(),
  created_at: z.number().int().nullable(),
});
export type FileTransferVersion = z.infer<typeof FileTransferVersionSchema>;

export const FileTransferSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  note: z.string().nullable(),
  owner_user_id: z.number().int(),
  owner_name: z.string().nullable(),
  latest_version: z.number().int(),
  created_at: z.number().int().nullable(),
  updated_at: z.number().int().nullable(),
  /** Retention stamp: 30 days past the NEWEST version, so a staff reply
   *  extends the whole transfer rather than racing the original's expiry. */
  expires_at: z.number().int().nullable(),
  versions: z.array(FileTransferVersionSchema),
});
export type FileTransfer = z.infer<typeof FileTransferSchema>;

/** Both the owner's list and the staff list share this shape; the limits ride
 *  along so the browser cap can't drift from the API's. */
export const FileTransferPageSchema = z.object({
  items: z.array(FileTransferSchema),
  meta: PageMetaSchema,
  max_bytes: z.number().int(),
  retention_days: z.number().int(),
});
export type FileTransferPage = z.infer<typeof FileTransferPageSchema>;

/* -------------------------------------------------------------------------- */
/* Suggestion forum (/suggestions) — threads mirrored two-way with Discord     */
/* -------------------------------------------------------------------------- */

export const SuggestionTypeSchema = z.enum(["suggestion", "bug"]);
export type SuggestionType = z.infer<typeof SuggestionTypeSchema>;

/** "pending" = queued for the Discord bot; "posted" = live forum thread. */
export const SuggestionStatusSchema = z.enum(["pending", "posted", "failed"]);
export type SuggestionStatus = z.infer<typeof SuggestionStatusSchema>;

/** Which side the thread was started on. */
export const SuggestionOriginSchema = z.enum(["web", "discord"]);
export type SuggestionOrigin = z.infer<typeof SuggestionOriginSchema>;

export const SuggestionSummarySchema = z.object({
  id: z.number().int(),
  type: SuggestionTypeSchema,
  title: z.string(),
  status: SuggestionStatusSchema,
  origin: SuggestionOriginSchema,
  is_open: z.boolean(),
  author_name: z.string(),
  author_user_id: z.number().int().nullable(),
  excerpt: z.string(),
  message_count: z.number().int(),
  discord_thread_url: z.string().nullable(),
  created_at: z.number().int().nullable(),
  last_activity_at: z.number().int().nullable(),
});
export type SuggestionSummary = z.infer<typeof SuggestionSummarySchema>;

export const SuggestionPageSchema = z.object({
  items: z.array(SuggestionSummarySchema),
  meta: PageMetaSchema,
});
export type SuggestionPage = z.infer<typeof SuggestionPageSchema>;

export const SuggestionMessageSchema = z.object({
  id: z.number().int(),
  author_name: z.string(),
  author_user_id: z.number().int().nullable(),
  source: SuggestionOriginSchema,
  content: z.string(),
  created_at: z.number().int().nullable(),
  edited_at: z.number().int().nullable(),
});
export type SuggestionMessage = z.infer<typeof SuggestionMessageSchema>;

export const SuggestionDetailSchema = SuggestionSummarySchema.extend({
  body_md: z.string(),
  messages: z.array(SuggestionMessageSchema),
  mentions: MentionMapSchema,
});
export type SuggestionDetail = z.infer<typeof SuggestionDetailSchema>;

/** POST /suggestions body. The title doubles as the Discord thread name. */
export const SuggestionCreateSchema = z.object({
  type: SuggestionTypeSchema,
  title: z.string().trim().min(5).max(100),
  body_md: z.string().trim().min(20).max(4000),
});
export type SuggestionCreate = z.infer<typeof SuggestionCreateSchema>;

/** POST /suggestions/{id}/messages body. */
export const SuggestionReplyCreateSchema = z.object({
  content: z.string().trim().min(2).max(1800),
});
export type SuggestionReplyCreate = z.infer<typeof SuggestionReplyCreateSchema>;

/* -------------------------------------------------------------------------- */
/* Support widget (web102a) — one bottom-right popup federating chat threads   */
/* (event_invite | staff_dm | group_notice), tickets and suggestions behind a  */
/* single inbox (GET /me/inbox), each item carrying its own unread count.      */
/* -------------------------------------------------------------------------- */

/** Ticket bodies are relayed into a Discord channel, so they inherit Discord's
 * practical message budget (2000 minus the relay attribution prefix). */
export const TICKET_BODY_MAX_CHARS = 1800;

/** POST /me/tickets body. One open/pending ticket per user — the backend 409s
 * a second, and the widget disables the CTA when `open_ticket_id` is set. */
export const TicketCreateSchema = z.object({
  type: TicketTypeSchema,
  body: z.string().trim().min(10).max(TICKET_BODY_MAX_CHARS),
});
export type TicketCreate = z.infer<typeof TicketCreateSchema>;

/** Ticket replies accept images through the same key-only upload contract as
 * chat, and the backend enforces the same cap (both go through
 * services/chat.py `normalize_attachments`). */
export const TICKET_MAX_ATTACHMENTS = CHAT_MAX_ATTACHMENTS;

/** POST /tickets/{id}/messages body (participant or staff; ticket must be
 * `open`). Content may be empty when at least one attachment rides along —
 * "here's the screenshot" is a complete reply — but a wholly empty body is
 * rejected here rather than after a round-trip. */
export const TicketReplyCreateSchema = z
  .object({
    content: z.string().trim().max(TICKET_BODY_MAX_CHARS).default(""),
    attachments: AttachmentKeySchema.array().max(TICKET_MAX_ATTACHMENTS).optional(),
  })
  .refine((v) => v.content.length > 0 || (v.attachments?.length ?? 0) > 0, {
    message: "Write a reply or attach an image.",
  });
export type TicketReplyCreate = z.infer<typeof TicketReplyCreateSchema>;

/** The group-notice context embedded on a `group_notice` chat item, from the
 * notice mapping row. `code` and `severity` are open string sets on purpose —
 * emitters grow without a contract change. */
export const InboxNoticeSchema = z.object({
  code: z.string(),
  severity: z.string(),
  status: z.enum(["open", "resolved"]),
  /** Which clan the notice is about. Every notice of a given code shares one
   * title, so without this a staff member reading a list of "DropTracker
   * can't post in your notification channel" rows cannot tell them apart. */
  group_id: z.number().int().nullable().optional(),
  group_name: z.string().nullable().optional(),
});
export type InboxNotice = z.infer<typeof InboxNoticeSchema>;

/** A chat thread the viewer participates in (unread rides on the thread). */
export const InboxChatItemSchema = z.object({
  kind: z.literal("chat"),
  thread: ChatThreadSchema,
  /** Latest non-system message body, truncated server-side. */
  preview: z.string().nullable().optional(),
  /** Present exactly when `thread.kind === "group_notice"`. */
  notice: InboxNoticeSchema.nullable().optional(),
});
export type InboxChatItem = z.infer<typeof InboxChatItemSchema>;

export const InboxTicketItemSchema = z.object({
  kind: z.literal("ticket"),
  ticket: TicketSummarySchema,
  unread: z.number().int().default(0),
  preview: z.string().nullable().optional(),
});
export type InboxTicketItem = z.infer<typeof InboxTicketItemSchema>;

export const InboxSuggestionItemSchema = z.object({
  kind: z.literal("suggestion"),
  suggestion: SuggestionSummarySchema,
  unread: z.number().int().default(0),
});
export type InboxSuggestionItem = z.infer<typeof InboxSuggestionItemSchema>;

export const InboxItemSchema = z.discriminatedUnion("kind", [
  InboxChatItemSchema,
  InboxTicketItemSchema,
  InboxSuggestionItemSchema,
]);
export type InboxItem = z.infer<typeof InboxItemSchema>;

/** GET /me/inbox — sorted by last activity desc, capped server-side. The
 * client still recomputes the badge total from `items` after local patches;
 * `total_unread` is the server's snapshot at fetch time. `open_ticket_id`
 * drives the one-open-ticket CTA state (null when the user may open one). */
export const InboxSchema = z.object({
  items: InboxItemSchema.array(),
  total_unread: z.number().int().default(0),
  open_ticket_id: z.number().int().nullable().optional(),
  /** Viewer in the main Discord? Same contract as `TicketDetail.discord_member`;
   * the new-ticket form uses it before any ticket exists. */
  discord_member: z.boolean().nullable().optional(),
});
export type Inbox = z.infer<typeof InboxSchema>;

/** POST /me/inbox/read-all — marks every surface in the caller's inbox read
 * (chat threads, tickets, suggestions) and reports how many rows moved.
 * `total_unread` is always 0 on success; the client zeroes locally anyway so
 * the launcher badge clears without waiting for the refetch. */
export const InboxReadAllSchema = z.object({
  marked: z.number().int().default(0),
  total_unread: z.number().int().default(0),
});
export type InboxReadAll = z.infer<typeof InboxReadAllSchema>;

// --- Staff surfaces (web102a phases 3–4) ------------------------------------

/** One row from GET /staff/users/search (developer/superadmin only). */
export const StaffUserHitSchema = z.object({
  user_id: z.number().int(),
  discord_id: z.string(),
  display_name: z.string().nullable(),
  avatar_url: z.string().nullable(),
});
export type StaffUserHit = z.infer<typeof StaffUserHitSchema>;

export const StaffUserSearchSchema = z.object({
  items: StaffUserHitSchema.array(),
});
export type StaffUserSearch = z.infer<typeof StaffUserSearchSchema>;

/** POST /staff/chats body — opens (or reopens) the target's single staff_dm
 * thread and posts the opening message; returns the ChatThread payload. */
export const StaffChatCreateSchema = z.object({
  user_id: z.number().int(),
  body: z.string().trim().min(1).max(CHAT_BODY_MAX_CHARS),
});
export type StaffChatCreate = z.infer<typeof StaffChatCreateSchema>;

/** Thread kinds GET /staff/chats will browse (the backend's
 * `_BROWSABLE_KINDS`); anything else is a 400. `event_invite` is the
 * clan-vs-clan view — every CvC negotiation on the site, not just the ones the
 * viewer's own clan is in. */
export const STAFF_CHAT_KINDS = ["staff_dm", "event_invite", "group_notice"] as const;
export type StaffChatKind = (typeof STAFF_CHAT_KINDS)[number];

/**
 * GET /staff/chats?kind= — every thread of one kind, newest activity first.
 *
 * Gotcha worth knowing before wiring a composer to these rows: the LIST does
 * not resolve the viewer's membership, so each item reports `my_parties: []`,
 * `can_post: false`, `is_moderator: false` even for a superadmin who may in
 * fact post. Fetching the same thread by id (`GET /chat/threads/{id}`) seats
 * staff properly. Treat these rows as an index, never as permissions.
 */
export const StaffChatsPageSchema = z.object({
  items: ChatThreadSchema.array(),
  meta: PageMetaSchema,
});
export type StaffChatsPage = z.infer<typeof StaffChatsPageSchema>;

export const GROUP_NOTICE_SEVERITIES = ["info", "minor", "major", "critical"] as const;
export type GroupNoticeSeverity = (typeof GROUP_NOTICE_SEVERITIES)[number];

/** One bot-raised per-group problem (GET /admin/group-notices, superadmin).
 * `notice_status` (not `status`) to keep the field distinct from the embedded
 * chat thread's own status; one row per (group, code), reused across
 * incidents (`raise_count`). Timestamps are unix seconds. */
export const GroupNoticeSchema = z.object({
  id: z.number().int(),
  group_id: z.number().int(),
  group_name: z.string().nullable(),
  code: z.string(),
  severity: z.enum(GROUP_NOTICE_SEVERITIES),
  title: z.string(),
  notice_status: z.enum(["open", "resolved"]),
  thread_id: z.number().int().nullable(),
  first_raised_at: z.number().int().nullable(),
  last_raised_at: z.number().int().nullable(),
  raise_count: z.number().int(),
  resolved_at: z.number().int().nullable(),
  /** Emitter-specific context (channel ids, event ids, …). */
  data: z.unknown().nullable(),
  unread: z.number().int().default(0),
  latest_reply: z.string().nullable(),
  last_message_at: z.number().int().nullable(),
});
export type GroupNotice = z.infer<typeof GroupNoticeSchema>;

export const GroupNoticePageSchema = z.object({
  items: GroupNoticeSchema.array(),
  meta: PageMetaSchema,
  stats: z.object({ open: z.number().int() }),
});
export type GroupNoticePage = z.infer<typeof GroupNoticePageSchema>;

/* -------------------------------------------------------------------------- */
/* Custom group points system (/groups/{id}/points/*)                          */
/* -------------------------------------------------------------------------- */

export const PointRuleSchema = z.object({
  reason: z.string(),
  award: z.number().int(),
  divisor: z.number().int(),
  uses_divisor: z.boolean(),
  description: z.string(),
});
export type PointRule = z.infer<typeof PointRuleSchema>;

export const PointSharingMethodSchema = z.enum(["equal_split", "award_all"]);
export type PointSharingMethod = z.infer<typeof PointSharingMethodSchema>;

export const PetDuplicateModeSchema = z.enum(["none", "all", "selected"]);
export type PetDuplicateMode = z.infer<typeof PetDuplicateModeSchema>;

export const PointsBehaviorSchema = z.object({
  /** The clan's on-switch for its whole points system (awards, boards,
   * profile figures). Points are on every tier, so this is what says a clan
   * uses them. Defaulted so a web deploy before the backend restart parses. */
  points_enabled: z.boolean().default(false),
  stacks_award_points: z.boolean(),
  point_sharing: z.boolean(),
  point_sharing_method: PointSharingMethodSchema,
  points_require_group_only: z.boolean(),
  /** Sub-option of `points_require_group_only`: solo drops earn nothing
   * either, only group content done with another member of the group.
   * Defaulted so a web deploy that lands before the backend restart parses. */
  points_group_content_only: z.boolean().default(false),
  /** Opt-in: drops, pets, collection log slots and PBs recorded from clan chat
   * broadcasts earn clan points (the subject's alone, never split). Defaulted
   * so a web deploy that lands before the backend restart parses. */
  points_from_clan_chat: z.boolean().default(false),
  points_leaderboard_public: z.boolean(),
  /** Boards, Discord commands and notification totals sum every RSN a Discord
   * user has claimed that is currently in the group. Display-only: the ledger
   * stays per-RSN, so flipping it never rewrites a row. Defaulted so a web
   * deploy that lands before the backend restart still parses. */
  points_combine_accounts: z.boolean().default(false),
  /** On: the Discord replies that change points (/add-group-points,
   * /remove-group-points and the "Modify Entry" message menu) are shown only
   * to the admin who acted. Off, the default: they are posted for the whole
   * channel. Defaulted so a web deploy that lands before the backend restart
   * still parses. */
  points_ephemeral_messages: z.boolean().default(false),
  min_submission_pts: z.number().int(),
  max_submission_pts: z.number().int(),
  /** A member earns a pet's "New pets" points once per group. Whether a later
   * copy (a duplicate) also pays: never (default), every pet, or only the
   * pets in `pet_duplicate_pets`. Defaulted so a web deploy that lands before
   * the backend restart still parses. */
  pet_duplicates: PetDuplicateModeSchema.default("none"),
  /** Canonical pet names; only read when `pet_duplicates` is "selected". */
  pet_duplicate_pets: z.array(z.string()).default([]),
  /** Flat points per duplicate; null = what a new copy of that pet pays. */
  pet_duplicate_award: z.number().int().nullable().default(null),
  /** Pets members owned before DropTracker saw them are paid from their stored
   * collection log (when turned on, then hourly). Changed only through
   * `/points/pets/prior-owned`, because turning it on pays out. */
  pet_prior_owned: z.boolean().default(false),
});
export type PointsBehavior = z.infer<typeof PointsBehaviorSchema>;

/** GET/POST /groups/{id}/points/pets/prior-owned: what the previously-owned
 * pets sweep pays (preview) or paid (after turning it on). */
export const PriorOwnedPetsResultSchema = z.object({
  enabled: z.boolean(),
  members: z.number().int(),
  awards: z.number().int(),
  points: z.number().int(),
  by_pet: z.array(
    z.object({
      pet: z.string(),
      item_id: z.number().int(),
      members: z.number().int(),
      points_each: z.number().int(),
    }),
  ),
});
export type PriorOwnedPetsResult = z.infer<typeof PriorOwnedPetsResultSchema>;

export const PointSeasonSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  start_at: z.string().nullable(),
  end_at: z.string().nullable(),
  active: z.boolean(),
});
export type PointSeason = z.infer<typeof PointSeasonSchema>;

export const PointsSettingsSchema = z.object({
  enabled: z.boolean(),
  rules: z.array(PointRuleSchema),
  behavior: PointsBehaviorSchema,
  seasons: z.array(PointSeasonSchema),
});
export type PointsSettings = z.infer<typeof PointsSettingsSchema>;

export const PointModSchema = z.object({
  id: z.number().int(),
  item_id: z.number().int().nullable(),
  item_name: z.string().nullable(),
  npc_id: z.number().int().nullable(),
  npc_name: z.string().nullable(),
  event_type: z.string(),
  award: z.number().int(),
  divisor: z.number().int(),
  description: z.string(),
  can_modify: z.boolean(),
});
export type PointMod = z.infer<typeof PointModSchema>;

export const PointListTypeSchema = z.enum(["blacklist", "whitelist", "no_split"]);
export type PointListType = z.infer<typeof PointListTypeSchema>;

export const PointListEntrySchema = z.object({
  id: z.number().int(),
  list_type: PointListTypeSchema,
  item_id: z.number().int().nullable(),
  item_name: z.string().nullable(),
  npc_id: z.number().int().nullable(),
  npc_name: z.string().nullable(),
});
export type PointListEntry = z.infer<typeof PointListEntrySchema>;

/** GET /groups/{id}/points/item-sources — the NPCs an item is known to drop
 * from, for the list editor's "only from these sources" picker. Same resolver
 * and row shape the event task form uses; one entry per row becomes one list
 * row, because the matcher ANDs a row's item and NPC. */
export const PointItemSourcesSchema = z.object({
  item_id: z.number().int(),
  item_name: z.string(),
  total: z.number().int(),
  npcs: EventItemSourceNpcSchema.array(),
});
export type PointItemSources = z.infer<typeof PointItemSourcesSchema>;

export const PointBoostSchema = z.object({
  id: z.number().int(),
  start_at: z.string(),
  end_at: z.string(),
  event_type: z.string(),
  target_type: z.enum(["any", "item", "npc"]),
  target_id: z.number().int().nullable(),
  target_name: z.string().nullable(),
  target_ids: z.array(z.number().int()).default([]),
  target_names: z.array(z.string()).default([]),
  operation: z.enum(["multiply", "add", "set", "add_per_member"]),
  operation_value: z.number().int(),
  description: z.string(),
  active: z.boolean(),
});
export type PointBoost = z.infer<typeof PointBoostSchema>;

export const PointsHistoryEntrySchema = z.object({
  id: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  amount: z.number().int(),
  reason: z.string(),
  manual: z.boolean(),
  /** Paid by an event's clan-point awards (web114a): which event, and for
   * placement or participation. Null/absent for every other award. */
  event_id: z.number().int().nullable().optional(),
  event_award: z.enum(["placement", "participation"]).nullable().optional(),
  date: z.string().nullable(),
});
export type PointsHistoryEntry = z.infer<typeof PointsHistoryEntrySchema>;

export const PointsHistoryPageSchema = z.object({
  entries: z.array(PointsHistoryEntrySchema),
  meta: PageMetaSchema,
});
export type PointsHistoryPage = z.infer<typeof PointsHistoryPageSchema>;

export const PointsLeaderboardAccountSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  points: z.number().int(),
});
export type PointsLeaderboardAccount = z.infer<typeof PointsLeaderboardAccountSchema>;

export const PointsLeaderboardEntrySchema = z.object({
  /** Rank on the FULL board — a search narrows the list without re-ranking. */
  rank: z.number().int(),
  /** The account the row is shown under: the top-scoring one behind it. */
  id: z.number().int(),
  name: z.string(),
  points: z.number().int(),
  /** Every nameable account behind `points`: one on a per-RSN board, several
   * when the group combines a Discord user's RSNs. A hidden account counts
   * towards the total but is never listed, so this can sum to less. */
  accounts: z.array(PointsLeaderboardAccountSchema).default([]),
});
export type PointsLeaderboardEntry = z.infer<typeof PointsLeaderboardEntrySchema>;

export const PointsLeaderboardSchema = z.object({
  period: z.string(),
  group_id: z.number().int(),
  group_name: z.string(),
  /** Rows are Discord users (RSNs summed) rather than single RSNs. */
  combined: z.boolean().default(false),
  /** The search the backend applied (trimmed), echoed back. */
  query: z.string().default(""),
  entries: z.array(PointsLeaderboardEntrySchema),
  seasons: z.array(PointSeasonSchema),
  meta: PageMetaSchema,
});
export type PointsLeaderboard = z.infer<typeof PointsLeaderboardSchema>;

/** One clan a player stands in, as their profile quotes it. */
export const PlayerGroupStandingSchema = z.object({
  group_id: z.number().int(),
  group_name: z.string(),
  points: z.number().int(),
  rank: z.number().int(),
  /** Entries on that clan's all-time board. */
  ranked: z.number().int(),
  /** The standing sums the Discord user's RSNs in that clan. */
  combined: z.boolean(),
});
export type PlayerGroupStanding = z.infer<typeof PlayerGroupStandingSchema>;

/** GET /players/{id}/group-points: the player's clan points, for profiles.
 * Only clans with points switched on appear, and members-only boards only to
 * their members. `featured` is the clan to show: one the viewer shares with
 * the player (`reason: "shared"`), else their best placing (`"best"`). Null
 * means show no points at all. */
export const PlayerGroupPointsSchema = z.object({
  player_id: z.number().int(),
  featured: PlayerGroupStandingSchema.extend({
    reason: z.enum(["shared", "best"]),
    month_points: z.number().int(),
    month_rank: z.number().int().nullable(),
  }).nullable(),
  groups: z.array(PlayerGroupStandingSchema),
});
export type PlayerGroupPoints = z.infer<typeof PlayerGroupPointsSchema>;

export const PointsAdjustResultSchema = z.object({
  entry_id: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string(),
  amount: z.number().int(),
  new_total: z.number().int(),
});
export type PointsAdjustResult = z.infer<typeof PointsAdjustResultSchema>;

// --- Event message layouts (web66a) ---------------------------------------
// The Components-V2 block DSL rendered by the bot for event Discord messages
// (backend services/event_message_layouts.py). Groups customize per-type
// layouts (event_id 0) and events may carry one-event overrides; resolution
// at send time is event -> group -> system default.

export const EVENT_LAYOUT_BLOCK_TYPES = [
  "text",
  "section",
  "separator",
  "standings",
  "buttons",
] as const;
export type EventLayoutBlockType = (typeof EVENT_LAYOUT_BLOCK_TYPES)[number];

export const EventLayoutButtonSchema = z.object({
  label: z.string().min(1).max(80),
  /** URL button: http(s) or `{token}`-bearing. Absent on launch buttons. */
  url: z.string().max(500).optional(),
  /** Launch button: opens the Discord Activity deep-linked to the event. */
  launch: z.boolean().optional(),
  /** Optional in-app screen for launch buttons (e.g. "review"). */
  view: z.string().max(32).optional(),
});
export type EventLayoutButton = z.infer<typeof EventLayoutButtonSchema>;

export const EventLayoutBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), content: z.string().min(1).max(2000) }),
  z.object({
    type: z.literal("section"),
    content: z.string().min(1).max(2000),
    thumbnail: z.string().max(500).nullish(),
  }),
  z.object({ type: z.literal("separator") }),
  z.object({
    type: z.literal("standings"),
    limit: z.number().int().min(1).max(25).nullish(),
    title: z.string().max(200).nullish(),
  }),
  z.object({
    type: z.literal("buttons"),
    buttons: z.array(EventLayoutButtonSchema).min(1).max(5),
  }),
]);
export type EventLayoutBlock = z.infer<typeof EventLayoutBlockSchema>;

export const EventMessageLayoutSchema = z.object({
  message_type: z.string(),
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  blocks: z.array(EventLayoutBlockSchema),
});
export type EventMessageLayout = z.infer<typeof EventMessageLayoutSchema>;

/** PUT body for both the group-level and per-event layout endpoints. */
export const EventMessageLayoutInputSchema = z.object({
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a hex color like #FFD700")
    .nullable()
    .optional(),
  blocks: z.array(EventLayoutBlockSchema).min(1).max(15),
});
export type EventMessageLayoutInput = z.infer<typeof EventMessageLayoutInputSchema>;

export const GroupEventLayoutsResponseSchema = z.object({
  layouts: z.array(
    z.object({
      message_type: z.string(),
      /** The group's own layout, or null when it uses the default. */
      custom: EventMessageLayoutSchema.nullable(),
      /** The system default (template group 1 row, else code default). */
      default: EventMessageLayoutSchema,
    }),
  ),
});
export type GroupEventLayoutsResponse = z.infer<typeof GroupEventLayoutsResponseSchema>;

export const EventLayoutsResponseSchema = z.object({
  layouts: z.array(
    z.object({
      message_type: z.string(),
      /** This event's override, or null when it follows the group. */
      override: EventMessageLayoutSchema.nullable(),
      /** What the event renders without an override (group -> default). */
      effective: EventMessageLayoutSchema,
    }),
  ),
});
export type EventLayoutsResponse = z.infer<typeof EventLayoutsResponseSchema>;

/** What one event's messages would say as saved now, for the editor's preview. */
export const EventMessagePreviewSchema = z.object({
  types: z.record(
    z.string(),
    z.object({
      /** Token -> its text, or null when the message leaves that line out.
       * A token missing here falls back to the generic sample. */
      values: z.record(z.string(), z.string().nullable()),
      /** Tokens in `values` whose text is made up (not known yet). */
      example: z.array(z.string()),
      standings: z
        .object({
          text: z.string(),
          example: z.boolean(),
          /** Set where the sender overrides the block's own row count. */
          limit: z.number().int().nullable(),
        })
        .nullable(),
    }),
  ),
  footer: z.string().nullable(),
  banner_url: z.string().nullable(),
});
export type EventMessagePreview = z.infer<typeof EventMessagePreviewSchema>;

export const EventLayoutTokenDocSchema = z.object({
  token: z.string(),
  help: z.string(),
  sample: z.string(),
});
export type EventLayoutTokenDoc = z.infer<typeof EventLayoutTokenDocSchema>;

export const EventLayoutTypeMetaSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** Display grouping: Lifecycle / Progress / Loot Sweep / Board game / … */
  group: z.string(),
  description: z.string(),
  /** Whether the sender passes real standings to this type's layout. */
  supports_standings: z.boolean(),
  tokens: z.array(EventLayoutTokenDocSchema),
});
export type EventLayoutTypeMeta = z.infer<typeof EventLayoutTypeMetaSchema>;

export const EventLayoutMetaSchema = z.object({
  types: z.array(EventLayoutTypeMetaSchema),
  limits: z.record(z.string(), z.number()),
  sample_standings: z.array(z.object({ name: z.string(), score: z.number() })),
  schema_version: z.number().int(),
});
export type EventLayoutMeta = z.infer<typeof EventLayoutMetaSchema>;

/** Staff: the site-wide event message layouts (template group 1). `builtin` is
 * the code default the resolver falls back to when no row is stored. */
export const EventLayoutDefaultEntrySchema = z.object({
  message_type: z.string(),
  template: EventMessageLayoutSchema.nullable(),
  builtin: EventMessageLayoutSchema,
  /** Groups with their own layout for this type. */
  custom_count: z.number().int(),
  /** …of which are sent theirs instead of the default (plan includes it). */
  override_count: z.number().int(),
});
export type EventLayoutDefaultEntry = z.infer<typeof EventLayoutDefaultEntrySchema>;

export const EventLayoutDefaultsResponseSchema = z.object({
  layouts: z.array(EventLayoutDefaultEntrySchema),
});
export type EventLayoutDefaultsResponse = z.infer<typeof EventLayoutDefaultsResponseSchema>;

/* ---------------------------------------------------------------------------
 * Notification Components-V2 layouts (backend services/component_layout.py).
 *
 * The same block DSL as the event layouts above, with `media` added for the
 * screenshot gallery a notification wants and an event does not, and without
 * `standings`. A group either sends a notification type as an embed or as
 * these components — Discord refuses a message carrying both — so each type
 * carries an `active` flag rather than applying the moment it is saved.
 */

export const NOTIFICATION_LAYOUT_BLOCK_TYPES = [
  "text",
  "section",
  "separator",
  "media",
  "buttons",
] as const;
export type NotificationLayoutBlockType = (typeof NOTIFICATION_LAYOUT_BLOCK_TYPES)[number];

/** Link buttons only: an interactive style would need a handler the bot has
 * no way to provide for a user-authored template. */
export const NotificationLayoutButtonSchema = z.object({
  label: z.string().min(1).max(80),
  url: z.string().max(500),
});
export type NotificationLayoutButton = z.infer<typeof NotificationLayoutButtonSchema>;

export const NotificationLayoutBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), content: z.string().min(1).max(3500) }),
  z.object({
    type: z.literal("section"),
    content: z.string().min(1).max(3500),
    thumbnail: z.string().max(500).nullish(),
  }),
  z.object({
    type: z.literal("separator"),
    divider: z.boolean().nullish(),
    spacing: z.enum(["small", "large"]).nullish(),
  }),
  z.object({ type: z.literal("media"), urls: z.array(z.string().max(500)).min(1).max(10) }),
  z.object({
    type: z.literal("buttons"),
    buttons: z.array(NotificationLayoutButtonSchema).min(1).max(5),
  }),
]);
export type NotificationLayoutBlock = z.infer<typeof NotificationLayoutBlockSchema>;

export const NotificationLayoutSchema = z.object({
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  blocks: z.array(NotificationLayoutBlockSchema),
});
export type NotificationLayout = z.infer<typeof NotificationLayoutSchema>;

/** PUT body. `active` is what changes production behaviour, so it travels with
 * the layout rather than living on a second endpoint that could disagree. */
export const NotificationLayoutInputSchema = z.object({
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a hex color like #c8aa6e")
    .nullable()
    .optional(),
  blocks: z.array(NotificationLayoutBlockSchema).min(1).max(30),
  active: z.boolean().optional(),
});
export type NotificationLayoutInput = z.infer<typeof NotificationLayoutInputSchema>;

export const NotificationLayoutEntrySchema = z.object({
  notification_type: z.string(),
  /** The group's authored layout, or null when it has never saved one. */
  custom: NotificationLayoutSchema.nullable(),
  /** Whether this type actually sends as components right now. */
  active: z.boolean(),
  /** The shipped starting point the editor seeds from. */
  default: NotificationLayoutSchema,
  updated_at: z.string().nullable(),
});
export type NotificationLayoutEntry = z.infer<typeof NotificationLayoutEntrySchema>;

export const GroupNotificationLayoutsResponseSchema = z.object({
  /** False for a group without the `custom_embeds` entitlement: the editor is read-only
   * there because the send path would ignore anything saved. */
  enabled: z.boolean(),
  layouts: z.array(NotificationLayoutEntrySchema),
});
export type GroupNotificationLayoutsResponse = z.infer<
  typeof GroupNotificationLayoutsResponseSchema
>;

export const NotificationLayoutTokenDocSchema = z.object({
  token: z.string(),
  help: z.string(),
  sample: z.string(),
  /** Frequently absent in production (no screenshot, no render, no points).
   * The preview blanks these to show the sparse message. */
  optional: z.boolean(),
});
export type NotificationLayoutTokenDoc = z.infer<typeof NotificationLayoutTokenDocSchema>;

export const NotificationLayoutTypeMetaSchema = z.object({
  key: z.string(),
  label: z.string(),
  group: z.string(),
  description: z.string(),
  tokens: z.array(NotificationLayoutTokenDocSchema),
});
export type NotificationLayoutTypeMeta = z.infer<typeof NotificationLayoutTypeMetaSchema>;

export const NotificationLayoutMetaSchema = z.object({
  types: z.array(NotificationLayoutTypeMetaSchema),
  limits: z.record(z.string(), z.number()),
});
export type NotificationLayoutMeta = z.infer<typeof NotificationLayoutMetaSchema>;

export const SavedNotificationLayoutSchema = z.object({
  notification_type: z.string(),
  layout: NotificationLayoutSchema,
  active: z.boolean(),
});
export type SavedNotificationLayout = z.infer<typeof SavedNotificationLayoutSchema>;

/* ------------------------------------------------------------------ */
/* Hall of Fame layouts (hall_of_fame entitlement)                      */
/* ------------------------------------------------------------------ */
/** The boss messages the Hall of Fame keeps edited in a group's channel.
 * Same block DSL as notification layouts (backend services/hof_layout.py) plus
 * a `leaderboard` block, and `each_mode` on any block: repeat it once per raid
 * mode, with that mode's numbers. `delve` (deepest Doom of Mokhaiotl delve)
 * only has rows on the Doom message. */
export const HOF_LEADERBOARD_BOARDS = ["pb", "kc", "loot_month", "loot_all", "delve"] as const;
export type HofLeaderboardBoard = (typeof HOF_LEADERBOARD_BOARDS)[number];

const hofEachMode = { each_mode: z.boolean().nullish() };

export const HofLayoutBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), content: z.string().min(1).max(3500), ...hofEachMode }),
  z.object({
    type: z.literal("section"),
    content: z.string().min(1).max(3500),
    thumbnail: z.string().max(500).nullish(),
    ...hofEachMode,
  }),
  z.object({
    type: z.literal("separator"),
    divider: z.boolean().nullish(),
    spacing: z.enum(["small", "large"]).nullish(),
    ...hofEachMode,
  }),
  z.object({
    type: z.literal("media"),
    urls: z.array(z.string().max(500)).min(1).max(10),
    ...hofEachMode,
  }),
  z.object({
    type: z.literal("buttons"),
    buttons: z.array(NotificationLayoutButtonSchema).min(1).max(5),
    ...hofEachMode,
  }),
  z.object({
    type: z.literal("leaderboard"),
    board: z.enum(HOF_LEADERBOARD_BOARDS),
    /** null = the group's "Number of PBs to display" setting. */
    count: z.number().int().min(1).max(10).nullish(),
    title: z.string().max(500).nullish(),
    line: z.string().max(500).nullish(),
    bracket: z.string().max(500).nullish(),
    empty: z.string().max(500).nullish(),
    ...hofEachMode,
  }),
]);
export type HofLayoutBlock = z.infer<typeof HofLayoutBlockSchema>;

export const HofLayoutSchema = z.object({
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  blocks: z.array(HofLayoutBlockSchema),
});
export type HofLayout = z.infer<typeof HofLayoutSchema>;

export const HofLayoutInputSchema = z.object({
  accent_color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Accent must be a hex color like #c8aa6e")
    .nullable()
    .optional(),
  blocks: z.array(HofLayoutBlockSchema).min(1).max(30),
  active: z.boolean().optional(),
});
export type HofLayoutInput = z.infer<typeof HofLayoutInputSchema>;

export const GroupHofLayoutResponseSchema = z.object({
  /** The hall_of_fame entitlement: false means saving is refused. */
  enabled: z.boolean(),
  custom: HofLayoutSchema.nullable(),
  /** Whether the channel is built from `custom` right now. */
  active: z.boolean(),
  default: HofLayoutSchema,
  updated_at: z.string().nullable(),
  /** The group's Hall of Fame bosses (message names), for the preview picker. */
  bosses: z.array(z.string()),
  /** False while the retiring Hall of Fame bot still posts for this group:
   * it owns none of the boss/item emoji, so it leaves them out. */
  emoji_supported: z.boolean(),
});
export type GroupHofLayoutResponse = z.infer<typeof GroupHofLayoutResponseSchema>;

export const SavedHofLayoutSchema = z.object({
  ok: z.boolean().optional(),
  layout: HofLayoutSchema,
  active: z.boolean(),
});
export type SavedHofLayout = z.infer<typeof SavedHofLayoutSchema>;

const HofTokenDocSchema = z.object({ token: z.string(), help: z.string() });

export const HofLayoutMetaSchema = z.object({
  block_types: z.array(z.string()),
  boards: z.array(
    z.object({
      key: z.enum(HOF_LEADERBOARD_BOARDS),
      label: z.string(),
      help: z.string(),
      value: z.string(),
      default_line: z.string(),
    }),
  ),
  token_groups: z.array(z.object({ label: z.string(), tokens: z.array(HofTokenDocSchema) })),
  row_tokens: z.array(HofTokenDocSchema),
  default_bracket: z.string(),
  limits: z.record(z.string(), z.number()),
  /** The bot's own boss/item glyphs, placeable as {emoji:name}. */
  emojis: z.array(
    z.object({
      name: z.string(),
      label: z.string(),
      kind: z.string(),
      id: z.string(),
    }),
  ),
  default_layout: HofLayoutSchema,
});
export type HofLayoutMeta = z.infer<typeof HofLayoutMetaSchema>;

/** A rendered Components V2 component, as the bot would send it. Loose on
 * purpose: the preview draws what it recognises and skips the rest. */
export type HofRenderedComponent = {
  type: number;
  content?: string;
  divider?: boolean;
  spacing?: number;
  accent_color?: number;
  components?: HofRenderedComponent[];
  accessory?: { type: number; media?: { url: string } };
  items?: { media: { url: string } }[];
  label?: string;
  url?: string;
};
const HofRenderedComponentSchema: z.ZodType<HofRenderedComponent> = z.lazy(() =>
  z
    .object({
      type: z.number(),
      content: z.string().optional(),
      divider: z.boolean().optional(),
      spacing: z.number().optional(),
      accent_color: z.number().optional(),
      components: z.array(HofRenderedComponentSchema).optional(),
      accessory: z
        .object({ type: z.number(), media: z.object({ url: z.string() }).optional() })
        .optional(),
      items: z.array(z.object({ media: z.object({ url: z.string() }) })).optional(),
      label: z.string().optional(),
      url: z.string().optional(),
    })
    .passthrough(),
);

export const HofLayoutPreviewSchema = z.union([
  z.object({ ok: z.literal(false), errors: z.array(z.string()) }),
  z.object({
    ok: z.literal(true),
    boss: z.string(),
    bosses: z.array(z.string()),
    /** null when the boss is unknown (see `message`) or nothing would render. */
    payload: z
      .object({ flags: z.number(), components: z.array(HofRenderedComponentSchema) })
      .nullable(),
    /** True when the draft could not be fitted and the default was drawn. */
    used_default: z.boolean(),
    message: z.string().optional(),
  }),
]);
export type HofLayoutPreview = z.infer<typeof HofLayoutPreviewSchema>;

/** Staff: the site-wide starting layouts (template group 1) a group's builder
 * copies when it switches a type to components. Never sent themselves. */
export const NotificationLayoutDefaultEntrySchema = z.object({
  notification_type: z.string(),
  template: NotificationLayoutSchema.nullable(),
  /** The code default, used while no template is stored. */
  builtin: NotificationLayoutSchema,
  /** Groups that already saved their own layout — a new default misses them. */
  custom_count: z.number().int(),
  /** Groups sending this type as components right now. */
  live_count: z.number().int(),
});
export type NotificationLayoutDefaultEntry = z.infer<typeof NotificationLayoutDefaultEntrySchema>;

export const NotificationLayoutDefaultsResponseSchema = z.object({
  layouts: z.array(NotificationLayoutDefaultEntrySchema),
});
export type NotificationLayoutDefaultsResponse = z.infer<
  typeof NotificationLayoutDefaultsResponseSchema
>;

/* ---------------------------------------------------------------------------
 * Recaps ("Wrapped") — monthly and annual cards.
 *
 * GP values are plain integers here, not the `MoneySchema` envelope used
 * elsewhere. A recap snapshot is a frozen archive: storing a pre-formatted
 * string alongside every number would bake today's formatting into rows we
 * intend to keep for years, so formatting stays a presentation concern.
 *
 * Everything optional is optional on purpose. Cards are added over time under a
 * rising `schema_version`, and old rows keep the shape they were written with —
 * a reader that finds a key missing must omit that card, never fail. Same rule
 * for zero counts on the "recently started capturing this" sources (pets,
 * quests, deaths, diaries): 0 there means "not captured", not "none happened".
 * ------------------------------------------------------------------------- */
export const RecapSubjectSchema = z.object({
  id: z.number().int(),
  name: z.string().nullable().optional(),
  /**
   * Player cards only: the clans this player belongs to, capped at two. The
   * infrastructure groups (the config template and the everyone-group) are
   * excluded server-side, so anything here is a real clan.
   */
  groups: z.array(z.object({ id: z.number().int(), name: z.string() })).optional(),
});

export const RecapEntrySchema = z.object({
  item_id: z.number().int().optional(),
  npc_id: z.number().int().optional(),
  name: z.string(),
  loot: z.number(),
  drops: z.number().int().optional(),
  quantity: z.number().int().optional(),
  kills: z.number().int().optional(),
  /**
   * Who received the most of this item by value, on group cards only — a player
   * card's items were all received by the subject, so attribution is stripped
   * there rather than repeating their name once per item.
   *
   * Absent when the period's rows can't name one person honestly: `receivers > 1`
   * means several clanmates got it and the top one didn't get it all, and across
   * an annual fold it's dropped the moment two months disagree on who got it.
   * Read the pair together — a name with `receivers: 1` is the only case where
   * "X got this" is a true statement.
   */
  receiver: z.object({ player_id: z.number().int(), name: z.string() }).optional(),
  receivers: z.number().int().optional(),
});
export type RecapEntry = z.infer<typeof RecapEntrySchema>;

export const RecapBiggestDropSchema = z.object({
  drop_id: z.number().int(),
  player_id: z.number().int(),
  player_name: z.string().nullable(),
  item_id: z.number().int().nullable(),
  item_name: z.string().nullable(),
  npc_id: z.number().int().nullable(),
  npc_name: z.string().nullable(),
  value: z.number(),
  quantity: z.number().int(),
  total_value: z.number(),
  date: z.string().nullable(),
  /** Frozen at generation time — the pruner deletes sub-1M screenshots at 30d. */
  image_url: z.string().nullable(),
  /** Populated from web76a onward; null for older drops and untracked sources. */
  kill_count: z.number().int().nullable(),
});

export const RecapSuperlativeSchema = z.object({
  player_id: z.number().int(),
  name: z.string().nullable(),
  count: z.number().int(),
});

export const RecapSchema = z.object({
  scope: z.enum(["group", "player"]),
  subject: RecapSubjectSchema.nullable().optional(),
  period: z.string(),
  schema_version: z.number().int(),
  generated_at: z.string().nullable().optional(),

  totals: z.object({
    /** Headline figure, from the Redis monthly board — matches the leaderboard. */
    loot: z.number().optional(),
    /** Same figure via the hourly rollup; kept so drift is visible, not silent. */
    loot_rollup: z.number().optional(),
    drops: z.number().int().optional(),
    unique_items: z.number().int().optional(),
    /** null when the NPC rollup has no coverage for the period — omit the card. */
    unique_npcs: z.number().int().nullable().optional(),
    members_active: z.number().int().optional(),
    members_total: z.number().int().optional(),
    /**
     * Efficient hours bossed *gained* in the period, harvested from Wise Old
     * Man (web83a). Absent — not zero — for any subject the harvest hasn't
     * reached, and absent on every card written before web83a.
     */
    ehb: z.number().optional(),
    /** Last month's EHB over the same roster, for the movement chip. */
    previous_ehb: z.number().optional(),
    /** Group cards from web154a, when the clan's Wise Old Man gains were
     *  harvested: XP, levels and boss kills gained, EHP and clues. */
    xp: z.number().optional(),
    levels: z.number().optional(),
    kills: z.number().optional(),
    ehp: z.number().optional(),
    clues: z.number().optional(),
  }),

  rank: z
    .object({
      position: z.number().int().nullable(),
      of: z.number().int().nullable(),
      percentile: z.number().nullable().optional(),
      previous_loot: z.number().optional(),
      /** Score the rank came from (WOM-roster scoped, so ≠ totals.loot). */
      board_loot: z.number().nullable().optional(),
      /**
       * Player cards: last month's placing and board size. Deliberately not
       * pre-differenced — the board grows, so subtracting positions would report
       * a player who held still as having fallen. State both, difference neither.
       */
      previous_position: z.number().int().nullable().optional(),
      previous_of: z.number().int().nullable().optional(),
      /**
       * Player cards for a synced non-regular game mode (suggestion #268): the
       * rank among players of that exact mode, hidden players excluded, same
       * as the leaderboard's `?type=` pills. Absent for regular accounts and
       * players whose mode is unknown.
       */
      account_type: z.string().optional(),
      mode_position: z.number().int().nullable().optional(),
      mode_of: z.number().int().nullable().optional(),
      mode_percentile: z.number().nullable().optional(),
      mode_previous_position: z.number().int().nullable().optional(),
      mode_previous_of: z.number().int().nullable().optional(),
    })
    .optional(),

  top_items: z.array(RecapEntrySchema).default([]),
  top_npcs: z.array(RecapEntrySchema).default([]),
  /** False when player_npc_hourly_totals has no rows for the period. */
  npc_data_available: z.boolean().optional(),
  /** Annual only: how many of the folded months had NPC coverage. */
  npc_months_covered: z.number().int().optional(),
  /**
   * Group cards: the clan's "Minimum item value" (GP) when it was set. Every
   * loot figure on the card then counts only items worth at least this each.
   * Absent when the card counts every item.
   */
  item_floor: z.number().optional(),
  /** Annual only: the folded months were counted with different floors. */
  item_floor_mixed: z.boolean().optional(),

  activity: z
    .object({
      by_hour: z.array(z.number()).optional(),
      by_weekday: z.array(z.number()).optional(),
      /** "active_hours" — by_hour[h] = days active at h:00 UTC, by_weekday[d] =
       *  hours active on that weekday. Absent on older snapshots, which summed
       *  GP instead and must not be shown as play time. */
      weight: z.string().optional(),
    })
    .optional(),

  biggest_drop: RecapBiggestDropSchema.nullable().optional(),
  achievements: z.record(z.string(), z.number()).optional(),

  /** Group cards only. */
  top_members: z
    .array(
      z.object({
        player_id: z.number().int(),
        name: z.string().nullable(),
        loot: z.number(),
        previous_loot: z.number().optional(),
      }),
    )
    .optional(),
  superlatives: z.record(z.string(), RecapSuperlativeSchema.nullable()).optional(),
  /**
   * Group cards built from web154a on (suggestion #224): the top three in every
   * standout category, plus the clan's XP leaders by skill and kill leaders by
   * boss. Absent on older cards, which fall back to `superlatives`.
   */
  standouts: StandoutsSchema.optional(),
  /** Group cards from web154a: the month's pets, newest first. */
  new_pets: z
    .array(
      z.object({
        player_id: z.number().int(),
        name: z.string().nullable().optional(),
        item_id: z.number().int().nullable().optional(),
        pet: z.string().nullable().optional(),
        date: z.string().nullable().optional(),
      }),
    )
    .optional(),

  /** Annual only. */
  by_month: z.array(z.object({ period: z.string(), loot: z.number() })).optional(),
  peak_month: z.object({ period: z.string(), loot: z.number() }).nullable().optional(),
  months_covered: z.array(z.string()).optional(),
});
export type Recap = z.infer<typeof RecapSchema>;

export const RecapIndexSchema = z.object({
  scope: z.enum(["group", "player"]),
  subject_id: z.number().int(),
  periods: z.array(
    z.object({
      period: z.string(),
      kind: z.enum(["month", "year"]),
      generated_at: z.string().nullable(),
    }),
  ),
});
export type RecapIndex = z.infer<typeof RecapIndexSchema>;

/* -------------------------------------------------------------------------- */
/* Clan Log — the group unique-completion board                               */
/* -------------------------------------------------------------------------- */

/** One catalogued slot, and the group's claim on it (if any). */
export const ClanLogItemSchema = z.object({
  item_id: z.number().int(),
  name: z.string(),
  obtained: z.boolean(),
  /**
   * False for pets, the one slot type that never arrives as a drop. They are
   * still shown and still credited from a `pet` submission — but their absence
   * is weaker evidence than a missing drop, so nothing treats them as a work
   * list.
   */
  attributable: z.boolean(),
  /** Present only when obtained. Player name of the first member to get it. */
  by: z.string().nullable().optional(),
  player_id: z.number().int().optional(),
  at: z.string().optional(),
  /** Times anyone in the group obtained it within the period. */
  count: z.number().int().optional(),
  /** More than one member has it — the card shows the first name plus "+more". */
  shared: z.boolean().optional(),
  source: z.enum(["drop", "clog", "pet"]).optional(),
  proof: z.string().nullable().optional(),
  /**
   * Obtained, but only known from what members own (their pets and synced
   * collection logs), so there is no `at` or `source`. `count` is then the
   * number of owners, and `by` is set only when there is exactly one.
   */
  undated: z.boolean().optional(),
});
export type ClanLogItem = z.infer<typeof ClanLogItemSchema>;

export const ClanLogSectionSchema = z.object({
  slug: z.string(),
  label: z.string(),
  category: z.string(),
  total: z.number().int(),
  obtained: z.number().int(),
  items: z.array(ClanLogItemSchema),
});
export type ClanLogSection = z.infer<typeof ClanLogSectionSchema>;

/** GET /clan-log/sections: every section a clan can have on its board. */
export const ClanLogSectionOptionSchema = z.object({
  slug: z.string(),
  label: z.string(),
  category: z.string(),
  total: z.number().int(),
  /** Off until a clan turns it on. */
  optional: z.boolean(),
});
export type ClanLogSectionOption = z.infer<typeof ClanLogSectionOptionSchema>;
export const ClanLogSectionOptionsSchema = z.object({
  sections: z.array(ClanLogSectionOptionSchema),
});

export const ClanLogSchema = z.object({
  schema_version: z.number().int(),
  catalog_version: z.string().optional(),
  generated_at: z.string().nullable().optional(),
  group_id: z.number().int(),
  group_name: z.string().nullable().optional(),
  /** "all", "YYYY" or "YYYY-MM". */
  period: z.string(),
  sections: z.array(ClanLogSectionSchema),
  summary: z.object({
    total: z.number().int(),
    obtained: z.number().int(),
    pct: z.number(),
    per_category: z.record(
      z.string(),
      z.object({ total: z.number().int(), obtained: z.number().int() }),
    ),
  }),
  recent: z
    .array(
      z.object({
        item_id: z.number().int(),
        name: z.string(),
        by: z.string().nullable().optional(),
        at: z.string(),
        section: z.string(),
      }),
    )
    .optional(),
});
export type ClanLog = z.infer<typeof ClanLogSchema>;

export const ClanLogPeriodsSchema = z.object({ periods: z.array(z.string()) });
export type ClanLogPeriods = z.infer<typeof ClanLogPeriodsSchema>;

export * from "./group-config";
export * from "./member-messages";
export * from "./entitlements";
export * from "./tier-flair";
export * from "./platform-infra";
export * from "./lootboard-seasons";

// Group mini-sites (sites-v1)
export * from "./sites";

// Customizable group pages + player profiles (web137a)
export * from "./page-layouts";

// Group setup checklist (web138a)
export * from "./group-setup";

// Custom bot profile (web139a)
export * from "./bot-profile";
export * from "./site-review";

// Clan rank → Discord role sync
export * from "./rank-roles";

// Targeted site pop-ups (web118a)
export * from "./popup-notices";
// Clan leader feedback (web155a)
export * from "./feedback";
export * from "./tester-builds";

// Clan bank (web131a)
export * from "./group-bank";

// PvP tracking (web136a)
export * from "./pvp";
export * from "./group-stats";
export * from "./recap-design";
export * from "./plugin-registration";
export * from "./group-roles";
export * from "./guildtracker";
export * from "./discord-server";
export * from "./event-task-io";
export * from "./applications";
export * from "./player-clips";

/** A clan's Submit cards (suggestion #307). Empty text means the default
 * wording; `posted` is false until the bot has the message up in its channel. */
export const SubmitCardSchema = z.object({
  id: z.number().int(),
  channel_id: z.string(),
  title: z.string(),
  message: z.string(),
  button_label: z.string(),
  color: z.string(),
  posted: z.boolean(),
});
export type SubmitCard = z.infer<typeof SubmitCardSchema>;
export const SubmitCardListSchema = z.object({
  cards: z.array(SubmitCardSchema),
  limit: z.number().int(),
});
export type SubmitCardList = z.infer<typeof SubmitCardListSchema>;
/** What the editor saves. Limits mirror `web_api/routes/submit_cards.py`. */
export const SubmitCardInputSchema = z.object({
  channel_id: z.string().min(1),
  title: z.string().max(100),
  message: z.string().max(1000),
  button_label: z.string().max(80),
  color: z.string().regex(/^(#[0-9a-fA-F]{6})?$/),
});
export type SubmitCardInput = z.infer<typeof SubmitCardInputSchema>;
