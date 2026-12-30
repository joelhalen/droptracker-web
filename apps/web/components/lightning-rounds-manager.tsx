"use client";

/**
 * The organiser's lightning rounds (suggestion #306): plan timed bonuses,
 * start one on the spot, end one early. Players aren't told about a planned
 * round until it starts.
 */
import { useEffect, useState, useTransition } from "react";
import type {
  EventDetail,
  EventTask,
  LightningEffect,
  LightningRound,
  LightningRoundInput,
  LightningRounds,
} from "@droptracker/api-types";
import {
  changeLightningRound,
  fetchLightningRounds,
  searchEventItems,
  searchEventNpcs,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { ItemNpcPicker, type PickerEntry } from "@/components/item-npc-picker";
import { LocalTime, TimezoneNote } from "@/components/local-time";
import { Alert, Badge, Button, fieldInputClass, Input, Textarea } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { isCompetitionKind } from "@/lib/competition";
import { useT } from "@/lib/i18n/areas/events";
import { effectLabel, effectLines, raceExample, scopeText, simpleRaceEffect } from "@/lib/lightning";

type Change = Parameters<typeof changeLightningRound>[2];

function toLocalInput(unix: number): string {
  const d = new Date(unix * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
const toUnix = (value: string) => Math.floor(new Date(value).getTime() / 1000);

const STATUS_ORDER = { active: 0, upcoming: 1, ended: 2 } as const;

export function LightningRoundsManager({
  groupId,
  event,
  tasks,
}: {
  groupId: number | null;
  event: EventDetail;
  tasks: EventTask[];
}) {
  const t = useT();
  const [data, setData] = useState<LightningRounds | null>(null);
  /** The round being edited, "new", or null. */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  /** An action that asks once more before it runs. */
  const [confirming, setConfirming] = useState<{ id: number; do: "end" | "delete" | "start" } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const over = event.status === "past";
  const running = event.status === "active";

  useEffect(() => {
    let active = true;
    const load = () =>
      fetchLightningRounds(groupId, event.id)
        .then((res) => {
          if (!active) return;
          if (res.ok) setData(res.result);
          else setError(res.message);
        })
        .catch(() => active && setError(t("Couldn't load the lightning rounds. Reload the page to try again.")));
    void load();
    // Planned rounds start by themselves: keep the list honest while it's open.
    const poll = running ? setInterval(load, 60_000) : null;
    return () => {
      active = false;
      if (poll) clearInterval(poll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, event.id, running]);

  function run(change: Change) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await changeLightningRound(groupId, event.id, change);
        if (!res.ok) {
          setError(res.message);
          return;
        }
        setData(res.result);
        setEditing(null);
        setConfirming(null);
      } catch (err) {
        setError(getErrorMessage(err, t("That didn't work. Please try again.")));
      }
    });
  }

  const rounds = [...(data?.rounds ?? [])].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.starts_at - b.starts_at,
  );
  const confirmText = { end: t("End it"), delete: t("Remove it"), start: t("Start it") };

  return (
    <div className="space-y-4">
      <p className="text-osrs-parchment-dark/70 text-sm">
        {t(
          "Timed bonuses inside the event, like double kills at one boss for two hours. Players only learn that surprise rounds exist. Each round stays hidden until it starts, then it is announced on Discord and in game.",
        )}
      </p>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t(
          "A round counts what happens while it runs, going by the submission's own time, so a late approval still gets its bonus. If two rounds overlap, the higher bonus counts. Progress read from Wise Old Man and awards you give by hand get no round bonus.",
        )}
      </p>
      {error && <Alert variant="error">{error}</Alert>}
      {data == null && !error && <p className="text-sm">{t("Loading…")}</p>}

      {data && !over && editing !== "new" && (
        <div data-setting="lightning-plan">
          <Button
            type="button"
            disabled={pending || data.rounds.length >= data.limit}
            onClick={() => setEditing("new")}
          >
            {t("Add a round")}
          </Button>
          {data.rounds.length >= data.limit && (
            <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
              {t("You have all {limit} rounds. Remove one to add another.", { limit: data.limit })}
            </p>
          )}
        </div>
      )}
      {data && editing === "new" && (
        <RoundForm
          event={event}
          groupId={groupId}
          tasks={tasks}
          effects={data.effects}
          pending={pending}
          onSave={(round) => run({ do: "create", round })}
          onCancel={() => setEditing(null)}
        />
      )}

      {data && rounds.length === 0 && editing !== "new" && (
        <p className="text-osrs-parchment-dark/60 text-sm">{t("No lightning rounds yet.")}</p>
      )}

      <ul className="space-y-3">
        {rounds.map((round) =>
          editing === round.id ? (
            <li key={round.id}>
              <RoundForm
                event={event}
                groupId={groupId}
                tasks={tasks}
                effects={data!.effects}
                round={round}
                pending={pending}
                onSave={(input) => run({ do: "update", id: round.id, round: input })}
                onCancel={() => setEditing(null)}
              />
            </li>
          ) : (
            <li key={round.id} className="border-osrs-bronze/30 space-y-1 rounded border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium">{round.title}</span>
                <Badge>
                  {round.status === "active"
                    ? t("Running")
                    : round.status === "upcoming"
                      ? t("Planned, hidden")
                      : t("Ended")}
                </Badge>
              </div>
              <p className="text-osrs-parchment-dark/70">
                <LocalTime unix={round.starts_at} /> – <LocalTime unix={round.ends_at} />
              </p>
              <p>{effectLines(round, event, t).join(" · ")}</p>
              {scopeText(round) && (
                <p className="text-osrs-parchment-dark/70">
                  {t("Counts for: {what}", { what: scopeText(round)! })}
                </p>
              )}
              {round.winner && (
                <p>
                  {t("First: {who}", {
                    who: round.winner.team_name ?? round.winner.player_name ?? t("Unknown"),
                  })}
                </p>
              )}
              {round.earned.length > 0 && (
                <ul className="text-osrs-parchment-dark/70 text-xs">
                  {round.earned.map((e) => (
                    <li key={e.team_id ?? "none"}>
                      {e.team_name ?? t("Unknown")}:{" "}
                      {[
                        e.points ? t("+{n} points", { n: e.points.toLocaleString("en-US") }) : null,
                        e.credit ? t("+{n} extra progress", { n: e.credit.toLocaleString("en-US") }) : null,
                        e.troops ? t("+{n} troops", { n: e.troops.toLocaleString("en-US") }) : null,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </li>
                  ))}
                </ul>
              )}
              {!over && round.status !== "ended" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {confirming?.id === round.id ? (
                    <>
                      <Button
                        size="sm"
                        type="button"
                        variant={confirming.do === "start" ? "primary" : "danger"}
                        disabled={pending}
                        onClick={() => run({ do: confirming.do, id: round.id })}
                      >
                        {confirmText[confirming.do]}
                      </Button>
                      <Button size="sm" variant="ghost" type="button" onClick={() => setConfirming(null)}>
                        {t("Cancel")}
                      </Button>
                    </>
                  ) : (
                    <>
                      {round.status === "upcoming" && running && (
                        <Button size="sm" type="button" disabled={pending} onClick={() => setConfirming({ id: round.id, do: "start" })}>
                          {t("Start now")}
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" type="button" disabled={pending} onClick={() => setEditing(round.id)}>
                        {round.status === "active" ? t("Change the end time") : t("Edit")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        type="button"
                        disabled={pending}
                        onClick={() => setConfirming({ id: round.id, do: round.status === "active" ? "end" : "delete" })}
                      >
                        {round.status === "active" ? t("End now") : t("Remove")}
                      </Button>
                    </>
                  )}
                </div>
              )}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}

function RoundForm({
  groupId,
  event,
  tasks,
  effects,
  round,
  pending,
  onSave,
  onCancel,
}: {
  groupId: number | null;
  event: EventDetail;
  tasks: EventTask[];
  effects: LightningEffect[];
  round?: LightningRound;
  pending: boolean;
  onSave: (round: LightningRoundInput) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const canStartNow = !round && event.status === "active";
  const endOnly = round?.status === "active";
  const [title, setTitle] = useState(round?.title ?? "");
  const [description, setDescription] = useState(round?.description ?? "");
  const [startNow, setStartNow] = useState(canStartNow);
  const [starts, setStarts] = useState(round ? toLocalInput(round.starts_at) : "");
  const [ends, setEnds] = useState(round ? toLocalInput(round.ends_at) : "");
  const [minutes, setMinutes] = useState("60");
  // A SOTW/BOTW round only asks how much everything counts (suggestion #312).
  // A round that already does more keeps the full form.
  const simple = simpleRaceEffect(event, effects, round);
  const [amounts, setAmounts] = useState({
    credit_multiplier: round?.credit_multiplier ?? (simple === "credit_multiplier" ? 2 : 1),
    points_multiplier: round?.points_multiplier ?? (simple === "points_multiplier" ? 2 : 1),
    first_points: round?.first_points ?? 0,
  });
  const [taskIds, setTaskIds] = useState<number[]>(round?.task_ids ?? []);
  const pick = (type: "npc" | "item"): PickerEntry[] =>
    (round?.targets ?? []).filter((x) => x.type === type).map((x) => ({ name: x.name, id: x.id }));
  const [npcs, setNpcs] = useState<PickerEntry[]>(() => pick("npc"));
  const [items, setItems] = useState<PickerEntry[]>(() => pick("item"));

  // One task (a race, a sweep) or none (Loot Rush): nothing to choose between.
  const showTasks = tasks.length > 1 && !isCompetitionKind(event.kind) && event.kind !== "loot_rush";
  const doesSomething = effects.some((e) => (e === "first_points" ? amounts[e] > 0 : amounts[e] > 1));
  const hasTimes = startNow ? Number(minutes) >= 5 : Boolean(ends && (endOnly || starts));
  const ready = endOnly ? Boolean(ends) : title.trim() !== "" && doesSomething && hasTimes;

  function submit() {
    if (endOnly) {
      onSave({ ends_at: toUnix(ends) });
      return;
    }
    onSave({
      title: title.trim(),
      description: description.trim(),
      ...(startNow
        ? { start_now: true, ends_at: Math.floor(Date.now() / 1000) + Math.round(Number(minutes) * 60) }
        : { starts_at: toUnix(starts), ends_at: toUnix(ends) }),
      ...Object.fromEntries(effects.map((e) => [e, amounts[e]])),
      scope: {
        task_ids: taskIds,
        targets: [
          ...npcs.map((n) => ({ type: "npc" as const, id: n.id ?? null, name: n.name })),
          ...items.map((n) => ({ type: "item" as const, id: n.id ?? null, name: n.name })),
        ],
      },
    });
  }

  const endInput = (
    <label className="grid min-w-0 gap-1 text-sm">
      {t("Ends")}
      <input
        type="datetime-local"
        className={fieldInputClass}
        max={event.ends_at ? toLocalInput(event.ends_at) : undefined}
        value={ends}
        disabled={pending}
        onChange={(e) => setEnds(e.target.value)}
      />
    </label>
  );

  return (
    <div className="border-osrs-gold/40 space-y-4 rounded border p-4">
      {endOnly ? (
        <>
          <p className="text-osrs-parchment-dark/70 text-sm">
            {t("This round is running, so only its end time can change.")}
          </p>
          {endInput}
          <TimezoneNote />
        </>
      ) : (
        <>
          <label className="grid gap-1 text-sm">
            {t("Name")}
            <Input
              value={title}
              maxLength={80}
              placeholder={simple ? t("Double points Saturday") : t("Double Callisto")}
              disabled={pending}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full"
            />
          </label>

          <fieldset className="space-y-3">
            <legend className="mb-1 text-sm font-medium">{t("When")}</legend>
            {canStartNow && (
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={startNow} onChange={() => setStartNow(true)} disabled={pending} />
                  {t("Start now")}
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={!startNow} onChange={() => setStartNow(false)} disabled={pending} />
                  {t("Plan it for later")}
                </label>
              </div>
            )}
            {startNow ? (
              <label className="grid gap-1 text-sm">
                {t("How long, in minutes")}
                <Input
                  type="number"
                  min={5}
                  value={minutes}
                  disabled={pending}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-32"
                />
              </label>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid min-w-0 gap-1 text-sm">
                    {t("Starts")}
                    <input
                      type="datetime-local"
                      className={fieldInputClass}
                      min={event.starts_at ? toLocalInput(event.starts_at) : undefined}
                      max={event.ends_at ? toLocalInput(event.ends_at) : undefined}
                      value={starts}
                      disabled={pending}
                      onChange={(e) => setStarts(e.target.value)}
                    />
                  </label>
                  {endInput}
                </div>
                <TimezoneNote />
              </>
            )}
          </fieldset>

          {simple ? (
            <label className="grid gap-1 text-sm">
              {t("Everything counts")}
              <select
                className={`${fieldInputClass} w-32`}
                value={amounts[simple]}
                disabled={pending}
                onChange={(e) => setAmounts({ ...amounts, [simple]: Number(e.target.value) })}
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}x
                  </option>
                ))}
              </select>
              <span className="text-osrs-parchment-dark/60 text-xs">
                {raceExample(event, amounts[simple], t)}
              </span>
            </label>
          ) : (
            <>
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">{t("What it does")}</legend>
                {effects.map((effect) => (
                  <label key={effect} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>{effectLabel(effect, event, t)}</span>
                    {effect === "first_points" ? (
                      <Input
                        type="number"
                        min={0}
                        max={100000}
                        value={amounts.first_points}
                        disabled={pending}
                        onChange={(e) => setAmounts({ ...amounts, first_points: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                        className="w-28"
                      />
                    ) : (
                      <select
                        className={`${fieldInputClass} w-28`}
                        value={amounts[effect]}
                        disabled={pending}
                        onChange={(e) => setAmounts({ ...amounts, [effect]: Number(e.target.value) })}
                      >
                        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n === 1 ? t("Normal") : `${n}x`}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                ))}
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="mb-1 text-sm font-medium">{t("What counts")}</legend>
                <p className="text-osrs-parchment-dark/60 text-xs">
                  {t("Leave everything empty and the round covers the whole event.")}
                </p>
                {showTasks && (
                  <details open={taskIds.length > 0}>
                    <summary className="cursor-pointer text-sm">
                      {taskIds.length
                        ? t("Only these tasks ({n} chosen)", { n: taskIds.length })
                        : t("Only some tasks")}
                    </summary>
                    <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
                      {tasks.map((task) => (
                        <label key={task.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={taskIds.includes(task.id)}
                            disabled={pending}
                            onChange={(e) =>
                              setTaskIds(e.target.checked ? [...taskIds, task.id] : taskIds.filter((x) => x !== task.id))
                            }
                          />
                          {task.label}
                        </label>
                      ))}
                    </div>
                  </details>
                )}
                <details open={npcs.length > 0}>
                  <summary className="cursor-pointer text-sm">{t("Only some bosses")}</summary>
                  <div className="mt-2">
                    <ItemNpcPicker kind="npc" selected={npcs} disabled={pending} onChange={setNpcs} search={(q) => searchEventNpcs(groupId, q)} />
                  </div>
                </details>
                <details open={items.length > 0}>
                  <summary className="cursor-pointer text-sm">{t("Only some items")}</summary>
                  <div className="mt-2">
                    <ItemNpcPicker kind="item" selected={items} disabled={pending} onChange={setItems} search={(q) => searchEventItems(groupId, q)} />
                  </div>
                </details>
              </fieldset>
            </>
          )}

          <label className="grid gap-1 text-sm">
            {t("Message to players (optional)")}
            <Textarea
              value={description}
              maxLength={500}
              rows={2}
              disabled={pending}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full"
            />
          </label>
        </>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending || !ready} onClick={submit}>
          {pending ? t("Saving…") : !endOnly && startNow ? t("Start this round") : t("Save round")}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </div>
  );
}
