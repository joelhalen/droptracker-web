// i18n-area: account
import type { LibraryClip, PlayerClip } from "@droptracker/api-types";
import { msg } from "@/lib/i18n";

/** What a clip shows, in the plugin's words ("Drop: Eternal crystal"). Null
 *  for a recording in which nothing was submitted. */
export function clipTitle(clip: Pick<PlayerClip, "moments">): string | null {
  return [...new Set(clip.moments.map((m) => m.name))].join(" + ") || null;
}

/** 95 -> "1:35". */
export function clipLength(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export const clipUnix = (clip: Pick<PlayerClip, "created_at">) =>
  Math.floor(Date.parse(clip.created_at) / 1000);

/** The plugin's moments, in the order its Recorder tab lists them. */
export const CLIP_KINDS: readonly (readonly [type: string, label: string])[] = [
  ["DROP", msg("Drops")],
  ["KILL_TIME", msg("Personal bests")],
  ["BOSS_KILL", msg("Boss kills")],
  ["COLLECTION_LOG", msg("Collection log")],
  ["COMBAT_ACHIEVEMENT", msg("Combat achievements")],
  ["PET", msg("Pets")],
  ["DEATH", msg("Deaths")],
  ["PVP_KILL", msg("PvP kills")],
  ["LEVEL_UP", msg("Level ups")],
  ["EXPERIENCE_MILESTONE", msg("XP milestones")],
  ["QUEST_COMPLETION", msg("Quests")],
  ["DIARY", msg("Diaries")],
  ["SLAYER_TASK", msg("Slayer tasks")],
];
/** Clips the player asked for themselves; not one of the plugin's types. */
export const OWN_CLIPS = "own";

export type ClipFilter = { account: number | null; kind: string | null };

const isKind = (clip: PlayerClip, kind: string) =>
  kind === OWN_CLIPS ? clip.custom : clip.moments.some((m) => m.type === kind);

export function filterClips<T extends PlayerClip>(clips: readonly T[], { account, kind }: ClipFilter): T[] {
  return clips.filter(
    (c) => (account === null || c.player_id === account) && (kind === null || isKind(c, kind)),
  );
}

/** The kinds worth a filter button: the ones these clips have. */
export function clipKinds(clips: readonly PlayerClip[]) {
  return [...CLIP_KINDS, [OWN_CLIPS, msg("Made by me")] as const]
    .map(([type, label]) => ({ type, label, count: clips.filter((c) => isKind(c, type)).length }))
    .filter((k) => k.count > 0);
}

/** The clips next to one in a newest-first list, and a few to go on with. */
export function clipsAround(clips: readonly LibraryClip[], id: string, count = 4) {
  const at = clips.findIndex((c) => c.id === id);
  if (at < 0) return { newer: null, older: null, more: [] };
  const rest = clips.filter((c) => c.id !== id);
  const from = Math.max(0, Math.min(at, rest.length - count));
  return {
    newer: clips[at - 1] ?? null,
    older: clips[at + 1] ?? null,
    more: rest.slice(from, from + count),
  };
}
