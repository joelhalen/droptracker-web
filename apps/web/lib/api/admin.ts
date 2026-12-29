import { z } from "zod";
import { ApiError, apiGet, apiSend, withFallback } from "./_client";
import {
  AdminApiKeyListSchema,
  ApiKeySchema,
  ApiKeyTierSchema,
  ApiUsageWindowSchema,
  ApiKeyUsageDetailSchema,
  ApiFailuresSchema,
  ApiKeyRevealResultSchema,
  AdminLookupResponseSchema,
  PbBlockListSchema,
  PbBlockSearchResponseSchema,
  PbBlockMutationSchema,
  AdminEventTypeSchema,
  onlyKnownEventKinds,
  type AdminEventType,
  AdminEventRateLimitSchema,
  type AdminEventRateLimit,
  ServiceLogsSchema,
  ServiceStatusSchema,
  BackupOverviewSchema,
  type BackupOverview,
  AdminClipsSchema,
  type AdminClips,
  AdminClipsOverviewSchema,
  type AdminClipsOverview,
  B2UsageSchema,
  type B2Usage,
  BackupOffsiteSchema,
  type BackupOffsite,
  type AdminLookupResponse,
  type PbBlockList,
  type PbBlockSearchResponse,
  type PbBlockMutation,
  type DiscordSendInput,
  type ServiceAction,
  type ServiceLogs,
  type ServiceStatus,
  type SubscriptionTierInput,
  type AdminApiKeyList,
  type ApiKey,
  type ApiKeyTier,
  type ApiUsageWindow,
  type ApiKeyUsageDetail,
  type ApiFailure,
  type ApiKeyRevealResult,
} from "@droptracker/api-types";
import {
  mockLookup,
  mockAdminClips,
  mockAdminClipsOverview,
  mockB2Usage,
  mockBackupOffsite,
  mockBackupOverview,
  mockServiceLogs,
  mockServices,
} from "../mock-data";

/** Who the edge Worker copies to the dev instance. */
export const EDGE_MIRROR_MODES = ["off", "testers", "all"] as const;
export type EdgeMirrorMode = (typeof EDGE_MIRROR_MODES)[number];

/**
 * State of the edge Worker's dev-mirror switch. `expires_at` is the auto-expiry:
 * null means it runs until someone turns it off. `testers` counts who "Bug
 * testers" mode would copy (null when the backend could not read it).
 */
const EdgeMirrorStateSchema = z
  .object({
    // Absent from a backend that predates modes, where `enabled` meant everyone.
    mode: z.enum(EDGE_MIRROR_MODES).optional(),
    enabled: z.boolean(),
    sample: z.number(),
    expires_at: z.string().nullable(),
    testers: z
      .object({
        users: z.number(),
        accounts: z.number(),
        key_configured: z.boolean(),
      })
      .nullable()
      .optional(),
  })
  .transform((s) => ({
    ...s,
    mode: s.mode ?? (s.enabled ? ("all" as const) : ("off" as const)),
    testers: s.testers ?? null,
  }));
export type EdgeMirrorState = z.output<typeof EdgeMirrorStateSchema>;

