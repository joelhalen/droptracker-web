"use client";

/**
 * The event manager's General tab: name, dates, sign-ups, review rules and
 * privacy. It used to be an inline form that opened above the tab bar from an
 * "Edit" link; it is now always-on, grouped into sections, with one save bar
 * that knows when something is unsaved.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  EVENT_FORMATION_MODES,
  EVENT_SUBMISSION_POLICIES,
  type EventDetail,
  type EventScheduleInput,
  type EventTeam,
} from "@droptracker/api-types";
import {
  FORMATION_MODE_HELP,
  FORMATION_MODE_LABELS,
  SUBMISSION_POLICY_HELP,
  SUBMISSION_POLICY_LABELS,
  soloAllowed,
} from "@/lib/events";
import { AddWeekButton } from "@/components/add-week-button";
import { DateRangeCalendar } from "@/components/date-range-calendar";
import { isCompetitionKind, isTeamRace, raceBanner, raceTakesSignups } from "@/lib/competition";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import { materializeSchedule } from "@/lib/event-schedule";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { Alert, Button } from "@/components/ui";
import { EventDescriptionField, SavedEventBanner } from "@/components/event-description-field";
import { EventScheduleBuilder } from "@/components/event-schedule-builder";
import { TimezoneNote } from "@/components/local-time";
import { updateGroupEvent } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";

/** Convert a datetime-local value to unix seconds (or null). */
const toUnix = (v: string): number | null => (v ? Math.floor(new Date(v).getTime() / 1000) : null);
/** Convert unix seconds to a datetime-local value (or ""). */
const fromUnix = (v: number | null): string => {
  if (!v) return "";
  const d = new Date(v * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** An event's stored recurring rule as builder input (null = continuous). */
const scheduleInputFor = (event: EventDetail): EventScheduleInput | null =>
  event.schedule?.rule ? { tz: "UTC", rule: event.schedule.rule } : null;

const draftFromEvent = (event: EventDetail) => ({
  name: event.name,
  description: event.description ?? "",
  startsAt: fromUnix(event.starts_at),
  endsAt: fromUnix(event.ends_at),
  schedule: scheduleInputFor(event),
  formationMode: event.formation_mode,
  joinCode: event.join_code ?? "",
  hideUntilStart: event.hide_until_start,
  isPrivate: event.visibility === "private",
  requiresConfirmation: event.requires_confirmation,
  allowLiveEdits: event.allow_live_edits,
  effortVisibility: event.effort_visibility,
  tasksVisibility: event.tasks_visibility,
  allowLateSignups: event.allow_late_signups,
  teamChatTags: event.team_chat_tags,
  partialPoints: event.partial_points,
  partialPointsDisplay: event.partial_points_display,
  submissionPolicy: event.submission_policy,
  leadershipEnabled: event.leadership.enabled,
  coLeaders: event.leadership.co_leaders,
  leaderSelection: event.leadership.selection,
});
type Draft = ReturnType<typeof draftFromEvent>;

export const GENERAL_TAB_LEAVE_MESSAGE = msg(
  "The General tab has unsaved changes. They stay on the tab for now, but nothing changes until you save. Switch tabs anyway?",
);

function Section({
  title,
  hint,
  setting,
  children,
}: {
  title: string;
  hint?: string;
  /** Settings-search anchor (lib/event-settings-search.ts). */
  setting?: string;
  children: React.ReactNode;
}) {
  return (
    <section data-setting={setting} className="border-osrs-bronze/25 space-y-3 rounded border p-4">
      <div>
        <h4 className="text-osrs-gold text-sm font-semibold">{title}</h4>
        {hint && <p className="text-osrs-parchment-dark/60 mt-0.5 text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Check({
  checked,
  onChange,
  label,
  help,
  setting,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: React.ReactNode;
  help: React.ReactNode;
  /** Settings-search anchor (lib/event-settings-search.ts). */
  setting?: string;
}) {
  return (
    <label data-setting={setting} className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4"
      />
      <span>
        {label}
        <span className="text-osrs-parchment-dark/60 block text-xs">{help}</span>
      </span>
    </label>
  );
}

export function EventGeneralSetup({
  groupId,
  event,
  teams,
  onSaved,
  onDirtyChange,
}: {
  groupId: number | null;
  event: EventDetail;
  teams: EventTeam[];
  /** The saved event, so the manager can refresh tasks, teams and header. */
  onSaved: (updated: EventDetail) => void;
  /** Reported so the manager can warn before switching tabs. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const t = useT();
  const baseline = useMemo(() => draftFromEvent(event), [event]);
  const [draft, setDraft] = useState<Draft>(baseline);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  // The event changes under this tab too (a bingo save, a reload). Follow it
  // while nothing is being edited; never overwrite unsaved input.
  useEffect(() => {
    if (!dirtyRef.current) setDraft(baseline);
  }, [baseline]);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useUnsavedChanges(dirty);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setSavedNote(false);
    setDraft((d) => ({ ...d, [key]: value }));
  };

  const isClanVsClan = event.mode === "clan_vs_clan";
  // A SOTW/BOTW has no board or tasks, and a solo one has no teams, so those
  // settings only show when an event already has them switched on.
  const race = isCompetitionKind(event.kind);
  const soloRace = race && !isTeamRace(event.competition);

  const save = () => {
    if (!draft.name.trim()) return;
    // Board-game events are refused a schedule (their turn timers keep running
    // between windows), so send null and a kind change clears any stored rule.
    const schedule =
      event.kind === "board_game" || event.kind === "conquest" ? null : draft.schedule;
    if (schedule) {
      const problem = materializeSchedule(
        schedule.rule,
        toUnix(draft.startsAt),
        toUnix(draft.endsAt),
        t,
      ).error;
      if (problem) {
        setError(problem);
        return;
      }
    }
    // Switching to free-for-all splits every shared team into one team per
    // player (server-side, ledger re-folded per player), which can't be undone.
    const sharedTeams = teams.filter((team) => (team.member_count ?? team.members?.length ?? 0) > 1);
    if (
      draft.formationMode === "solo" &&
      event.formation_mode !== "solo" &&
      sharedTeams.length > 0 &&
      !window.confirm(
        t.plural(
          sharedTeams.length,
          "Make this event a free-for-all? Its team will be split so every player is a team of their own, keeping their own progress and points. This can't be undone.",
          "Make this event a free-for-all? Its {count} teams will be split so every player is a team of their own, keeping their own progress and points. This can't be undone.",
        ),
      )
    ) {
      return;
    }
    startTransition(async () => {
      setError(null);
      try {
        const res = await updateGroupEvent(groupId, event.id, {
          name: draft.name,
          description: draft.description || undefined,
          starts_at: toUnix(draft.startsAt),
          ends_at: toUnix(draft.endsAt),
          schedule,
          formation_mode: draft.formationMode,
          join_code: draft.joinCode.trim() || null,
          ...(draft.hideUntilStart !== event.hide_until_start
            ? { hide_until_start: draft.hideUntilStart }
            : {}),
          visibility: draft.isPrivate ? "private" : "public",
          requires_confirmation: draft.requiresConfirmation,
          allow_live_edits: draft.allowLiveEdits,
          effort_visibility: draft.effortVisibility,
          tasks_visibility: draft.tasksVisibility,
          allow_late_signups: draft.allowLateSignups,
          team_chat_tags: draft.teamChatTags,
          partial_points: draft.partialPoints,
          partial_points_display: draft.partialPointsDisplay,
          submission_policy: draft.submissionPolicy,
          leadership: {
            enabled: draft.leadershipEnabled,
            co_leaders: draft.coLeaders,
            selection: draft.leaderSelection,
          },
        });
        const { event: updated } = unwrapActionResult(res);
        // Adopt the server's view now, so the baseline effect doesn't wait a
        // render with the stale event and flag the fresh draft as dirty.
        setDraft(draftFromEvent(updated));
        setSavedNote(true);
        onSaved(updated);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the event. Please try again.")));
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="heading-rule text-osrs-gold pb-1 text-lg font-semibold">{t("General setup")}</h3>
      </div>
      {error && <Alert variant="error">{error}</Alert>}

      <Section setting="general-basics" title={t("Basics")}>
        <label data-setting="event-name" className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Event name")}</span>
          <input
            value={draft.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={t("Event name")}
            aria-invalid={!draft.name.trim() || undefined}
            className={field}
          />
        </label>
        <EventDescriptionField
          setting="event-description"
          groupId={groupId}
          eventId={event.id}
          value={draft.description}
          onChange={(v) => set("description", v)}
          className={field}
        />
        <SavedEventBanner
          setting="event-banner"
          groupId={groupId}
          eventId={event.id}
          url={event.banner_url ?? null}
          onSaved={(banner_url) => onSaved({ ...event, banner_url })}
          race={raceBanner(event)}
        />
      </Section>

      <Section
        setting="general-schedule"
        title={t("Schedule")}
        hint={t("When the event runs. A draft with a start date goes live on its own at that time.")}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label data-setting="event-starts" className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Starts")}</span>
            <input
              type="datetime-local"
              value={draft.startsAt}
              onChange={(e) => set("startsAt", e.target.value)}
              className={field}
            />
          </label>
          <label data-setting="event-ends" className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Ends")}</span>
            <input
              type="datetime-local"
              value={draft.endsAt}
              onChange={(e) => set("endsAt", e.target.value)}
              className={field}
            />
            <AddWeekButton
              startsAt={draft.startsAt}
              endsAt={draft.endsAt}
              onChange={(v) => set("endsAt", v)}
            />
          </label>
        </div>
        <DateRangeCalendar
          startsAt={draft.startsAt}
          endsAt={draft.endsAt}
          startLocked={event.status !== "draft"}
          disabled={event.competition?.source_mode === "linked"}
          onChange={(next) => {
            set("startsAt", next.startsAt);
            set("endsAt", next.endsAt);
          }}
        />
        {event.competition?.source_mode === "linked" && (
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t(
              "This event mirrors a WiseOldMan competition — its dates follow the competition and sync automatically.",
            )}
          </p>
        )}
        <TimezoneNote className="text-osrs-parchment-dark/60 block text-xs" />
        {/* Recurring windows (web82a): the same builder the setup wizard
            uses; elapsed windows on a live event are frozen server-side. */}
        {(!race || event.schedule != null) && (
        <div data-setting="event-recurring">
        <EventScheduleBuilder
          value={draft.schedule}
          onChange={(schedule) => set("schedule", schedule)}
          startsAt={toUnix(draft.startsAt)}
          endsAt={toUnix(draft.endsAt)}
          kind={event.kind}
          status={event.status}
        />
        </div>
        )}
      </Section>

      {(!soloRace || raceTakesSignups(event)) && (
        <Section setting="general-signups" title={soloRace ? t("Sign-ups") : t("Teams and sign-ups")}>
          {!soloRace && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label data-setting="team-formation" className="block text-sm">
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Team formation")}</span>
                <select
                  value={draft.formationMode}
                  onChange={(e) =>
                    set("formationMode", e.target.value as EventDetail["formation_mode"])
                  }
                  className={field}
                >
                  {EVENT_FORMATION_MODES.filter(
                    (m) =>
                      m !== "solo" ||
                      event.formation_mode === "solo" ||
                      soloAllowed(event.kind, event.mode),
                  ).map((m) => (
                    <option key={m} value={m}>
                      {t(FORMATION_MODE_LABELS[m])}
                    </option>
                  ))}
                </select>
                {draft.formationMode === "solo" && (
                  <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
                    {t(FORMATION_MODE_HELP.solo)}
                  </span>
                )}
              </label>
              <label data-setting="join-code" className="block text-sm">
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                  {t("Join code (self join only, blank for open sign-up)")}
                </span>
                <input
                  value={draft.joinCode}
                  onChange={(e) => set("joinCode", e.target.value)}
                  maxLength={32}
                  placeholder={t("Optional code players must enter")}
                  className={field}
                />
              </label>
            </div>
          )}
          {(soloRace || draft.formationMode !== "admin_assign") && (
            <Check
              checked={draft.allowLateSignups}
              onChange={(v) => set("allowLateSignups", v)}
              setting="late-signups"
              label={t("Keep sign-ups open after the event starts")}
              help={t("Off by default: sign-ups close when the event begins and the Discord sign-up post drops its button. Turn this on to let latecomers join mid-event. You can still add players by hand either way.")}
            />
          )}
          {!soloRace && (
            <>
              <Check
                checked={draft.teamChatTags}
                onChange={(v) => set("teamChatTags", v)}
                setting="team-chat-tags"
                label={t("Show team tags in clan chat")}
                help={t("Players using the RuneLite plugin see each teammate's team tag and colour next to their name in clan chat. Turn this off for free-for-all events, where every player is their own team.")}
              />

              {/* Team leadership (web48a): leaders hold executive authority. On
                  board-game events they trigger the rolls and run the shop. */}
              <fieldset className="border-osrs-bronze/20 space-y-3 rounded border p-3">
                <legend className="text-osrs-parchment-dark/70 px-1 text-xs">{t("Team leadership")}</legend>
                <Check
                  checked={draft.leadershipEnabled}
                  onChange={(v) => set("leadershipEnabled", v)}
                  setting="team-leaders"
                  label={t("Teams have a leader")}
                  help={t("The leader makes the executive calls for their team. On board-game events only they can trigger dice rolls and buy or use shop items. Pick each team's leader on the Teams tab.")}
                />
                {draft.leadershipEnabled && (
                  <>
                    <Check
                      checked={draft.coLeaders}
                      onChange={(v) => set("coLeaders", v)}
                      setting="co-leaders"
                      label={t("Allow a co-leader")}
                      help={t("Shares the leader's authority; the leader can appoint their own.")}
                    />
                    <label data-setting="leader-selection" className="block text-sm sm:max-w-xs">
                      <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                        {t("How leaders are chosen")}
                      </span>
                      <select
                        value={draft.leaderSelection}
                        onChange={(e) =>
                          set("leaderSelection", e.target.value as "admin" | "election")
                        }
                        className={field}
                      >
                        <option value="admin">{t("Admins assign leaders")}</option>
                        <option value="election">{t("Teams elect their leader (majority vote)")}</option>
                      </select>
                      <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
                        {t("Admin assignment always works as an override, either way. Members vote on their team's page.")}
                      </span>
                    </label>
                  </>
                )}
              </fieldset>
            </>
          )}
        </Section>
      )}

      <Section setting="general-submissions" title={t("Submissions and review")}>
        <label data-setting="submission-policy" className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Submission policy")}</span>
          <select
            value={draft.submissionPolicy}
            onChange={(e) =>
              set("submissionPolicy", e.target.value as EventDetail["submission_policy"])
            }
            className={field}
          >
            {EVENT_SUBMISSION_POLICIES.map((p) => (
              <option key={p} value={p}>
                {t(SUBMISSION_POLICY_LABELS[p])}
              </option>
            ))}
          </select>
          <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
            {t(SUBMISSION_POLICY_HELP[draft.submissionPolicy])}
          </span>
        </label>
        <Check
          checked={draft.requiresConfirmation}
          onChange={(v) => set("requiresConfirmation", v)}
          setting="require-confirmation"
          label={rich(t, "Require manual confirmation for <em>every</em> completion", {
            em: (c) => <em>{c}</em>,
          })}
          help={race ? t("Kills, XP and bonuses wait in Review until an admin confirms them. Leave this off unless you want to check everything by hand.") : t("All automatic completions queue in Review until an admin confirms them. You can also require review per task on the Tasks tab.")}
        />
        {/* Edits to the bingo board. */}
        {(!race || event.allow_live_edits) && (
          <Check
            checked={draft.allowLiveEdits}
            onChange={(v) => set("allowLiveEdits", v)}
            setting="live-edits"
            label={t("Allow live edits after the event starts")}
            help={event.kind === "loot_rush" ? t("Allow organizers to change tracked bosses and the rotation during Gold Rush.") : t("Keeps the bingo board editable while the event runs. Tasks and teams are always adjustable mid-event, and scoring changes ask whether to re-score existing progress. Every change is audited.")}
          />
        )}
      </Section>

      {/* Partial points (web156a): only task and bingo events score on task
          points; the other kinds rank on their own rules. Keep in step with
          PARTIAL_EVENT_KINDS in the backend's services/event_partial_points.py. */}
      {(event.kind === "standard" || event.kind === "bingo") && (
        <Section title={t("Scoring")}>
          <Check
            checked={draft.partialPoints}
            onChange={(v) => set("partialPoints", v)}
            setting="partial-points"
            label={t("Give partial points for unfinished list tasks")}
            help={
              <>
                {t("Applies to \"Points from a list\", \"All items from a list\" and \"Different items from a list\" tasks. When the event ends, a team that didn't finish still gets its share of the task's points. Example: a 10 point task with a 10 point goal pays 6 to a team that collected 6, and a 10 point task needing 10 different items pays 4 to a team that got 4 of them. An item task can set its own points per item instead. Off by default, where an unfinished task scores nothing.")}
                {event.status === "past" && ` ${t("Changing this now updates the final scores.")}`}
              </>
            }
          />
          {draft.partialPoints && (
            <Check
              checked={draft.partialPointsDisplay === "separate"}
              onChange={(v) => set("partialPointsDisplay", v ? "separate" : "folded")}
              setting="partial-points-display"
            label={t("Show partial points separately while the event runs")}
              help={t("While the event runs, the standings already count the partial points each team would get if it ended now. Off: they are added into the team's score. On: the score shows only finished tasks, with the partial points beside it (for example 40 +6).")}
            />
          )}
        </Section>
      )}

      <Section setting="general-privacy" title={t("Privacy and visibility")}>
        {event.status === "draft" && (
          <Check
            checked={draft.hideUntilStart}
            onChange={(v) => set("hideUntilStart", v)}
            setting="hide-until-start"
            label={t("Hide event until it starts")}
            help={t("Only event managers and admins can see it until the scheduled start or manual launch. This also hides sign-ups and delays Discord announcements. Earlier posts may still be visible.")}
          />
        )}
        {event.status === "draft" && draft.hideUntilStart && !draft.allowLateSignups &&
          draft.formationMode !== "admin_assign" && (
            <p className="text-osrs-gold text-sm">
              {t("Players cannot sign up before the reveal. Add them yourself or keep sign-ups open after the start.")}
            </p>
          )}
        <Check
          checked={draft.isPrivate}
          onChange={(v) => set("isPrivate", v)}
          setting="private-event"
          label={t("Keep this event private")}
          help={
            isClanVsClan
              ? t("Hidden from the public events list and search. Only members of the participating clans and event admins can see it.")
              : t("Hidden from the public events list and search. Only members of the group and event admins can see it.")
          }
        />
        {/* Nothing to hide on a race. */}
        {(!race || event.tasks_visibility === "admins") && (
          <Check
            checked={draft.tasksVisibility === "admins"}
            onChange={(v) => set("tasksVisibility", v ? "admins" : "public")}
            setting="hide-tasks"
            label={t("Hide the board and tasks from participants")}
            help={t("Only event admins and event managers see the task list, the bingo board or game-board tiles, and the board images posted to Discord and shown in-game. Everyone else still sees the event, its teams and standings, and is told what they completed as it happens. Use it to play blind, or to keep a board under wraps until you un-tick it and reveal it.")}
          />
        )}
        {/* A race ranks on kills, XP or points, not on hours. */}
        {(!race || event.effort_visibility === "admins") && (
          <Check
            checked={draft.effortVisibility === "admins"}
            onChange={(v) => set("effortVisibility", v ? "admins" : "public")}
            setting="ehe-private"
            label={t("Keep EHE private to event managers")}
            help={t("EHE (Efficient Hours towards Event) estimates how long each player spent working on this event's tasks. It stays on the team and player pages by default; tick this to confine it to your effort report, which some clans prefer since a public per-member effort column can read as “here's who did the least”. Effort is recorded either way, so you can un-tick it later and the full history appears.")}
          />
        )}
      </Section>

      <div className="border-osrs-bronze/30 bg-osrs-brown-dark/95 sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded border px-4 py-3">
        <span
          className={`text-sm ${dirty ? "text-osrs-gold-bright" : "text-osrs-parchment-dark/60"}`}
          role="status"
        >
          {dirty ? t("Unsaved changes") : savedNote ? t("Saved") : t("No unsaved changes")}
        </span>
        {!draft.name.trim() && (
          <span className="text-osrs-red text-xs">{t("The event needs a name.")}</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setDraft(baseline);
              setError(null);
            }}
            disabled={pending || !dirty}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm disabled:opacity-40"
          >
            {t("Discard")}
          </button>
          <Button
            variant="primary"
            size="sm"
            onClick={save}
            disabled={pending || !dirty || !draft.name.trim()}
          >
            {pending ? t("Saving…") : t("Save changes")}
          </Button>
        </span>
      </div>
    </div>
  );
}
