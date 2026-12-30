"use server";

import { revalidatePath } from "next/cache";
import {
  EventTaskTabsPatchSchema,
  type EventTaskTabsPatch,
  BingoBoardInputSchema,
  BoardInputSchema,
  type BoardInput,
  BoardShopConfigInputSchema,
  type BoardShopConfigInput,
  EventAwardInputSchema,
  EventChannelConfigInputSchema,
  EventTeamDiscordInputSchema,
  type EventTeamDiscordInput,
  EventInputSchema,
  EventRevokeInputSchema,
  EventTaskInputSchema,
  EventTaskPatchSchema,
  EventTeamInputSchema,
  EventTeamPatchSchema,
  EventTemplateInstantiateInputSchema,
  EventTemplatePatchSchema,
  EventTemplateSaveInputSchema,
  LootRushRulesSchema,
  type LootRushRules,
  type LootRushEdit,
  type LightningRounds,
  type LootRushConfig,
  LootRushEditSchema,
  type BingoBoardInput,
  type EventAwardInput,
  type EventChannelConfigInput,
  type EventDetail,
  type EventInput,
  type EventReadiness,
  type EventReadinessBlocker,
  type EventRevokeInput,
  type EventTaskInput,
  type EventTaskPatch,
  type EventTeamInput,
  type EventTeamPatch,
  type EventTemplateInstantiateInput,
  type EventTemplatePatch,
  type EventTemplateSaveInput,
  type BulkLibraryTasksInput,
  type BulkLibraryTasksResult,
  TaskGeneratorCriteriaSchema,
  type TaskGeneratorCriteria,
  type TaskGeneratorOptions,
  type TaskGeneratorResult,
  type TaskExport,
  type TaskImportFormat,
  type TaskImportResult,
  type EventParticipant,
  type EventPrizePot,
  type EventPayouts,
  type EventBuyinKind,
  type EventBuyinStatus,
  type EventPrizeDistribution,
  type BoardTeamMoveResult,
} from "@droptracker/api-types";
import { api, ApiError, apiErrorCode, type EventAuditParams } from "@/lib/api";
import {
  generateFromDescription,
  validateDescription,
  type GenerateResult,
} from "@/lib/ai-task-gen";
import type { LadderChange } from "@droptracker/api-types";
import { getUser, canManageEvents } from "@/lib/auth";
import { hasEntitlement } from "@/lib/entitlements";
import { getT } from "@/lib/i18n/server";

/** Event scope: a group id, or `null` for global events (superadmin-only —
 * PRD D6). Every action below accepts both so the same EventManager UI can
 * drive group events (/groups/[id]/events) and global events (/admin/events). */
type EventGroupId = number | null;

async function assertEventsEntitlement(groupId: EventGroupId) {
  const user = await getUser();
  if (!user) throw new Error("Forbidden: sign in required.");
  if (groupId == null) {
    // Global events: site staff only; no group entitlement applies.
    if (!user.is_superadmin) {
      throw new Error("Forbidden: global events are managed by site staff.");
    }
    return user;
  }
  if (!canManageEvents(user, groupId)) {
    throw new Error("Forbidden: you cannot manage this group's events.");
  }
  if (!user.is_superadmin) {
    const sub = await api.groupSubscription(groupId);
    if (!hasEntitlement(sub, "events")) {
      throw new Error("Events requires a higher subscription tier.");
    }
  }
  return user;
}

/**
 * Manage-an-existing-event gate. Only requires admin rights on `groupId`
 * (or superadmin) — NOT the events entitlement. This is deliberate: a clan
 * challenged into a clan-vs-clan event co-manages it without its own paid
 * tier (only the host pays). The Web API is authoritative and still enforces
 * the real rule per event — standard events require the entitlement, a
 * clan-vs-clan event admits any accepted participant's admins — so a lapsed or
 * free group can never manage a *standard* event through this. Create stays
 * gated by `assertEventsEntitlement` (the host commits a paid tier up front).
 */
async function assertCanManageEvent(groupId: EventGroupId) {
  const user = await getUser();
  if (!user) throw new Error("Forbidden: sign in required.");
  if (groupId == null) {
    if (!user.is_superadmin) {
      throw new Error("Forbidden: global events are managed by site staff.");
    }
    return user;
  }
  if (!canManageEvents(user, groupId)) {
    throw new Error("Forbidden: you cannot manage this group's events.");
  }
  return user;
}

/**
 * Weaker gate for the read-only game-metadata lookups (item/NPC/pet search,
 * name resolve, drop tables): with no group in context these also serve the
 * developer-gated /eventprompt generator's embedded task form, so developers
 * are allowed alongside superadmins. Mutating global-event actions stay on
 * assertCanManageEvent (superadmin only).
 */
async function assertCanUseEventMeta(groupId: EventGroupId) {
  if (groupId != null) return assertCanManageEvent(groupId);
  const user = await getUser();
  if (!user) throw new Error("Forbidden: sign in required.");
  if (!user.is_superadmin && !user.is_developer) {
    throw new Error("Forbidden: staff only.");
  }
  return user;
}

/** A backend 4xx as a Server Action result. Next redacts thrown Server Action
 * errors in production, so a descriptive problem+json `detail` ("No pet to
 * award: ...") would otherwise reach the UI as a generic fallback. 5xx and
 * non-API errors still throw: their text is not meant for users. */
type ActionFailure = { ok: false; status: number; message: string };

function apiFailure(err: unknown): ActionFailure | null {
  if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
    return { ok: false, status: err.status, message: err.message };
  }
  return null;
}

/** Where this event's admin surfaces live (group manager vs superadmin area). */
function eventsIndexPath(groupId: EventGroupId): string {
  return groupId == null ? "/admin/events" : `/groups/${groupId}/events`;
}

function eventAdminPath(groupId: EventGroupId, eventId: number): string {
  return groupId == null ? `/admin/events/${eventId}` : `/groups/${groupId}/events/${eventId}`;
}

export async function createGroupEvent(groupId: EventGroupId, input: Omit<EventInput, "group_id">) {
  // Create is the host's commitment: require the paid tier up front (the
  // backend enforces this too). Ongoing management uses assertCanManageEvent
  // so a challenged, non-subscriber opponent can co-manage.
  await assertEventsEntitlement(groupId);
  const parsed = EventInputSchema.parse({ ...input, group_id: groupId });
  const result = await api.createEvent(parsed);
  revalidatePath(eventsIndexPath(groupId));
  return { ok: true as const, id: result.id };
}

/** Event kinds annotated with `creatable` for the viewer + group — powers
 * the create form's format picker (web43a). */
export async function fetchEventKinds(groupId: EventGroupId) {
  await assertCanManageEvent(groupId);
  return api.eventKinds(groupId);
}

/** Re-read the full event detail (admin view) — used to refresh manager state
 * after a bulk change like random-populate. */
export async function reloadGroupEvent(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.eventForAdmin(eventId);
}

