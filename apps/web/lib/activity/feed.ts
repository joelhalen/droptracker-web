/**
 * The Activity home screen's live-feed rows: a display projection of the
 * site ticker's own parse (`lib/feed-entries.ts`), so a frame shows (or not)
 * on both surfaces by the same rules and every type the ticker handles,
 * including new clans and supporters, reaches the Activity too.
 *
 * Live SSE frames carry absolute www icon URLs (only the history read goes
 * through the BFF's rewrite), so icons are mapped to iframe-safe addresses
 * here.
 */
// i18n-area: activity
import { toFeedEntry, type FeedEntry } from "@/lib/feed-entries";
import { activityImgUrl } from "@/lib/activity/img-proxy";
import { msg, type Translator } from "@/lib/i18n";
import { interpolate, type Vars } from "@/lib/i18n/core";

export type ActivityFeedRow = {
  key: string;
  kind: FeedEntry["kind"];
  /** The player the row is about, when there is one. */
  playerId: number | null;
  /** The clan the row is about (a new clan, a clan's subscription). */
  groupId: number | null;
  /** Who the row is about: a player's or a clan's name. */
  subject: string;
  headline: string;
  detail: string;
  iconUrl: string | null;
  /** GP for drops; null otherwise. */
  value: number | null;
};

const img = (url: string | null): string | null => activityImgUrl(url) ?? null;

/** A marked string through the translator when given; plain English otherwise. */
const say = (t: Translator | undefined, english: string, vars?: Vars): string =>
  t ? t(english, vars) : interpolate(english, vars);

/** @param t Translator; English (byte-identical) without it. */
export function feedRowFromEntry(e: FeedEntry, t?: Translator): ActivityFeedRow {
  const base = { key: e.key, kind: e.kind, value: null, groupId: null } as const;
  switch (e.kind) {
    case "drop":
      return {
        ...base,
        playerId: e.playerId,
        subject: e.playerName,
        headline: e.itemName ?? say(t, msg("a valuable drop")),
        detail: e.npcName ? say(t, msg("from {npc}"), { npc: e.npcName }) : say(t, msg("drop")),
        iconUrl: img(e.iconUrl ?? e.npcIconUrl),
        value: e.value,
      };
    case "personal_best":
      return {
        ...base,
        playerId: e.playerId,
        subject: e.playerName,
        headline: say(t, msg("{time} at {npc}"), { time: e.timeDisplay, npc: e.npcName }),
        detail: [say(t, msg("#{rank} personal best"), { rank: e.rank }), e.teamSize].filter(Boolean).join(" · "),
        iconUrl: img(e.npcIconUrl),
      };
    case "pet":
      return {
        ...base,
        playerId: e.playerId,
        subject: e.playerName,
        headline: e.petName,
        detail: say(t, msg("new pet")),
        iconUrl: img(e.iconUrl),
      };
    case "new_player":
      return {
        ...base,
        playerId: e.playerId,
        subject: e.playerName,
        headline: say(t, msg("joined DropTracker")),
        detail: e.playerNumber
          ? say(t, msg("tracker #{number}"), { number: e.playerNumber.toLocaleString("en-US") })
          : say(t, msg("new tracker")),
        iconUrl: null,
      };
    case "group_created":
      return {
        ...base,
        playerId: null,
        groupId: e.groupId,
        subject: e.groupName,
        headline: say(t, msg("started tracking")),
        detail: say(t, msg("new clan")),
        iconUrl: null,
      };
    case "subscription":
      return {
        ...base,
        playerId: e.scope === "user" ? e.playerId : null,
        groupId: e.scope === "group" ? e.groupId : null,
        subject: e.name,
        headline: say(t, msg("became a supporter")),
        detail: e.scope === "group" ? say(t, msg("clan supporter")) : say(t, msg("supporter")),
        iconUrl: null,
      };
  }
}

export function toActivityFeedRow(
  type: string,
  data: Record<string, unknown>,
  key: string,
  t?: Translator,
): ActivityFeedRow | null {
  const entry = toFeedEntry(type, data, key);
  return entry ? feedRowFromEntry(entry, t) : null;
}