export const adminApi = {

  /** The plugin version players can install, or null when unknown. */
  async pluginRelease(): Promise<{ version: string | null }> {
    return withFallback(
      async () =>
        z.object({ version: z.string().nullable() }).parse(await apiGet(`/plugin-release`)),
      () => ({ version: null }),
    );
  },

  /** Whether seasonal-world (Leagues/DMM) submission processing is globally on. */
  async seasonalStatus(): Promise<{ active: boolean }> {
    return withFallback(
      async () =>
        z.object({ active: z.boolean() }).parse(await apiGet(`/seasonal-status`)),
      () => ({ active: true }),
    );
  },


  // --- Superadmin --------------------------------------------------------
  /** Current state of the global seasonal-processing kill switch. */
  async adminSeasonal(): Promise<{ active: boolean }> {
    return withFallback(
      async () =>
        z.object({ active: z.boolean() }).parse(await apiGet(`/admin/seasonal`, { authed: true })),
      () => ({ active: true }),
    );
  },


  /** Toggle seasonal-world submission processing globally. */
  async adminSetSeasonal(active: boolean): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("POST", `/admin/seasonal`, { active });
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  /**
   * Whether the Cloudflare edge Worker is also mirroring production submissions
   * at the dev instance, and when that lapses.
   */
  async adminEdgeMirror(): Promise<EdgeMirrorState> {
    return withFallback(
      async () =>
        EdgeMirrorStateSchema.parse(await apiGet(`/admin/edge-mirror`, { authed: true })),
      () => ({
        mode: "testers" as const,
        enabled: false,
        sample: 1,
        expires_at: null,
        testers: { users: 4, accounts: 7, key_configured: true },
      }),
    );
  },


  /**
   * Choose who is mirrored. `ttlSeconds` null means no expiry — "Everyone" is
   * offered only with one, since it self-disables by design.
   */
  async adminSetEdgeMirror(
    mode: EdgeMirrorMode,
    ttlSeconds: number | null,
  ): Promise<EdgeMirrorState> {
    return withFallback(
      async () =>
        EdgeMirrorStateSchema.parse(
          await apiSend("POST", `/admin/edge-mirror`, { mode, ttl_seconds: ttlSeconds }),
        ),
      () => ({
        mode,
        enabled: mode === "all",
        sample: 1,
        expires_at: null,
        testers: { users: 4, accounts: 7, key_configured: true },
      }),
    );
  },


  // --- Event types (web43a) ----------------------------------------------
  /** The site-wide event-type registry with per-kind test-group allowlists. */
  async adminEventTypes(): Promise<AdminEventType[]> {
    return withFallback(
      async () =>
        AdminEventTypeSchema.array().parse(
          onlyKnownEventKinds(await apiGet(`/admin/event-types`, { authed: true })),
        ),
      () => [],
    );
  },


  /** Toggle a kind's enabled / admin_only flags; returns the updated row. */
  async adminPatchEventType(
    key: string,
    patch: { enabled?: boolean; admin_only?: boolean },
  ): Promise<AdminEventType> {
    return AdminEventTypeSchema.parse(
      await apiSend("PATCH", `/admin/event-types/${encodeURIComponent(key)}`, patch),
    );
  },


  /** Add a group to a kind's test allowlist; returns the updated row. */
  async adminAddEventTypeTestGroup(key: string, groupId: number): Promise<AdminEventType> {
    return AdminEventTypeSchema.parse(
      await apiSend("POST", `/admin/event-types/${encodeURIComponent(key)}/test-groups`, {
        group_id: groupId,
      }),
    );
  },


  /** Remove a group from a kind's test allowlist; returns the updated row. */
  async adminRemoveEventTypeTestGroup(key: string, groupId: number): Promise<AdminEventType> {
    return AdminEventTypeSchema.parse(
      await apiSend(
        "DELETE",
        `/admin/event-types/${encodeURIComponent(key)}/test-groups/${groupId}`,
        {},
      ),
    );
  },


  // --- Event rate limits (web65a) ----------------------------------------
  /** Every configured per-tier event frequency cap. */
  async adminEventRateLimits(): Promise<AdminEventRateLimit[]> {
    return withFallback(
      async () =>
        AdminEventRateLimitSchema.array().parse(
          await apiGet(`/admin/event-rate-limits`, { authed: true }),
        ),
      () => [],
    );
  },


  /** Upsert one cap, keyed by (tier_key, type_key); returns the stored row. */
  async adminPutEventRateLimit(input: {
    tier_key: string;
    type_key: string;
    max_events: number;
    window_days: number;
    enabled?: boolean;
  }): Promise<AdminEventRateLimit> {
    return AdminEventRateLimitSchema.parse(
      await apiSend("PUT", `/admin/event-rate-limits`, input),
    );
  },


  /** Delete one cap (that scope reverts to unlimited). */
  async adminDeleteEventRateLimit(id: number): Promise<void> {
    await apiSend("DELETE", `/admin/event-rate-limits/${id}`, {});
  },


  // ── Data API (v2) keys ────────────────────────────────────────────────────

  /** Every key plus the tier definitions they resolve against. */
  async adminApiKeys(): Promise<AdminApiKeyList> {
    return withFallback(
      async () => AdminApiKeyListSchema.parse(await apiGet(`/admin/api-keys`, { authed: true })),
      () => ({ keys: [], tiers: [] }),
    );
  },

  /** Mint a key for a user or a group. The token is in the response ONCE. */
  async adminMintApiKey(input: {
    owner_user_id?: number | null;
    group_id?: number | null;
    /** "global" mints an all-access key and takes no owner. */
    scope?: "user" | "group" | "global";
    label?: string;
    tier?: string;
    notes?: string;
    /** Deliver as a one-time link DMed to the owner instead of showing it here. */
    deliver_link?: boolean;
    /** Required for a global key, which has no owner to deliver to. */
    deliver_to_user_id?: number | null;
    /** Group keys only: may POST /v2/submissions (suggestion #198). */
    can_submit?: boolean;
    /** With can_submit: the group already reviews what it sends. */
    submit_preapproved?: boolean;
    /** Group keys only: may adjust the group's clan points (ticket #591). */
    can_adjust_points?: boolean;
  }): Promise<ApiKey> {
    return ApiKeySchema.parse(await apiSend("POST", `/admin/api-keys`, input));
  },

  /** Promote a tier, set or clear per-key overrides (null clears), revoke. */
  async adminUpdateApiKey(
    id: number,
    input: {
      tier?: string;
      label?: string;
      notes?: string;
      revoked?: boolean;
      requests_per_min?: number | null;
      cost_units_per_min?: number | null;
      requests_per_day?: number | null;
      max_concurrency?: number | null;
    },
  ): Promise<ApiKey> {
    return ApiKeySchema.parse(await apiSend("PATCH", `/admin/api-keys/${id}`, input));
  },

  /** Tier definitions, with how many live keys each is responsible for. */
  async adminApiKeyTiers(): Promise<ApiKeyTier[]> {
    return withFallback(
      async () =>
        ApiKeyTierSchema.array().parse(
          ((await apiGet(`/admin/api-key-tiers`, { authed: true })) as { tiers: unknown })
            .tiers,
        ),
      () => [],
    );
  },

  /** Create or update a tier. Its limits apply to every key on it at once. */
  async adminPutApiKeyTier(
    tierKey: string,
    input: {
      display_name?: string;
      requests_per_min?: number;
      cost_units_per_min?: number;
      requests_per_day?: number;
      max_concurrency?: number;
      enabled?: boolean;
      sort_order?: number;
    },
  ): Promise<ApiKeyTier> {
    return ApiKeyTierSchema.parse(await apiSend("PUT", `/admin/api-key-tiers/${tierKey}`, input));
  },

  /** Delete a tier. Refused by the backend while live keys still use it. */
  async adminDeleteApiKeyTier(tierKey: string): Promise<void> {
    await apiSend("DELETE", `/admin/api-key-tiers/${tierKey}`, {});
  },

  /**
   * Claim a one-time key link. Spends it — call once, from a page render.
   *
   * Returns a discriminated result rather than throwing, because "already
   * opened" and "not yours" are ordinary outcomes the page must explain, not
   * errors. `spent` distinguishes the one case where the holder should be
   * told the link was real.
   */
  async claimApiKeyReveal(token: string): Promise<
    | ({ ok: true } & ApiKeyRevealResult)
    | { ok: false; spent: boolean }
  > {
    try {
      // Claiming is a GET with a side effect, which is unusual — but the
      // side effect is "burn this link", and the page render is the only
      // caller. `authed` forwards the session the backend re-checks.
      const raw = await apiGet(`/api-key-reveals/${encodeURIComponent(token)}`, {
        authed: true,
      });
      return { ok: true as const, ...ApiKeyRevealResultSchema.parse(raw) };
    } catch (e) {
      // 410 is the one failure worth distinguishing: the link WAS real and
      // has been spent, so the holder needs a replacement rather than a
      // "check you're signed in" nudge.
      const status = e instanceof ApiError ? e.status : undefined;
      return { ok: false as const, spent: status === 410 };
    }
  },

  /** Per-key spend, latency and errors over the last `hours`. */
  async adminApiUsage(hours = 24): Promise<ApiUsageWindow> {
    return withFallback(
      async () =>
        ApiUsageWindowSchema.parse(
          await apiGet(`/admin/api-usage?hours=${hours}`, { authed: true }),
        ),
      () => ApiUsageWindowSchema.parse({ available: false, hours }),
    );
  },

  /** One key in full: series, endpoints with cost/latency, sections, codes,
   *  its recent failed requests and its owner's other keys. Null if no key. */
  async adminApiKeyUsage(id: number, hours = 24): Promise<ApiKeyUsageDetail | null> {
    try {
      return ApiKeyUsageDetailSchema.parse(
        await apiGet(`/admin/api-usage/keys/${id}?hours=${hours}`, { authed: true }),
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },

  /** Newest failed Data API requests across every key (and unauthenticated). */
  async adminApiFailures(limit = 200): Promise<ApiFailure[]> {
    return withFallback(
      async () =>
        ApiFailuresSchema.parse(
          await apiGet(`/admin/api-usage/failures?limit=${limit}`, { authed: true }),
        ).failures,
      () => [],
    );
  },


  async adminServices(): Promise<ServiceStatus[]> {
    return withFallback(
      async () =>
        ServiceStatusSchema.array().parse(await apiGet(`/admin/services`, { authed: true })),
      () => mockServices(),
    );
  },


  async adminServiceAction(
    unit: string,
    action: ServiceAction["action"],
    confirm = false,
  ): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("POST", `/admin/services/${encodeURIComponent(unit)}`, { action, confirm });
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  async adminServiceLogs(unit: string, lines = 200): Promise<ServiceLogs> {
    return withFallback(
      async () =>
        ServiceLogsSchema.parse(
          await apiGet(
            `/admin/services/${encodeURIComponent(unit)}/logs?lines=${encodeURIComponent(lines)}`,
            { authed: true },
          ),
        ),
      () => mockServiceLogs(unit),
    );
  },


  async adminBackups(): Promise<BackupOverview> {
    return withFallback(
      async () => BackupOverviewSchema.parse(await apiGet(`/admin/backups`, { authed: true })),
      () => mockBackupOverview(),
    );
  },


  async adminBackupLogs(): Promise<ServiceLogs> {
    return withFallback(
      async () => ServiceLogsSchema.parse(await apiGet(`/admin/backups/logs`, { authed: true })),
      () => mockServiceLogs("droptracker-db-backup"),
    );
  },


  async adminBackupOffsite(): Promise<BackupOffsite> {
    return withFallback(
      async () =>
        BackupOffsiteSchema.parse(await apiGet(`/admin/backups/offsite`, { authed: true })),
      () => mockBackupOffsite(),
    );
  },


  async adminRunBackup(): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("POST", `/admin/backups/run`, {});
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  async adminClips(params: { player?: string; page?: number }): Promise<AdminClips> {
    const query = new URLSearchParams({ page: String(params.page ?? 1) });
    if (params.player) query.set("player", params.player);
    return withFallback(
      async () => AdminClipsSchema.parse(await apiGet(`/admin/clips?${query}`, { authed: true })),
      () => mockAdminClips(),
    );
  },


  async adminClipsOverview(): Promise<AdminClipsOverview> {
    return withFallback(
      async () =>
        AdminClipsOverviewSchema.parse(await apiGet(`/admin/clips/overview`, { authed: true })),
      () => mockAdminClipsOverview(),
    );
  },


  async adminB2Usage(): Promise<B2Usage> {
    return withFallback(
      async () => B2UsageSchema.parse(await apiGet(`/admin/b2/usage`, { authed: true })),
      () => mockB2Usage(),
    );
  },


  async adminSendDiscord(input: DiscordSendInput): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("POST", `/admin/discord/send`, input);
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  async adminLookup(q: string): Promise<AdminLookupResponse> {
    if (!q.trim()) return { results: [] };
    return withFallback(
      async () =>
        AdminLookupResponseSchema.parse(
          await apiGet(`/admin/lookup?q=${encodeURIComponent(q)}`, { authed: true }),
        ),
      () => mockLookup(q),
    );
  },


  // --- Personal-best NPC blocklist ---------------------------------------
  async adminPbBlocks(): Promise<PbBlockList> {
    return withFallback(
      async () => PbBlockListSchema.parse(await apiGet(`/admin/pb-blocks`, { authed: true })),
      () => ({ bosses: [], blocked_ids: [] }),
    );
  },


  async adminPbBlockSearch(q: string): Promise<PbBlockSearchResponse> {
    if (!q.trim()) return { results: [] };
    return withFallback(
      async () =>
        PbBlockSearchResponseSchema.parse(
          await apiGet(`/admin/pb-blocks/search?q=${encodeURIComponent(q)}`, { authed: true }),
        ),
      () => ({ results: [] }),
    );
  },


  /** Block a boss (its variant ids) and purge existing PB rows. `confirm` must
   * be true to actually delete — the backend returns 409 otherwise. */
  async adminAddPbBlock(npcIds: number[], confirm: boolean): Promise<PbBlockMutation> {
    return withFallback(
      async () =>
        PbBlockMutationSchema.parse(
          await apiSend("POST", `/admin/pb-blocks`, { npc_ids: npcIds, confirm }),
        ),
      () => ({ ok: true, blocked_ids: [], bosses: [] }),
    );
  },


  async adminRemovePbBlock(npcId: number): Promise<PbBlockMutation> {
    return withFallback(
      async () =>
        PbBlockMutationSchema.parse(await apiSend("DELETE", `/admin/pb-blocks/${npcId}`, {})),
      () => ({ ok: true, blocked_ids: [], bosses: [] }),
    );
  },


  async adminSaveTier(tier: SubscriptionTierInput, isNew: boolean): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend(
          isNew ? "POST" : "PATCH",
          isNew
            ? `/admin/subscriptions/tiers`
            : `/admin/subscriptions/tiers/${encodeURIComponent(tier.key)}`,
          tier,
        );
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },


  async adminDeleteTier(key: string): Promise<{ ok: true }> {
    return withFallback(
      async () => {
        await apiSend("DELETE", `/admin/subscriptions/tiers/${encodeURIComponent(key)}`, {});
        return { ok: true } as const;
      },
      () => ({ ok: true }) as const,
    );
  },
};
