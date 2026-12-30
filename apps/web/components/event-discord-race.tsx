"use client";

/**
 * The messages of a Skill/Boss of the Week (suggestion #312), shown in place
 * of the general "Message verbosity" and "Live leaderboard" sections: a race
 * has no tasks, board or lines, so most of those switches did nothing.
 */
import { useEffect, useState } from "react";
import type {
  EventChannelKind,
  EventMessageConfig,
  EventMessageToggleKey,
} from "@droptracker/api-types";
import { ToggleRow } from "@/components/toggle-row";
import { useT } from "@/lib/i18n/areas/events";
import { fetchLightningRounds } from "@/app/(site)/(admin)/groups/[id]/events/actions";

/** Alerts for the clan's staff, behind one switch. */
export const STAFF_ALERTS = [
  "event_pending",
  "event_activation_failed",
  "event_end_failed",
] as const satisfies readonly EventMessageToggleKey[];

type Toggles = Partial<Record<EventMessageToggleKey, boolean>>;

const isOn = (messages: EventMessageConfig, key: EventMessageToggleKey, fallback = true) =>
  (messages.toggles as Toggles)[key] ?? fallback;

/** The messages worth designing: the three every race sends, and the others
 * only while they are switched on. */
export function raceLayoutTypes(messages: EventMessageConfig, signups: boolean): string[] {
  const optional: EventMessageToggleKey[] = [
    "event_lead_change",
    "event_competition_bonus",
    "event_starting_soon",
    "event_ending_soon",
  ];
  return [
    "event_started",
    "event_board",
    "event_ended",
    ...optional.filter((key) => isOn(messages, key)),
    ...(signups ? ["event_signup_prompt", "event_signup_closed"] : []),
  ];
}

const selectClass =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";

export function RaceMessages({
  groupId,
  eventId,
  messages,
  channels,
  teamRace,
  onToggle,
  onLeaderboard,
}: {
  groupId: number | null;
  eventId: number;
  messages: EventMessageConfig;
  channels: Partial<Record<EventChannelKind, string>>;
  teamRace: boolean;
  onToggle: (key: EventMessageToggleKey, value: boolean) => void;
  onLeaderboard: (patch: Partial<EventMessageConfig["leaderboard"]>) => void;
}) {
  const t = useT();
  const [hasRounds, setHasRounds] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchLightningRounds(groupId, eventId)
      .then((res) => {
        if (!cancelled && res.ok) setHasRounds(res.result.rounds.length > 0);
      })
      .catch(() => {
        // Only decides whether one switch shows.
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId]);

  const board = messages.leaderboard;
  const style = board.style ?? "picture";
  /** Everything a plain switch needs besides its words. */
  const bind = (key: EventMessageToggleKey) => ({
    checked: isOn(messages, key),
    onChange: (v: boolean) => onToggle(key, v),
  });

  return (
    <div className="space-y-2 sm:max-w-xl">
      <ToggleRow
        setting="msg-started"
        label={t("Event started")}
        hint={t("What is raced, when it ends, the prize pot and how to score.")}
        {...bind("event_started")}
      />
      <ToggleRow
        setting="msg-ended"
        label={t("Event ended")}
        hint={t("The final standings.")}
        {...bind("event_ended")}
      />
      <ToggleRow
        setting="discord-live-board"
        label={t("Live standings")}
        hint={t("One message in the Leaderboard channel that keeps itself up to date.")}
        checked={board.live}
        onChange={(v) => onLeaderboard({ live: v })}
      />
      {board.live && (
        <div className="space-y-3 pb-2 pl-4">
          {!channels.leaderboard && !channels.announcements && (
            <p className="text-osrs-gold-bright/80 text-xs">
              {t("Pick a Leaderboard or Announcements channel above, or this has nowhere to post.")}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {teamRace ? t("Teams shown") : t("Players shown")}
              </span>
              <select
                value={board.top_n}
                onChange={(e) => onLeaderboard({ top_n: Number(e.target.value) })}
                className={selectClass}
              >
                {Array.from({ length: 23 }, (_, i) => i + 3).map((n) => (
                  <option key={n} value={n}>
                    {t("Top {n}", { n })}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Style")}</span>
              <select
                value={style}
                onChange={(e) => {
                  const next = e.target.value === "table" ? "table" : "picture";
                  onLeaderboard({ style: next, board_image: next === "picture" });
                }}
                className={selectClass}
              >
                <option value="table">{t("Table")}</option>
                <option value="picture">{t("Picture")}</option>
              </select>
            </label>
          </div>
          <ToggleRow
            label={t("Post the event lootboard")}
            hint={t("A picture under the standings with every player's loot, KC and EHE. Redrawn about once an hour.")}
            checked={board.lootboard}
            onChange={(v) => onLeaderboard({ lootboard: v })}
          />
        </div>
      )}

      <ToggleRow
        setting="msg-lead-change"
        label={t("New leader on Discord")}
        hint={
          teamRace
            ? t("When another team takes first place.")
            : t("When someone takes first place. At most one post every 10 minutes.")
        }
        {...bind("event_lead_change")}
      />
      <ToggleRow
        label={t("New leader in game")}
        hint={t("The same news as a message in RuneLite for everyone in the event.")}
        {...bind("event_lead_change_in_game")}
      />
      <ToggleRow
        setting="msg-bonus"
        label={t("Bonus awards")}
        hint={t("A post for every bonus, and a message in game to the player who earned it.")}
        {...bind("event_competition_bonus")}
      />
      <ToggleRow
        setting="msg-starting-soon"
        label={t("Starting soon reminder")}
        hint={t("A heads-up an hour before the start.")}
        {...bind("event_starting_soon")}
      />
      <ToggleRow
        setting="msg-ending-soon"
        label={t("Ending soon reminder")}
        hint={t("A heads-up an hour before the end, with the top 3.")}
        {...bind("event_ending_soon")}
      />
      {hasRounds && (
        <ToggleRow
          setting="msg-lightning"
          label={t("Lightning rounds")}
          hint={t("When a lightning round starts. Off means players only hear about it in game.")}
          {...bind("event_lightning")}
        />
      )}
      <ToggleRow
        setting="msg-pending"
        label={t("Staff alerts")}
        hint={t("Submissions waiting for review, and any problem starting or ending the event. Posted in the Admin channel.")}
        checked={STAFF_ALERTS.some((key) => isOn(messages, key))}
        onChange={(v) => STAFF_ALERTS.forEach((key) => onToggle(key, v))}
      />
    </div>
  );
}
