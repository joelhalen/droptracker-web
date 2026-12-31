"use client";

/**
 * "Start from a template" — browse saved event templates (public + the
 * clan's own private saves), preview one, and instantiate it as a fresh
 * draft event ("Saving/Rerunning Events"). Rendered as the alternative
 * branch of the event-create flow; the sibling of EventTaskLibraryPicker,
 * one level up.
 *
 * Instantiation is lenient server-side: tasks that no longer validate
 * (renamed items/NPCs) are skipped and reported — when that happens we show
 * the report before navigating so the admin knows what to rebind.
 */

import type { Route } from "next";
import { useEffect, useState, useTransition } from "react";
import type {
  EventTemplateDetail,
  EventTemplateInstantiateResult,
  EventTemplateSummary,
} from "@droptracker/api-types";
import {
  getEventTemplate,
  instantiateEventTemplate,
  searchEventTemplates,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/events";
import { TASK_TYPE_LABELS } from "@/lib/events";
import { Alert, Button, buttonVariants } from "@/components/ui";
import { DateRangeCalendar } from "@/components/date-range-calendar";
import { TimezoneNote } from "@/components/local-time";
import Link from "next/link";
import { useRouter } from "next/navigation";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";

const toUnix = (v: string): number | null => (v ? Math.floor(new Date(v).getTime() / 1000) : null);

function eventPath(groupId: number | null, eventId: number): Route {
  return (
    groupId == null ? `/admin/events/${eventId}` : `/groups/${groupId}/events/${eventId}`
  ) as Route;
}

export function EventTemplatePicker({ groupId }: { groupId: number | null }) {
  const router = useRouter();
  const t = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<EventTemplateSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Selected template: summary immediately, detail (preview) fetched lazily.
  const [selected, setSelected] = useState<EventTemplateSummary | null>(null);
  const [detail, setDetail] = useState<EventTemplateDetail | null>(null);

  // Instantiate form.
  const [name, setName] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [includeTeams, setIncludeTeams] = useState(true);
  const [includeDiscord, setIncludeDiscord] = useState(true);
  const [pending, startTransition] = useTransition();
  // Set when instantiation skipped tasks — show the report before navigating.
  const [created, setCreated] = useState<EventTemplateInstantiateResult | null>(null);

  const doSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSearching(true);
    setError(null);
    try {
      setResults(await searchEventTemplates(groupId, { query: query.trim() || undefined }));
    } catch (err) {
      setError(getErrorMessage(err, t("Template search failed. Please try again.")));
    } finally {
      setSearching(false);
    }
  };

  // List everything up front — the catalogue is small and browsing beats
  // guessing search terms.
  useEffect(() => {
    void doSearch();
  }, []);

  const pick = (tmpl: EventTemplateSummary) => {
    setSelected(tmpl);
    setDetail(null);
    setName(tmpl.name);
    setIncludeTeams(true);
    setIncludeDiscord(true);
    setCreated(null);
    setError(null);
    getEventTemplate(groupId, tmpl.id)
      .then(setDetail)
      .catch(() => setDetail(null)); // preview is a nicety, not a blocker
  };

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !name.trim()) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await instantiateEventTemplate(groupId, selected.id, {
          name: name.trim(),
          starts_at: toUnix(startsAt),
          ends_at: toUnix(endsAt),
          include_teams: includeTeams,
          // Only meaningful when the template saved Discord settings.
          include_discord: detail?.preview.discord ? includeDiscord : false,
        });
        const discordNote = res.discord && (!res.discord.applied || res.discord.dropped > 0);
        if (res.skipped_tasks.length || discordNote) {
          setCreated(res); // surface the report; navigate on click
        } else {
          router.push(eventPath(groupId, res.id));
        }
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't create the event. Please try again.")));
      }
    });
  };

  if (created) {
    const discord = created.discord;
    // A negative index is a setting (hot zones, a race's config), not a task.
    const skippedTasks = created.skipped_tasks.filter((task) => task.index >= 0);
    return (
      <div className="space-y-3">
        {skippedTasks.length > 0 && (
          <Alert variant="info">
            {t.plural(
              skippedTasks.length,
              "The event was created, but {count} task from the template no longer validates and was skipped. Its bingo cell (if any) is unbound — rebind or replace it in the event manager.",
              "The event was created, but {count} tasks from the template no longer validate and were skipped. Their bingo cells (if any) are unbound — rebind or replace them in the event manager.",
            )}
          </Alert>
        )}
        {skippedTasks.length === 0 && created.skipped_tasks.length > 0 && (
          <Alert variant="info">
            {t("The event was created, but not everything in the template could be carried over.")}
          </Alert>
        )}
        {created.skipped_tasks.length > 0 && (
          <ul className="border-osrs-bronze/20 divide-osrs-bronze/10 divide-y rounded border text-sm">
            {created.skipped_tasks.map((task) => (
              <li key={task.index} className="px-3 py-2">
                <span className="font-medium">{task.label}</span>
                <span className="text-osrs-parchment-dark/60 block text-xs">{task.reason}</span>
              </li>
            ))}
          </ul>
        )}
        {discord && !discord.applied && (
          <Alert variant="info">
            {t("The saved Discord settings weren't used.")}{" "}
            {discord.reason ?? t("Set them up on the event's Discord tab.")}
          </Alert>
        )}
        {discord?.applied && discord.dropped > 0 && (
          <Alert variant="info">
            {t.plural(
              discord.dropped,
              "The saved Discord settings were used, but {count} channel or role is no longer on the server and was left out. Check the event's Discord tab.",
              "The saved Discord settings were used, but {count} channels or roles are no longer on the server and were left out. Check the event's Discord tab.",
            )}
          </Alert>
        )}
        <Link
          href={eventPath(groupId, created.id)}
          className={buttonVariants({ variant: "primary" })}
        >
          {t("Open the new event →")}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}
      <form onSubmit={doSearch} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Search templates by name…")}
          className={`${field} flex-1`}
        />
        <button
          type="submit"
          disabled={searching}
          className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-2 text-sm disabled:opacity-50"
        >
          {searching ? t("Searching…") : t("Search")}
        </button>
      </form>

      {results && (
        <ul className="border-osrs-bronze/20 max-h-72 space-y-0 overflow-y-auto rounded border">
          {results.length ? (
            results.map((tmpl) => (
              <li key={tmpl.id}>
                <button
                  type="button"
                  onClick={() => pick(tmpl)}
                  className={`hover:bg-osrs-bronze/10 block w-full px-3 py-2 text-left text-sm ${
                    selected?.id === tmpl.id ? "bg-osrs-bronze/15" : ""
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{tmpl.name}</span>
                    <span
                      className={`rounded border px-1 text-[10px] uppercase ${
                        tmpl.visibility === "private"
                          ? "border-osrs-bronze/40 text-osrs-parchment-dark/70"
                          : "border-osrs-gold/40 text-osrs-gold/90"
                      }`}
                      title={
                        tmpl.visibility === "private"
                          ? t("Saved privately — only your clan sees it")
                          : t("Shared publicly — any clan can run it")
                      }
                    >
                      {tmpl.visibility === "private" ? t("Private") : t("Public")}
                    </span>
                    {tmpl.times_used > 0 && (
                      <span className="text-osrs-parchment-dark/50 ml-auto text-xs">
                        {t("used {count}×", { count: tmpl.times_used })}
                      </span>
                    )}
                  </span>
                  <span className="text-osrs-parchment-dark/60 block text-xs">
                    {t.plural(tmpl.task_count, "{count} task", "{count} tasks")}
                    {tmpl.has_bingo
                      ? ` · ${t("{size}×{size} bingo board", { size: tmpl.board_size })}`
                      : ""}
                    {tmpl.team_count
                      ? ` · ${t.plural(tmpl.team_count, "{count} team", "{count} teams")}`
                      : ""}
                    {tmpl.description ? ` — ${tmpl.description}` : ""}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="text-osrs-parchment-dark/50 px-3 py-2 text-xs">
              {t("No templates yet. Open a finished event and use “Save as template” to create one.")}
            </li>
          )}
        </ul>
      )}

      {selected && (
        <form
          onSubmit={onCreate}
          className="border-osrs-bronze/25 bg-osrs-brown-dark/30 grid gap-3 rounded-lg border p-4"
        >
          <h4 className="text-osrs-gold text-sm font-semibold">
            {t("New event from “{name}”", { name: selected.name })}
          </h4>
          {detail && (
            <div className="text-osrs-parchment-dark/70 space-y-1 text-xs">
              {detail.preview.tasks.length > 0 && (
                <p className="line-clamp-3">
                  <span className="text-osrs-parchment-dark/50">{t("Tasks:")}</span>{" "}
                  {detail.preview.tasks
                    .map((task) =>
                      task.label
                        ? `${task.label}`
                        : (TASK_TYPE_LABELS as Record<string, string>)[task.type]
                          ? t((TASK_TYPE_LABELS as Record<string, string>)[task.type]!)
                          : task.type,
                    )
                    .join(", ")}
                </p>
              )}
              {detail.preview.teams.length > 0 && (
                <p>
                  <span className="text-osrs-parchment-dark/50">{t("Teams:")}</span>{" "}
                  {detail.preview.teams.join(", ")}
                </p>
              )}
            </div>
          )}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            placeholder={t("Event name")}
            className={field}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Starts")}</span>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className={field}
              />
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Ends")}</span>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
                className={field}
              />
            </label>
          </div>
          <DateRangeCalendar
            startsAt={startsAt}
            endsAt={endsAt}
            onChange={(next) => {
              setStartsAt(next.startsAt);
              setEndsAt(next.endsAt);
            }}
          />
          <TimezoneNote className="text-osrs-parchment-dark/60 block text-xs" />
          {selected.team_count > 0 && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeTeams}
                onChange={(e) => setIncludeTeams(e.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                {t("Create the template's teams ({count})", { count: selected.team_count })}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t("Empty teams with the saved names — members always start fresh.")}
                </span>
              </span>
            </label>
          )}
          {detail?.preview.discord && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={includeDiscord}
                onChange={(e) => setIncludeDiscord(e.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>
                {t("Use the saved Discord settings")}
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t.plural(detail.preview.discord.channels, "{count} channel", "{count} channels")}
                  {detail.preview.discord.pings > 0
                    ? `, ${t.plural(detail.preview.discord.pings, "{count} ping role", "{count} ping roles")}`
                    : ""}
                  {detail.preview.discord.team_channels ? `, ${t("team channels")}` : ""}.{" "}
                  {t("Only used if you can post to the server they were saved for.")}
                </span>
              </span>
            </label>
          )}
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t(
              "The new event starts as a draft — tweak anything (tasks, board, teams, Discord) before activating it.",
            )}
          </p>
          <Button
            type="submit"
            variant="secondary"
            className="justify-self-start"
            loading={pending}
            loadingLabel={t("Creating…")}
            disabled={!name.trim()}
          >
            {t("Create event from template")}
          </Button>
        </form>
      )}
    </div>
  );
}