export async function updateGroupEvent(
  groupId: EventGroupId,
  eventId: number,
  patch: Partial<
    Pick<
      EventInput,
      | "name"
      | "description"
      | "starts_at"
      | "ends_at"
      /** Recurring schedule (web82a); explicit null clears it. */
      | "schedule"
      | "formation_mode"
      | "join_code"
      | "requires_confirmation"
      | "allow_live_edits"
      | "effort_visibility"
      | "hide_until_start"
      | "tasks_visibility"
      | "allow_late_signups"
      | "roster_clan_sync"
      | "team_chat_tags"
      | "partial_points"
      | "partial_points_display"
      | "submission_policy"
      | "bonus_line_points"
      | "bonus_blackout_points"
      | "mode"
      | "kind"
      | "leadership"
      | "visibility"
      /** SOTW/BOTW (web105a): competition settings — draft-only after create. */
      | "competition"
      /** Staff-hosted clan-vs-clan (web119a): per-clan roster limits. */
      | "clan_roster_min"
      | "clan_roster_max"
      | "clan_roster_locked_at_start"
    >
  >,
): Promise<{ ok: true; event: EventDetail } | ActionFailure> {
  await assertCanManageEvent(groupId);
  const parsed = EventInputSchema.omit({ group_id: true }).partial().parse(patch);
  try {
    const event = await api.updateEvent(eventId, parsed);
    revalidatePath(eventsIndexPath(groupId));
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true, event };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** web187a: save the event's task tabs. Tasks in a dropped tab go back to
 * no tab (the Web API does that in the same write). */
export async function saveEventTaskTabs(
  groupId: EventGroupId,
  eventId: number,
  patch: EventTaskTabsPatch,
): Promise<{ ok: true; event: EventDetail } | ActionFailure> {
  await assertCanManageEvent(groupId);
  const parsed = EventTaskTabsPatchSchema.parse(patch);
  try {
    const event = await api.updateEventTaskTabs(eventId, parsed);
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true, event };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** Permanently delete a draft or ended event (creator/superadmin). Returns a
 * discriminated result rather than throwing: Next redacts thrown Server Action
 * errors in production, which would turn the API's descriptive 409/422 message
 * ("end the event first", "type the name to confirm") into an opaque string. */
export async function deleteGroupEvent(
  groupId: EventGroupId,
  eventId: number,
  confirmName: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    await api.deleteEvent(eventId, confirmName);
    revalidatePath(eventsIndexPath(groupId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError) {
      return { ok: false, status: err.status, message: err.message };
    }
    throw err;
  }
}

// --- Lifecycle (Task 21) -----------------------------------------------------

/** Pre-flight the activation checks without activating (the "Check readiness"
 * button). Returns the structured blockers so the UI can list them and link to
 * the section that fixes each. */
export async function checkEventReadiness(
  groupId: EventGroupId,
  eventId: number,
): Promise<EventReadiness> {
  await assertCanManageEvent(groupId);
  return api.eventReadiness(eventId);
}

/** Explicit activation (draft -> active). Returns a discriminated result rather
 * than throwing: Next redacts thrown Server Action errors in production, which
 * would turn the API's descriptive 422/409 message into an opaque string. On
 * failure we surface the real message AND (for a 422) the structured blockers
 * so the UI can show exactly what to fix and where. */
export async function activateEvent(
  groupId: EventGroupId,
  eventId: number,
  opts: { startNow?: boolean } = {},
): Promise<
  | { ok: true; detail: EventDetail }
  | { ok: false; status: number; message: string; blockers: EventReadinessBlocker[] }
> {
  await assertCanManageEvent(groupId);
  try {
    const detail = await api.activateEvent(eventId, opts);
    revalidatePath(eventsIndexPath(groupId));
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true, detail };
  } catch (err) {
    if (err instanceof ApiError) {
      // 422 = not ready: fetch the structured blockers so the UI can link to
      // each fix. Other statuses (e.g. 409 active-event limit) just carry the
      // message.
      let blockers: EventReadinessBlocker[] = [];
      if (err.status === 422) {
        try {
          blockers = (await api.eventReadiness(eventId)).blockers;
        } catch {
          /* readiness is best-effort; the message still explains it */
        }
      }
      return { ok: false, status: err.status, message: err.message, blockers };
    }
    throw err;
  }
}

/** Explicit end (active -> past). Final standings are announced to Discord. */
export async function endEvent(
  groupId: EventGroupId,
  eventId: number,
): Promise<{ ok: true; detail: EventDetail } | ActionFailure> {
  await assertCanManageEvent(groupId);
  try {
    const detail = await api.endEvent(eventId);
    revalidatePath(eventsIndexPath(groupId));
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true, detail };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/**
 * Add one task to an event.
 *
 * Returns `{ ok: false, error }` for backend validation problems (e.g. "not
 * in the item database") instead of throwing: production Next.js redacts
 * thrown server-action errors to an opaque string, so a throw would reach the
 * form as a useless generic message.
 *
 * Deliberately no `revalidatePath`: EventManager owns the task list in client
 * state (`onAdded`/`onSaved`), and revalidating would re-render the whole
 * group-admin layout inside the action response — its `api.group()` call
 * takes multiple seconds on large groups, which kept the picker's buttons
 * locked for ~5s per add. Fresh navigations refetch the event anyway
 * (`api.eventForAdmin` is uncached).
 */
export async function addEventTask(
  groupId: EventGroupId,
  eventId: number,
  input: EventTaskInput,
): Promise<
  { ok: true; id: number; visibility?: "public" | "private" } | { ok: false; error: string }
> {
  await assertCanManageEvent(groupId);
  const parsed = EventTaskInputSchema.parse(input);
  try {
    const result = await api.addEventTask(eventId, parsed);
    return { ok: true as const, id: result.id, visibility: result.visibility };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

export async function removeEventTask(
  groupId: EventGroupId,
  eventId: number,
  taskId: number,
  /** web68a: "keep_scores" lets teams keep points the task already granted;
   * default = full unwind. */
  retro?: "revoke" | "keep_scores",
) {
  await assertCanManageEvent(groupId);
  await api.deleteEventTask(eventId, taskId, retro);
  return { ok: true as const };
}

export async function addEventTeam(groupId: EventGroupId, eventId: number, input: EventTeamInput) {
  await assertCanManageEvent(groupId);
  const parsed = EventTeamInputSchema.parse(input);
  const result = await api.addEventTeam(eventId, parsed);
  revalidatePath(eventAdminPath(groupId, eventId));
  return { ok: true as const, id: result.id };
}

/** Edit team cosmetics — rename and/or set the accent color (null clears
 * back to the palette default). A clan-vs-clan team's clan is fixed. */
export async function updateEventTeam(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  patch: EventTeamPatch,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventTeamPatchSchema.parse(patch);
  await api.updateEventTeam(eventId, teamId, parsed);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Delete a mistakenly-created team and everything scoped to it (roster,
 * progress, ledger). Blocked server-side once the event is over. */
export async function deleteEventTeam(groupId: EventGroupId, eventId: number, teamId: number) {
  await assertCanManageEvent(groupId);
  await api.deleteEventTeam(eventId, teamId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Admin roster add — also moves a player already on another team in this
 * event (their join timestamp, the credit cutoff, resets on the new team). */
export async function addEventTeamMember(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  playerId: number,
) {
  await assertCanManageEvent(groupId);
  await api.addEventTeamMember(eventId, teamId, playerId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Bulk roster add — "paste your team": a list of RSNs resolved server-side
 * against tracked players; returns per-name outcomes (added / skipped with a
 * reason). Never moves a player already placed on a team in this event. */
export async function bulkAddEventTeamMembers(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  names: string[],
) {
  await assertCanManageEvent(groupId);
  const result = await api.bulkAddEventTeamMembers(eventId, teamId, names);
  if (result.added.length) {
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
  }
  return result;
}

export async function removeEventTeamMember(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  playerId: number,
) {
  await assertCanManageEvent(groupId);
  await api.removeEventTeamMember(eventId, teamId, playerId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Search players across every accepted participant clan (clan-vs-clan roster
 * picker). Falls back to the host group for standard events. Other tracked
 * players follow, flagged `guest`: a manager may add anyone from outside the
 * event's clans (web160a). The server still refuses a rival clan's member. */
export async function searchParticipantPlayers(
  groupId: EventGroupId,
  _eventId: number,
  participantGroupIds: number[],
  q: string,
) {
  await assertCanManageEvent(groupId);
  const trimmed = q.trim();
  if (!trimmed) return [];
  if (groupId == null) {
    const res = await api.adminLookup(trimmed);
    return res.results
      .filter((r) => r.category === "player")
      .map((r) => ({ id: Number(r.id), name: r.label }))
      .filter((p) => Number.isFinite(p.id));
  }
  const gids = participantGroupIds.length ? participantGroupIds : [groupId];
  const seen = new Set<number>();
  const out: { id: number; name: string; guest?: boolean }[] = [];
  for (const gid of gids) {
    const page = await api.groupMembers(gid, 1, trimmed);
    for (const m of page.members) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        out.push({ id: m.id, name: m.name });
      }
    }
  }
  // Guests: any other tracked player matching the name.
  const others = await api.search(trimmed);
  for (const p of others.players) {
    if (!seen.has(p.id)) {
      seen.add(p.id);
      out.push({ id: p.id, name: p.name, guest: true });
    }
  }
  return out;
}

/** Search players for the roster add-player picker (standard/global events). */
export async function searchGroupPlayers(groupId: EventGroupId, q: string) {
  return searchParticipantPlayers(groupId, 0, groupId != null ? [groupId] : [], q);
}

// --- Clan-vs-clan participants (Plan B) ------------------------------------

export async function listEventParticipants(
  groupId: EventGroupId,
  eventId: number,
): Promise<EventParticipant[]> {
  await assertCanManageEvent(groupId);
  return api.eventParticipants(eventId);
}

export async function inviteEventParticipant(
  groupId: EventGroupId,
  eventId: number,
  opponentGroupId: number,
) {
  await assertCanManageEvent(groupId);
  await api.inviteEventParticipant(eventId, opponentGroupId);
  revalidatePath(eventAdminPath(groupId, eventId));
  return { ok: true as const };
}

/** Invite many opponent clans in one call. Returns per-clan invited/skipped. */
export async function bulkInviteEventParticipants(
  groupId: EventGroupId,
  eventId: number,
  opponentGroupIds: number[],
) {
  await assertCanManageEvent(groupId);
  const result = await api.bulkInviteEventParticipants(eventId, opponentGroupIds);
  revalidatePath(eventAdminPath(groupId, eventId));
  return result;
}

/**
 * May the caller answer a challenge on behalf of `clanGroupId`?
 *
 * Owner/admin or event manager — the same set the backend's
 * `_assert_admin_of_group` admits. Deliberately NOT the events-entitlement
 * gate: the invited clan never pays for a battle the host hosts.
 */
async function assertCanAnswerForClan(clanGroupId: number) {
  const user = await getUser();
  if (!user) throw new Error("Forbidden: sign in required.");
  if (!canManageEvents(user, clanGroupId) && !user.is_superadmin) {
    throw new Error("Forbidden: you do not administer that clan.");
  }
  return user;
}

export async function acceptEventInvitation(
  groupId: EventGroupId,
  eventId: number,
  invitedGroupId: number,
  opts?: { createDiscordEvent?: boolean },
) {
  // Accepting clan admin — no events entitlement required on their side.
  // web96a: event managers count too (canManageEvents subsumes canAdminGroup),
  // matching the backend's _assert_admin_of_group. web64a already trusts them
  // to run the clan battle; barring them from the answer that starts one was
  // incoherent.
  await assertCanAnswerForClan(invitedGroupId);
  await api.acceptEventInvitation(eventId, invitedGroupId, opts);
  revalidatePath(eventsIndexPath(groupId));
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

export async function declineEventInvitation(
  groupId: EventGroupId,
  eventId: number,
  invitedGroupId: number,
) {
  await assertCanAnswerForClan(invitedGroupId);
  await api.declineEventInvitation(eventId, invitedGroupId);
  revalidatePath(eventsIndexPath(groupId));
  return { ok: true as const };
}

export async function removeEventParticipant(
  groupId: EventGroupId,
  eventId: number,
  participantGroupId: number,
) {
  await assertCanManageEvent(groupId);
  await api.removeEventParticipant(eventId, participantGroupId);
  revalidatePath(eventAdminPath(groupId, eventId));
  return { ok: true as const };
}

/** A clan pulls out of a staff-hosted event before it starts (web119a). */
export async function withdrawEventParticipant(eventId: number, clanGroupId: number) {
  await assertCanAnswerForClan(clanGroupId);
  await api.withdrawEventParticipant(eventId, clanGroupId);
  revalidatePath(eventsIndexPath(clanGroupId));
  revalidatePath(eventAdminPath(clanGroupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Staff invite finder for a staff-hosted event (web119a): clans with the
 * numbers to filter on. Superadmin only (global events are staff-run). */
export async function fetchEventInviteCandidates(
  eventId: number,
  filters: Omit<Parameters<typeof api.eventInviteCandidates>[0], "eventId">,
) {
  await assertCanManageEvent(null);
  return api.eventInviteCandidates({ ...filters, eventId });
}

/** Search opponent clans by name for the invite picker. */
export async function searchOpponentClans(groupId: EventGroupId, q: string) {
  await assertCanManageEvent(groupId);
  if (!q.trim()) return [];
  const results = await api.search(q.trim());
  return results.groups.filter((g) => g.id !== groupId);
}

// --- Bingo designer (Task 20) ------------------------------------------------

/** Replace the event's whole bingo board. Returns the refreshed event detail
 * (the PUT may create/delete tasks, so the manager's task list changes too).
 * The API answers 409 once the event has started. */
export async function saveEventBingo(
  groupId: EventGroupId,
  eventId: number,
  input: BingoBoardInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = BingoBoardInputSchema.parse(input);
  await api.saveEventBingo(eventId, parsed);
  const detail = await api.eventForAdmin(eventId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return detail;
}

// --- Board game (web44a) -------------------------------------------------

/** The whole board (tiles + settings + positions) for the designer/manager. */
export async function fetchEventBoard(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.eventBoard(eventId);
}

/** Replace the tile layout (the board designer's autosave). */
export async function saveEventBoard(
  groupId: EventGroupId,
  eventId: number,
  input: BoardInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = BoardInputSchema.parse(input);
  const board = await api.saveEventBoard(eventId, parsed);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return board;
}

/** Procedurally generate a whole board (art + tile track) from the boardgen
 * engine. Draft-only; replaces the current layout + background. */
export async function generateEventBoard(
  groupId: EventGroupId,
  eventId: number,
  params: {
    seed?: number | null;
    regions?: number;
    tiles?: number;
    style?: "path" | "filled" | "grid";
    title?: string;
    subtitle?: string;
    watermark?: string | null;
    difficulty_order?: "mixed" | "rising";
  },
) {
  await assertCanManageEvent(groupId);
  const board = await api.generateEventBoard(eventId, params);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return board;
}

/** Merge board settings (movement/dice, rendering, coins, mercy, shop…). */
export async function saveEventBoardSettings(
  groupId: EventGroupId,
  eventId: number,
  patch: Record<string, unknown>,
) {
  await assertCanManageEvent(groupId);
  const settings = await api.patchEventBoardSettings(eventId, patch);
  revalidatePath(eventAdminPath(groupId, eventId));
  return settings;
}

/** Read the per-event shop config (refresh cadence + per-item overrides). */
export async function fetchBoardShopConfig(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.eventBoardShopConfig(eventId);
}

/** Admin placement: move a team's piece to a chosen tile. A finish landing
 * comes back as a failure with `finishConfirm` until resent confirmed. */
export async function moveBoardTeam(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  body: { tileIdx: number; followLinks?: boolean; confirmFinish?: boolean; reason?: string },
): Promise<
  | { ok: true; result: BoardTeamMoveResult }
  | (ActionFailure & { finishConfirm?: { hasTask: boolean } })
> {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.moveEventBoardTeam(eventId, teamId, body);
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true, result };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) {
      const problem = err instanceof ApiError ? err.problem : undefined;
      if (problem?.finish_confirmation_required === true) {
        return { ...failure, finishConfirm: { hasTask: problem.finish_has_task === true } };
      }
      return failure;
    }
    throw err;
  }
}

/** Save the per-event shop config (per-item overrides). Refresh cadence is
 * persisted separately via saveEventBoardSettings by the caller. */
export async function saveBoardShopConfig(
  groupId: EventGroupId,
  eventId: number,
  payload: BoardShopConfigInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = BoardShopConfigInputSchema.parse(payload);
  const config = await api.putEventBoardShopConfig(eventId, parsed);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return config;
}

/** The event's banner: the browser has already cropped it (lib/event-banner). */
export async function uploadEventBanner(groupId: EventGroupId, eventId: number, form: FormData) {
  await assertCanManageEvent(groupId);
  const res = await api.uploadEventBanner(eventId, form);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return res;
}

export async function removeEventBanner(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  const res = await api.removeEventBanner(eventId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return res;
}

/** A ready-made banner for a race. Refusals come back as a message to show. */
export async function drawRaceBanner(
  groupId: EventGroupId,
  eventId: number,
  input: { style: "plain" | "template"; last: string | null },
) {
  await assertCanManageEvent(groupId);
  try {
    const res = await api.drawRaceBanner(eventId, input);
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true as const, ...res };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

export async function fetchBannerTemplate(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.bannerTemplate(eventId).catch(() => null);
}

export async function saveBannerTemplate(groupId: EventGroupId, eventId: number, form: FormData) {
  await assertCanManageEvent(groupId);
  try {
    return { ok: true as const, template: await api.saveBannerTemplate(eventId, form) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

export async function removeBannerTemplate(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  try {
    await api.removeBannerTemplate(eventId);
    return { ok: true as const };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

/** Custom emojis for the description's picker. Never throws: without them the
 * picker still offers the standard ones. */
export async function listEventEmojis(groupId: EventGroupId, eventId: number | null) {
  await assertCanManageEvent(groupId);
  return api.eventDiscordEmojis(groupId, eventId).catch(() => ({ emojis: [], stale: false }));
}

/** Upload a custom board background image. */
export async function uploadEventBoardBackground(
  groupId: EventGroupId,
  eventId: number,
  form: FormData,
) {
  await assertCanManageEvent(groupId);
  const res = await api.uploadEventBoardBackground(eventId, form);
  revalidatePath(eventAdminPath(groupId, eventId));
  return res;
}

/** Upload a custom boss/category image for a Loot Sweep group; returns the
 * stored URL for the group's `image_url`. */
export async function uploadLootSweepImage(
  groupId: EventGroupId,
  eventId: number,
  form: FormData,
): Promise<{ url: string }> {
  await assertCanManageEvent(groupId);
  return api.uploadLootSweepImage(eventId, form);
}

/** Manual dice roll (admin rolling on a team's behalf from the manager). */
export async function rollEventBoard(
  groupId: EventGroupId,
  eventId: number,
  teamId?: number,
) {
  await assertCanManageEvent(groupId);
  const res = await api.rollEventBoard(eventId, teamId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return res;
}

/** Search the curated task-preset library for the designer picker. */
export async function searchEventTaskLibrary(
  groupId: EventGroupId,
  params: { query?: string; type?: string; difficulty?: string; page?: number } = {},
) {
  await assertCanManageEvent(groupId);
  return api.eventTaskLibrary(params);
}

/** The same search, plus per-tier availability counts for the bulk-preload
 * panel ("12 easy / 30 medium / …"). */
export async function searchEventTaskLibraryPage(
  groupId: EventGroupId,
  params: {
    query?: string;
    type?: string;
    difficulty?: string;
    page?: number;
    /** Only this clan's own saved presets (suggestion #284). */
    ours?: boolean;
  } = {},
) {
  await assertCanManageEvent(groupId);
  const { ours, ...rest } = params;
  return api.eventTaskLibraryPage({
    ...rest,
    ...(ours && groupId != null ? { ownerGroupId: groupId } : {}),
  });
}

/**
 * Copy many library presets into an event at once.
 *
 * Two selection modes, either or both: explicit `library_item_ids` from the
 * multi-select, and `picks` — "take N random presets of this tier", which is
 * how a board-game event's four difficulty pools get stocked. Presets already
 * in the event come back in `skipped` rather than being duplicated, so the
 * button tops the pool up on a second press.
 */
export async function addEventTasksFromLibrary(
  groupId: EventGroupId,
  eventId: number,
  input: BulkLibraryTasksInput,
): Promise<
  { ok: true; created: BulkLibraryTasksResult["created"]; skipped: string[] }
  | { ok: false; error: string }
> {
  await assertCanManageEvent(groupId);
  try {
    const res = await api.addEventTasksFromLibrary(eventId, input);
    if (res.created.length) {
      revalidatePath(eventAdminPath(groupId, eventId));
      revalidatePath(`/events/${eventId}`);
    }
    return { ok: true as const, created: res.created, skipped: res.skipped };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

// --- Task generator ("Fill for me") ----------------------------------------

/** Defaults + vocabularies for the fill form. */
export async function fetchTaskGeneratorOptions(
  groupId: EventGroupId,
  eventId: number,
): Promise<{ ok: true; options: TaskGeneratorOptions } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  try {
    return { ok: true as const, options: await api.eventTaskGeneratorOptions(eventId) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

/** Preview a generated set (writes nothing). Rerolls send `count: 1` with the
 * rest of the board as `taken_keys`/`exclude_keys` and `only_tier`. */
export async function generateEventTasks(
  groupId: EventGroupId,
  eventId: number,
  criteria: TaskGeneratorCriteria,
): Promise<{ ok: true; result: TaskGeneratorResult } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  const parsed = TaskGeneratorCriteriaSchema.parse(criteria);
  try {
    return { ok: true as const, result: await api.generateEventTasks(eventId, parsed) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

/** Save a generated set as the event's own tasks in one request. */
export async function addGeneratedEventTasks(
  groupId: EventGroupId,
  eventId: number,
  tasks: EventTaskInput[],
): Promise<
  { ok: true; created: BulkLibraryTasksResult["created"]; skipped: string[] }
  | { ok: false; error: string }
> {
  await assertCanManageEvent(groupId);
  const parsed = tasks.map((t) => EventTaskInputSchema.parse(t));
  try {
    const res = await api.bulkCreateEventTasks(eventId, parsed);
    if (res.created.length) {
      revalidatePath(eventAdminPath(groupId, eventId));
      revalidatePath(`/events/${eventId}`);
    }
    return { ok: true as const, created: res.created, skipped: res.skipped };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

// --- Task import / export (spreadsheet CSV) --------------------------------

/** The import guide: columns, type names, examples and the blank template. */
export async function fetchTaskImportFormat(
  groupId: EventGroupId,
): Promise<{ ok: true; format: TaskImportFormat } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  try {
    return { ok: true as const, format: await api.eventTaskImportFormat() };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

/** The event's tasks as a CSV file, for the browser to save. */
export async function exportEventTasks(
  groupId: EventGroupId,
  eventId: number,
): Promise<{ ok: true; file: TaskExport } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  try {
    return { ok: true as const, file: await api.exportEventTasks(eventId) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

/** Check an uploaded CSV row by row (`apply: false`), or add the rows that
 * pass (`apply: true`). The Web API re-checks every row on apply. */
export async function importEventTasks(
  groupId: EventGroupId,
  eventId: number,
  csv: string,
  apply: boolean,
): Promise<{ ok: true; result: TaskImportResult } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  if (typeof csv !== "string") return { ok: false as const, error: "No file was sent." };
  try {
    const result = await api.importEventTasks(eventId, csv, apply === true);
    if (result.created) {
      revalidatePath(eventAdminPath(groupId, eventId));
      revalidatePath(`/events/${eventId}`);
    }
    return { ok: true as const, result };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

// --- AI task generation (the "try describing a task instead" panel) --------

/** Remaining generations for the caller in this group today. Read-only —
 * the builder calls it to decide whether to render the panel at all. */
export async function fetchAiTaskQuota(groupId: EventGroupId) {
  await assertCanUseEventMeta(groupId);
  return api.aiTaskQuota(groupId);
}

/**
 * Turn a plain-English description into a draft EventTaskInput.
 *
 * Order matters: permission, then description validation (so a typo never
 * costs a unit), then the quota charge, and only then the CLI session. A
 * generation that fails after charging is refunded, so users are only ever
 * billed for results they can actually use.
 */
export async function generateTaskFromDescription(
  groupId: EventGroupId,
  description: string,
): Promise<GenerateResult & { quota?: { remaining: number; limit: number } }> {
  await assertCanUseEventMeta(groupId);

  const check = validateDescription(description, await getT());
  if (!check.ok) return check;

  let quota;
  try {
    quota = await api.consumeAiTaskQuota(groupId);
  } catch (err) {
    if (err instanceof ApiError) {
      // 429 carries a machine-readable code plus a human message written by
      // the backend (which knows the tier's actual numbers) — pass it through.
      return { ok: false, error: err.message };
    }
    const t = await getT();
    return { ok: false, error: t("Couldn't check this group's AI generation allowance.") };
  }

  let result: GenerateResult;
  try {
    result = await generateFromDescription(check.desc);
  } catch (err) {
    await api.refundAiTaskQuota(groupId);
    throw err;
  }
  if (!result.ok) {
    await api.refundAiTaskQuota(groupId);
    return result;
  }
  return { ...result, quota: { remaining: quota.remaining, limit: quota.limit } };
}

/** Item-name autocomplete for the task form. */
export async function searchEventItems(groupId: EventGroupId, q: string) {
  await assertCanUseEventMeta(groupId);
  return api.searchEventItems(q.trim());
}

// --- Lightning rounds ----------------------------------------------------------

export async function fetchLightningRounds(
  groupId: EventGroupId,
  eventId: number,
): Promise<{ ok: true; result: LightningRounds } | ActionFailure> {
  await assertCanManageEvent(groupId);
  try {
    return { ok: true, result: await api.lightningRounds(eventId) };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

export async function changeLightningRound(
  groupId: EventGroupId,
  eventId: number,
  change: Parameters<typeof api.changeLightningRound>[1],
): Promise<{ ok: true; result: LightningRounds } | ActionFailure> {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.changeLightningRound(eventId, change);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true, result };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** NPC-name autocomplete for the task form. */
export async function ladderSettings(groupId: number, eventId: number, change?: LadderChange) {
  await assertCanManageEvent(groupId);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) throw new Error("Invalid event");
  try {
    const data = await api.luckLadderSettings(eventId, change);
    if (change) revalidatePath(`/events/${eventId}`);
    return { ok: true as const, data };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

// --- Loot Rush ---------------------------------------------------------------

/** The draft's Loot Rush rules (null until saved). */
export async function fetchLootRushConfig(
  groupId: EventGroupId,
  eventId: number,
): Promise<
  { ok: true; config: LootRushRules | null; npcNames: Record<string, string>; tracking: LootRushConfig["tracking"] } | ActionFailure
> {
  await assertCanManageEvent(groupId);
  try {
    const res = await api.lootRushConfig(eventId);
    return { ok: true, config: res.config, npcNames: res.npc_names, tracking: res.tracking };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

export async function editLootRushTracking(
  groupId: EventGroupId,
  eventId: number,
  edit: LootRushEdit,
): Promise<{ ok: true; result: LootRushConfig } | ActionFailure> {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.editLootRushTracking(eventId, LootRushEditSchema.parse(edit));
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true, result };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** Save the draft's Loot Rush rules (the wizard's Loot Rush step). */
export async function saveLootRushConfig(
  groupId: EventGroupId,
  eventId: number,
  config: LootRushRules,
): Promise<{ ok: true; config: LootRushRules | null } | ActionFailure> {
  await assertCanManageEvent(groupId);
  const parsed = LootRushRulesSchema.parse(config);
  try {
    const res = await api.saveLootRushConfig(eventId, parsed);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true, config: res.config };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

export async function searchEventNpcs(groupId: EventGroupId, q: string) {
  await assertCanUseEventMeta(groupId);
  return api.searchEventNpcs(q.trim());
}

/** What fits a race on these bosses. null when it can't be read: the form then
 * offers every bonus, as before. */
export async function fetchBossBonuses(groupId: EventGroupId, npcs: string[]) {
  await assertCanUseEventMeta(groupId);
  return api.bossBonuses(npcs).catch(() => null);
}

/** Items on one NPC's drop table — the task form's boss-import helper. */
export async function fetchNpcDropItems(groupId: EventGroupId, npcId: number) {
  await assertCanUseEventMeta(groupId);
  return api.eventNpcDropItems(npcId);
}

/** Pet-name autocomplete for the task form's item-list "Pets" search tab. */
export async function searchEventPets(groupId: EventGroupId, q: string) {
  await assertCanUseEventMeta(groupId);
  return api.searchEventPets(q.trim());
}

/** Full pet taxonomy (category → member pets) — the task form's category
 * presets that seed/preview a customizable pet list. */
export async function fetchEventPetCategories(groupId: EventGroupId) {
  await assertCanUseEventMeta(groupId);
  return api.eventPetCategories();
}

/** Combat achievement catalogue (monsters + per-tier counts) — the ca_target
 * task form's boss/tier picker. */
export async function fetchEventCaCatalog(groupId: EventGroupId) {
  await assertCanUseEventMeta(groupId);
  return api.eventCaCatalog();
}

/** Slayer master registry + assignment names — the slayer_target task
 * form's master picker. */
export async function fetchEventSlayerCatalog(groupId: EventGroupId) {
  await assertCanUseEventMeta(groupId);
  return api.eventSlayerCatalog();
}

/** Batch exact-name → game-id lookup — icon hydration for the task form's
 * selection chips when editing a task that only stores names. */
export async function resolveEventMetaNames(
  groupId: EventGroupId,
  kind: "item" | "npc",
  names: string[],
) {
  await assertCanUseEventMeta(groupId);
  return api.resolveEventMeta(kind, names);
}

/** NPC drop sources for item(s) — backs the task-form "restrict to specific
 * NPC sources" picker (an item task can require a drop from a chosen NPC). */
export async function fetchItemSources(groupId: EventGroupId, names: string[]) {
  await assertCanUseEventMeta(groupId);
  return api.itemSources(names);
}

// --- Verification queue & manual actions (Task 18) --------------------------

/** Admin-only completion ledger read (used by the Review section refresh). */
export async function listEventCompletions(
  groupId: EventGroupId,
  eventId: number,
  params: { status?: string; teamId?: number; taskId?: number } = {},
) {
  await assertCanManageEvent(groupId);
  return api.eventCompletions(eventId, params);
}

/**
 * Per-row review actions (confirm/reject/revoke) deliberately revalidate
 * NOTHING. Any revalidate* call inside a Server Action makes Next re-render the
 * caller's whole route tree and stream it back with the action result — here
 * that is the group admin shell (`groups/[id]/layout.tsx`, four blocking
 * backend fetches) plus the event page — which is what made every click in the
 * review queue lock the UI for seconds. Nothing is lost: the admin page's own
 * reads are uncached (`authed` fetches), the Review section applies the change
 * optimistically and offers an explicit Refresh, and the public event page both
 * receives the backend's SSE broadcast (`event:{id}`) and re-renders on its own
 * `revalidate = 30` window. The two batch-shaped actions — bulk confirm and
 * manual award — fire once per batch rather than once per row, so they keep
 * pushing the public event page immediately.
 */
export async function confirmEventCompletion(
  groupId: EventGroupId,
  eventId: number,
  completionId: number,
) {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.confirmEventCompletion(eventId, completionId);
    return { ok: true as const, score_change: result.score_change };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

export async function confirmEventCompletionsBulk(
  groupId: EventGroupId,
  eventId: number,
  completionIds: number[],
) {
  await assertCanManageEvent(groupId);
  const result = await api.confirmEventCompletionsBulk(eventId, completionIds);
  revalidatePath(`/events/${eventId}`);
  return result;
}

export async function rejectEventCompletion(
  groupId: EventGroupId,
  eventId: number,
  completionId: number,
  note?: string,
) {
  await assertCanManageEvent(groupId);
  try {
    await api.rejectEventCompletion(eventId, completionId, note);
    return { ok: true as const };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** Manual award — the escape hatch for pre-join credit and custom/ehp/ehb tasks. */
export async function awardEventCompletion(
  groupId: EventGroupId,
  eventId: number,
  input: EventAwardInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventAwardInputSchema.parse(input);
  try {
    const result = await api.awardEventCompletion(eventId, parsed);
    revalidatePath(`/events/${eventId}`);
    return { ok: true as const, id: result.id, score_change: result.score_change };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** Undo a revoke (backend `POST /events/{id}/completions/{cid}/restore`). */
export async function restoreEventCompletion(
  groupId: EventGroupId,
  eventId: number,
  completionId: number,
) {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.restoreEventCompletion(eventId, completionId);
    return { ok: true as const, status: result.status, score_change: result.score_change };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

export async function revokeEventCompletion(
  groupId: EventGroupId,
  eventId: number,
  input: EventRevokeInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventRevokeInputSchema.parse(input);
  try {
    await api.revokeEventCompletion(eventId, parsed);
    return { ok: true as const };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

/** Event manager audit log — the merged ledger + admin-action timeline, with
 * server-side filters. Read-only, so no revalidation. */
export async function eventAuditLog(
  groupId: EventGroupId,
  eventId: number,
  params: EventAuditParams = {},
) {
  await assertCanManageEvent(groupId);
  return api.eventAudit(eventId, params);
}

// --- Discord destinations (Task 19) ----------------------------------------

/** The event's Discord destination config (guild + per-kind channels), plus
 * the `messages` verbosity/live-leaderboard knobs — always returned fully
 * merged with the server defaults. */
export async function getEventDiscord(
  groupId: EventGroupId,
  eventId: number,
  scopeGroupId?: number | null,
) {
  await assertCanManageEvent(groupId);
  return api.eventDiscord(eventId, scopeGroupId ?? null);
}

/** The group's other events, newest first, for the Discord tab's "Copy from
 * another event" picker (suggestion #197). The copy itself re-reads the
 * source through getEventDiscord, so the backend's event-admin check still
 * gates whose settings can be read. */
export async function listDiscordCopySources(groupId: number, excludeEventId: number) {
  await assertCanManageEvent(groupId);
  const events = await api.eventsForAdmin({ groupId });
  return events
    .filter((e) => e.id !== excludeEventId && e.group_id === groupId)
    .sort((a, b) => (b.starts_at ?? 0) - (a.starts_at ?? 0) || b.id - a.id)
    .map((e) => ({ id: e.id, name: e.name, status: e.status, starts_at: e.starts_at }));
}

/** Every guild the bot is in, for the guild picker (bot Redis cache). */
export async function listEventDiscordGuilds(groupId: EventGroupId) {
  await assertCanManageEvent(groupId);
  return api.eventDiscordGuilds();
}

/** Text channels of one guild — works for any guild the bot is in, so events
 * can target dedicated event servers. Stale ⇒ manual-id fallback in the UI. */
export async function listEventDiscordChannels(groupId: EventGroupId, guildId: string) {
  await assertCanManageEvent(groupId);
  return api.eventDiscordChannels(guildId);
}

/** Roles of one guild, for the event ping-role pickers (same cache pipeline
 * as the channel list; stale ⇒ retry shortly). */
export async function listEventDiscordRoles(groupId: EventGroupId, guildId: string) {
  await assertCanManageEvent(groupId);
  return api.eventDiscordRoles(guildId);
}

/** Replace the event's Discord destination; `guild_id: null` clears it. An
 * optional `messages` object (verbosity toggles, task-progress mode, live
 * leaderboard) saves alongside; absent = stored value left unchanged. */
export async function saveEventDiscord(
  groupId: EventGroupId,
  eventId: number,
  input: EventChannelConfigInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventChannelConfigInputSchema.parse(input);
  try {
    const config = await api.updateEventDiscord(eventId, parsed);
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`${eventAdminPath(groupId, eventId)}/discord`);
    return { ok: true as const, config };
  } catch (err) {
    const failure = apiFailure(err);
    if (failure) return failure;
    throw err;
  }
}

// --- Per-team Discord channels & roles (web53a) ------------------------------

/** One scope of the team-discord config + live per-team provisioning state. */
export async function getEventTeamDiscord(
  groupId: EventGroupId,
  eventId: number,
  scopeGroupId?: number | null,
) {
  await assertCanManageEvent(groupId);
  return api.eventTeamDiscord(eventId, scopeGroupId ?? null);
}

/** Save one scope of the team-discord config (toggles, forum target,
 * retention, per-team on/off). The bot provisions within ~30s. */
export async function saveEventTeamDiscord(
  groupId: EventGroupId,
  eventId: number,
  input: EventTeamDiscordInput,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventTeamDiscordInputSchema.parse(input);
  const result = await api.updateEventTeamDiscord(eventId, parsed);
  revalidatePath(eventAdminPath(groupId, eventId));
  return result;
}

/** Admin-side save of one team's channel notification toggles. (Captains use
 * the public event page, which calls the API with their own session.) */
export async function saveTeamNotifications(
  groupId: EventGroupId,
  eventId: number,
  teamId: number,
  input: { toggles?: Record<string, boolean>; task_progress?: "off" | "milestones" | "all" },
) {
  await assertCanManageEvent(groupId);
  return api.updateTeamNotifications(eventId, teamId, input);
}

/** Per-task edits (requires_confirmation toggle, points, label, target…).
 * No revalidatePath — same reasoning as addEventTask (client-owned state).
 * Returns a discriminated result (not a throw) so the API's descriptive 422s
 * — `retro_required` / `forward_only` on live scoring edits (web68a) — reach
 * the client with their machine code instead of Next's prod redaction. */
export async function updateEventTask(
  groupId: EventGroupId,
  eventId: number,
  taskId: number,
  patch: EventTaskPatch,
): Promise<{ ok: true } | { ok: false; error: string; code: string | null }> {
  await assertCanManageEvent(groupId);
  const parsed = EventTaskPatchSchema.parse(patch);
  try {
    await api.updateEventTask(eventId, taskId, parsed);
    return { ok: true as const };
  } catch (err) {
    if (err instanceof ApiError) {
      return { ok: false as const, error: err.message, code: apiErrorCode(err) };
    }
    throw err;
  }
}

/** Loot Sweep: save the order the event's sets read in. */
export async function reorderLootSweepSets(
  groupId: EventGroupId,
  eventId: number,
  taskIds: number[],
): Promise<{ ok: true; order: number[] } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  if (!Array.isArray(taskIds) || taskIds.length > 1000 || !taskIds.every(Number.isInteger)) {
    return { ok: false as const, error: "Invalid set order." };
  }
  const ids = taskIds;
  try {
    return { ok: true as const, order: await api.reorderLootSweepSets(eventId, ids) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

// --- Event templates (save/rerun events) ------------------------------------

/** Snapshot this event's structure as a reusable template. */
export async function saveEventTemplate(
  groupId: EventGroupId,
  eventId: number,
  input: EventTemplateSaveInput,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  await assertCanManageEvent(groupId);
  const parsed = EventTemplateSaveInputSchema.parse(input);
  try {
    const result = await api.saveEventTemplate(eventId, parsed);
    revalidatePath(eventsIndexPath(groupId));
    return { ok: true as const, id: result.id };
  } catch (err) {
    // Thrown action errors are redacted in production; return the backend's
    // reason (e.g. "kind can't be templated") so the panel can show it.
    if (err instanceof ApiError) return { ok: false as const, error: err.message };
    throw err;
  }
}

/** Templates the caller can start from (public ∪ own groups' private). */
export async function searchEventTemplates(
  groupId: EventGroupId,
  params: { query?: string; page?: number } = {},
) {
  await assertCanManageEvent(groupId);
  return api.eventTemplates(params);
}

/** Own-group templates for the management list (private + public). */
export async function listGroupEventTemplates(groupId: EventGroupId) {
  await assertCanManageEvent(groupId);
  return api.eventTemplates(groupId == null ? {} : { groupId });
}

/** Template detail + preview for the picker. */
export async function getEventTemplate(groupId: EventGroupId, templateId: number) {
  await assertCanManageEvent(groupId);
  return api.eventTemplate(templateId);
}

/** Create a fresh draft event in this group from a template. */
export async function instantiateEventTemplate(
  groupId: EventGroupId,
  templateId: number,
  input: Omit<EventTemplateInstantiateInput, "group_id">,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventTemplateInstantiateInputSchema.parse({ ...input, group_id: groupId });
  const result = await api.instantiateEventTemplate(templateId, parsed);
  revalidatePath(eventsIndexPath(groupId));
  return {
    ok: true as const,
    id: result.id,
    skipped_tasks: result.skipped_tasks,
    discord: result.discord ?? null,
  };
}

/** Rename / re-describe / re-scope a template the group owns. */
export async function updateEventTemplate(
  groupId: EventGroupId,
  templateId: number,
  patch: EventTemplatePatch,
) {
  await assertCanManageEvent(groupId);
  const parsed = EventTemplatePatchSchema.parse(patch);
  const result = await api.updateEventTemplate(templateId, parsed);
  revalidatePath(eventsIndexPath(groupId));
  return result;
}

/** Soft-delete a template the group owns. */
export async function deleteEventTemplate(groupId: EventGroupId, templateId: number) {
  await assertCanManageEvent(groupId);
  const result = await api.deleteEventTemplate(templateId);
  revalidatePath(eventsIndexPath(groupId));
  return result;
}

// --- Sign-up pool (formation_mode === "signup_pool") -------------------------

/** The sign-up pool with each player's current placement. */
export async function listEventSignups(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.eventSignups(eventId);
}

/** Place one signed-up player onto a team (manual sort). */
export async function assignEventSignup(
  groupId: EventGroupId,
  eventId: number,
  playerId: number,
  teamId: number,
) {
  await assertCanManageEvent(groupId);
  await api.assignEventSignup(eventId, playerId, teamId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Move a signed-up player back to the pool (undo a mis-assignment). */
export async function unassignEventSignup(
  groupId: EventGroupId,
  eventId: number,
  playerId: number,
) {
  await assertCanManageEvent(groupId);
  await api.unassignEventSignup(eventId, playerId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Randomly (re)distribute the pool across teams; optional clan scope. */
export async function randomizeEventSignups(
  groupId: EventGroupId,
  eventId: number,
  clanGroupId?: number,
) {
  await assertCanManageEvent(groupId);
  const result = await api.randomizeEventSignups(eventId, clanGroupId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return result;
}

/** Put chosen players into the sign-up pool by hand (picked or pasted);
 * returns per-name outcomes. Optional clan scope, as for sign-up-all. */
export async function addEventSignups(
  groupId: EventGroupId,
  eventId: number,
  input: { playerIds: number[] } | { names: string[] },
  clanGroupId?: number,
) {
  await assertCanManageEvent(groupId);
  const result = await api.addEventSignups(eventId, input, clanGroupId);
  if (result.added.length) {
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
  }
  return result;
}

/** Sign up every current member of the event's clan(s); optional clan scope. */
export async function signupAllEventMembers(
  groupId: EventGroupId,
  eventId: number,
  clanGroupId?: number,
) {
  await assertCanManageEvent(groupId);
  const result = await api.signupAllEventMembers(eventId, clanGroupId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return result;
}

/** Admin scale/testing tool: bulk-fill this event's teams with random active
 * members (balanced, clan-aware). Never moves or removes existing members. */
export async function populateEventRandom(
  groupId: EventGroupId,
  eventId: number,
  source: "group" | "global",
  count?: number,
) {
  await assertCanManageEvent(groupId);
  const result = await api.populateEventRandom(eventId, source, count);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return result;
}

/** Withdraw a player from the pool. */
export async function removeEventSignup(
  groupId: EventGroupId,
  eventId: number,
  playerId: number,
) {
  await assertCanManageEvent(groupId);
  await api.removeEventSignup(eventId, playerId);
  revalidatePath(eventAdminPath(groupId, eventId));
  revalidatePath(`/events/${eventId}`);
  return { ok: true as const };
}

/** Post the interactive "Sign up" button to the event's Discord channel. */
export async function postEventSignupMessage(
  groupId: EventGroupId,
  eventId: number,
  /** web119a: post only to this clan's own channels (a staff-hosted event's
   * clan panel passes its clan). */
  clanGroupId?: number,
) {
  await assertCanManageEvent(groupId);
  await api.postEventSignupMessage(eventId, clanGroupId);
  return { ok: true as const };
}

// --- Prize pot: buy-ins & donations (web52a) ---------------------------------

/** The event's prize pot (admin view: every row + notes). */
export async function fetchEventPot(
  groupId: EventGroupId,
  eventId: number,
): Promise<EventPrizePot> {
  await assertCanManageEvent(groupId);
  return api.eventPot(eventId);
}

/** Admin payout checklist — who gets paid and how much (reverse of the buy-ins). */
export async function fetchEventPayouts(
  groupId: EventGroupId,
  eventId: number,
): Promise<EventPayouts> {
  await assertCanManageEvent(groupId);
  return api.eventPayouts(eventId);
}

/** Record the prizes as paid out of the clan bank (or undo it), and return the
 * fresh checklist. A refusal comes back as text: a thrown one is masked. */
export async function setEventPrizesPaid(
  groupId: EventGroupId,
  eventId: number,
  paid: boolean,
): Promise<{ ok: true; payouts: EventPayouts } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    if (paid) await api.recordEventPrizes(eventId);
    else await api.undoEventPrizes(eventId);
    return { ok: true, payouts: await api.eventPayouts(eventId) };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Record a buy-in or donation. */
export async function recordEventBuyin(
  groupId: EventGroupId,
  eventId: number,
  input: {
    player_id?: number | null;
    rsn?: string | null;
    team_id?: number | null;
    kind?: EventBuyinKind;
    amount: number;
    status?: "pledged" | "paid";
    note?: string | null;
    proof_key?: string | null;
  },
): Promise<{ ok: true; id: number } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    const result = await api.recordBuyin(eventId, input);
    revalidatePath(`/events/${eventId}`);
    return { ok: true, id: result.id };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Edit a buy-in (amount / note / proof) or flip its paid state — the roster
 * "tick". `proof_key: null` detaches the screenshot. */
export async function updateEventBuyin(
  groupId: EventGroupId,
  eventId: number,
  buyinId: number,
  patch: {
    amount?: number;
    status?: EventBuyinStatus;
    note?: string | null;
    proof_key?: string | null;
  },
): Promise<{ ok: true } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    await api.updateBuyin(eventId, buyinId, patch);
    revalidatePath(`/events/${eventId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Remove a buy-in (soft-void once paid, else hard delete). */
export async function deleteEventBuyin(
  groupId: EventGroupId,
  eventId: number,
  buyinId: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    await api.deleteBuyin(eventId, buyinId);
    revalidatePath(`/events/${eventId}`);
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Seed one pledged buy-in per member at the default buy-in (optionally one team). */
export async function bulkSeedEventBuyins(
  groupId: EventGroupId,
  eventId: number,
  teamId?: number | null,
): Promise<{ ok: true; created: number } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    const r = await api.bulkSeedBuyins(eventId, teamId);
    revalidatePath(`/events/${eventId}`);
    return { ok: true, created: r.created };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Post the current pot to the event's Discord announcements channel now. */
export async function announceEventPot(
  groupId: EventGroupId,
  eventId: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  await assertCanManageEvent(groupId);
  try {
    await api.announcePot(eventId);
    return { ok: true };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false, message: err.message };
    throw err;
  }
}

/** Toggle the pot and/or merge its config. Disabling an event that already has
 * recorded buy-ins returns `{ needsConfirm, count, total }` (the backend's 409
 * `buyins-present`) so the UI can confirm before retrying with the flag. */
export async function updateEventPotConfig(
  groupId: EventGroupId,
  eventId: number,
  input: {
    buyins_enabled?: boolean;
    confirm_disable_buyins?: boolean;
    prize_config?: {
      default_buyin?: number;
      distribution?: EventPrizeDistribution;
      top_n?: number;
      splits?: number[];
      advertise?: boolean;
      show_contributors?: boolean;
      allow_leader_mark?: boolean;
      payout_active_only?: boolean;
      count_in_bank?: boolean;
    };
  },
): Promise<
  | { ok: true; event: EventDetail }
  | { ok: false; needsConfirm: true; count: number; total: number }
  | { ok: false; needsConfirm?: false; message: string }
> {
  await assertCanManageEvent(groupId);
  try {
    const event = await api.updateEventPotConfig(eventId, input);
    revalidatePath(eventAdminPath(groupId, eventId));
    revalidatePath(`/events/${eventId}`);
    return { ok: true, event };
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 409 && err.problem?.type === "buyins-present") {
        return {
          ok: false,
          needsConfirm: true,
          count: Number(err.problem.count ?? 0),
          total: Number(err.problem.total ?? 0),
        };
      }
      return { ok: false, message: err.message };
    }
    throw err;
  }
}

/* ── SOTW/BOTW competitions (web105a) ─────────────────────────────────────── */

/** Create-on-WOM gating for the wizard: does the group have a WOM group id
 * and a stored verification code? Boolean-only — the code never leaves the
 * backend. */
export async function fetchWomReadiness(groupId: EventGroupId) {
  await assertCanManageEvent(groupId);
  if (groupId == null) {
    return { wom_group_id: null, has_verification_code: false, can_create: false, reason: "no_wom_id" as const };
  }
  return api.womReadiness(groupId);
}

/** Validate a pasted WOM competition URL/id and preview it for the wizard. */
export async function previewWomCompetition(
  groupId: EventGroupId,
  query: string,
  kind?: "sotw" | "botw",
  format?: "individual" | "teams",
) {
  await assertCanManageEvent(groupId);
  try {
    const preview = await api.womCompetitionPreview(query, {
      kind,
      ...(format ? { format } : {}),
      ...(groupId != null ? { groupId } : {}),
    });
    return { ok: true as const, preview };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

/** A WOM link/create the backend paused because some of the race's bosses
 * aren't on the WiseOldMan hiscores: the organiser picks between running on
 * DropTracker alone and going ahead with the bosses WOM tracks. */
export type WomPartialBosses = { supported: string[]; unsupported: string[] };

function womActionError(err: ApiError) {
  const problem = err.problem ?? {};
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  return {
    ok: false as const,
    message: err.message,
    partial:
      apiErrorCode(err) === "wom_partial_bosses"
        ? ({
            supported: strings(problem.supported),
            unsupported: strings(problem.unsupported),
          } satisfies WomPartialBosses)
        : null,
  };
}

/** Attach an existing WOM competition to a draft event (source: linked). */
export async function linkWomCompetition(
  groupId: EventGroupId,
  eventId: number,
  competitionId: number | string,
  opts: { allowPartial?: boolean } = {},
) {
  await assertCanManageEvent(groupId);
  try {
    const event = await api.linkWomCompetition(eventId, competitionId, opts);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true as const, event };
  } catch (err) {
    if (err instanceof ApiError) return womActionError(err);
    throw err;
  }
}

/** Detach the WOM competition from a draft event (created comps are deleted
 * on WOM first, server-side). */
export async function unlinkWomCompetition(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  try {
    const event = await api.unlinkWomCompetition(eventId);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true as const, event };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

/** Create the WOM competition for a draft event (source: created). */
export async function createWomCompetitionForEvent(
  groupId: EventGroupId,
  eventId: number,
  opts: { allowPartial?: boolean } = {},
) {
  await assertCanManageEvent(groupId);
  try {
    const event = await api.createWomCompetition(eventId, opts);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true as const, event };
  } catch (err) {
    if (err instanceof ApiError) return womActionError(err);
    throw err;
  }
}

/** Raise a bonus rule's per-player cap (or switch on "No limit") while the
 * race runs — the one competition edit allowed after the start. */
export async function raiseCompetitionRuleCap(
  groupId: EventGroupId,
  eventId: number,
  ruleId: number,
  change: { max_awards?: number; unlimited?: true },
) {
  await assertCanManageEvent(groupId);
  try {
    const event = await api.raiseCompetitionRuleCap(eventId, ruleId, change);
    revalidatePath(eventAdminPath(groupId, eventId));
    return { ok: true as const, event };
  } catch (err) {
    if (err instanceof ApiError) return { ok: false as const, message: err.message };
    throw err;
  }
}

/** The live competition standings (admin surfaces; public pages read it
 * directly in their server components). */
export async function fetchEventCompetition(groupId: EventGroupId, eventId: number) {
  await assertCanManageEvent(groupId);
  return api.eventCompetition(eventId);
}
