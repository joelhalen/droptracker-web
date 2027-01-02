"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type {
  BoardDetail,
  EventCompletion,
  EventPetCategory,
  EventTask,
  EventTeam,
} from "@droptracker/api-types";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import {
  completionMatchesFilter,
  petAwardNames,
  restoreOptimisticRow,
  sweepAwardGroups,
  sweepAwardPart,
  taskConfig,
  taskConfigItems,
  taskConfigPaths,
} from "@/lib/events";
import { Alert, EmptyState } from "@/components/ui";
import { LocalTime } from "@/components/local-time";
import { QuantityInput } from "@/components/quantity-input";
import { EventCreditReceipt } from "@/components/event-credit-receipt";
import { EventTaskCombobox } from "@/components/event-task-search";
import { boardInstanceInfo, boardTileTags } from "@/lib/board-tasks";
import type { EventScoreChange } from "@/lib/event-credit-receipt";
import {
  awardEventCompletion,
  confirmEventCompletion,
  confirmEventCompletionsBulk,
  fetchEventBoard,
  fetchEventPetCategories,
  listEventCompletions,
  rejectEventCompletion,
  restoreEventCompletion,
  revokeEventCompletion,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { useT } from "@/lib/i18n/areas/events";
import { msg } from "@/lib/i18n";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";
const filterField =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold max-w-[14rem] rounded border px-2 py-1 text-xs outline-none";

const STATUS_FILTERS = ["pending", "all", "auto", "confirmed", "manual", "rejected", "revoked"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];
/** Ledger rows an admin can still unwind. */
const REVOCABLE = new Set(["auto", "confirmed", "manual"]);
/** Filter chips and row badges: the status values the ledger uses. */
const STATUS_LABELS: Record<string, string> = {
  pending: msg("pending"),
  all: msg("all"),
  auto: msg("auto"),
  confirmed: msg("confirmed"),
  manual: msg("manual"),
  rejected: msg("rejected"),
  revoked: msg("revoked"),
};
/** "Couldn't <verb> #id — <reason>", one whole sentence per verb. */
const ACTION_FAILED: Record<string, string> = {
  confirm: msg("Couldn't confirm #{id} — {reason}"),
  reject: msg("Couldn't reject #{id} — {reason}"),
  revoke: msg("Couldn't revoke #{id} — {reason}"),
  restore: msg("Couldn't restore #{id} — {reason}"),
};
// The unpaged ledger read returns at most this many rows (newest first) —
// GET /events/<id>/completions caps it server-side.
const LEDGER_CAP = 500;

/** Verification queue + completion ledger + manual award (Task 18, PRD D3/D10). */
export function EventReview({
  groupId,
  eventId,
  tasks,
  teams,
  eventKind,
}: {
  groupId: number | null;
  eventId: number;
  tasks: EventTask[];
  teams: EventTeam[];
  /** Board games label tasks by tile and aim awards at each team's tile. */
  eventKind?: string;
}) {
  const t = useT();
  const router = useRouter();
  const isBoardGame = eventKind === "board_game";
  // Board games: the layout (tile → task) and where every team stands. Read
  // on mount and after each award (a completed tile task moves the piece).
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const loadBoard = useCallback(async () => {
    if (!isBoardGame) return;
    try {
      setBoard(await fetchEventBoard(groupId, eventId));
    } catch {
      // The award form still works without it, just without tile hints.
    }
  }, [isBoardGame, groupId, eventId]);
  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);
  const tileTags = useMemo(
    () => (board ? boardTileTags(tasks, board.tiles) : undefined),
    [board, tasks],
  );
  // A landing clones the tile's task into a per-team instance with the same
  // label. The award picker lists the originals only (the server lands an
  // award on the team's live instance); the ledger filter names the team.
  const teamNames = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams]);
  const awardTasks = useMemo(
    () => (isBoardGame ? tasks.filter((task) => !boardInstanceInfo(task)) : tasks),
    [isBoardGame, tasks],
  );
  const filterLabel = (task: EventTask) => {
    const tag = tileTags?.get(task.id);
    const inst = isBoardGame ? boardInstanceInfo(task) : null;
    const team = inst?.teamId != null ? teamNames.get(inst.teamId) : undefined;
    return `${tag ? `${tag} · ` : ""}${task.label}${team ? ` (${team})` : ""}`;
  };
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [teamFilter, setTeamFilter] = useState(0);
  const [taskFilter, setTaskFilter] = useState(0);
  const [rows, setRows] = useState<EventCompletion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Per-row busy set, not one shared flag: reviewing a submission must never
  // disable the rest of the queue (a resubmitted drop is 2 rejects + 2
  // confirms, and each used to lock every button until its round trip landed).
  const [busy, setBusy] = useState<ReadonlySet<number>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [awarding, setAwarding] = useState(false);
  // Before → after of the last manual award or confirm, so the organizer can
  // see the credit landed. `from` picks where it shows (next to the form or
  // at the top of the queue).
  const [receipt, setReceipt] = useState<{
    from: "award" | "confirm";
    title: string;
    change: EventScoreChange;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();

  // Ledger reads are only issued on mount, filter changes and explicit
  // refreshes now, so an out-of-order response must not clobber newer state
  // (or the optimistic rows an in-flight action already removed).
  const reqRef = useRef(0);
  const reload = useCallback(
    // `keepMessage` lets a caller that already reported something (the bulk
    // confirm's skipped-rows summary) reconcile the list without wiping it.
    async ({ keepMessage = false }: { keepMessage?: boolean } = {}) => {
      const seq = ++reqRef.current;
      setLoading(true);
      try {
        const data = await listEventCompletions(groupId, eventId, {
          status: status === "all" ? undefined : status,
          teamId: teamFilter || undefined,
          taskId: taskFilter || undefined,
        });
        if (seq !== reqRef.current) return;
        if (!keepMessage) setError(null);
        setRows(data);
      } catch (err) {
        if (seq !== reqRef.current) return;
        setError(getErrorMessage(err, t("Couldn't load the completion ledger.")));
      } finally {
        if (seq === reqRef.current) setLoading(false);
      }
    },
    [groupId, eventId, status, teamFilter, taskFilter, t],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  /** The manual refresh that replaces the automatic post-action refetch: it
   * re-reads the ledger and re-renders the surrounding server page (task
   * progress, standings), which single reviews deliberately no longer do. */
  const onRefresh = () => {
    startTransition(async () => {
      await reload();
      router.refresh();
    });
  };

  /**
   * Optimistically move one row to `next`, then run the server action. Only
   * that row is disabled, so a reviewer can keep working straight down the
   * queue; a failure puts the row back exactly where it was and shows why.
   *
   * Server Actions themselves are dispatched through Next's router action
   * queue, which runs them one at a time — so the round trips still drain in
   * order (which also suits the backend, where each confirm is a full apply
   * that locks the row). What changed is that nothing waits on them: clicks
   * land immediately and the queue empties in the background.
   */
  const actOnRow = (
    row: EventCompletion,
    next: EventCompletion["status"],
    verb: string,
    run: () => Promise<unknown>,
  ) => {
    setError(null);
    setBusy((prev) => new Set(prev).add(row.id));
    const at = rows?.findIndex((r) => r.id === row.id) ?? -1;
    const optimistic: EventCompletion = { ...row, status: next };
    const stillListed = completionMatchesFilter(next, status);
    setRows((prev) =>
      prev === null
        ? prev
        : stillListed
          ? prev.map((r) => (r.id === row.id ? optimistic : r))
          : prev.filter((r) => r.id !== row.id),
    );
    startTransition(async () => {
      try {
        await run();
      } catch (err) {
        setError(
          t(ACTION_FAILED[verb] ?? ACTION_FAILED.confirm!, {
            id: row.id,
            reason: getErrorMessage(err, t("please try again.")),
          }),
        );
        setRows((prev) => (prev === null ? prev : restoreOptimisticRow(prev, row, at)));
      } finally {
        setBusy((prev) => {
          const rest = new Set(prev);
          rest.delete(row.id);
          return rest;
        });
      }
    });
  };

  const onConfirm = (row: EventCompletion) =>
    actOnRow(row, "confirmed", "confirm", async () => {
      const result = unwrapActionResult(await confirmEventCompletion(groupId, eventId, row.id));
      if (result.score_change) {
        setReceipt({
          from: "confirm",
          title: row.task_label
            ? t("Confirmed #{id}: {task}", { id: row.id, task: row.task_label })
            : t("Confirmed #{id}", { id: row.id }),
          change: result.score_change,
        });
      }
    });
  const onReject = (row: EventCompletion) =>
    actOnRow(row, "rejected", "reject", async () =>
      unwrapActionResult(await rejectEventCompletion(groupId, eventId, row.id)),
    );
  const onRevoke = (row: EventCompletion) =>
    actOnRow(row, "revoked", "revoke", async () =>
      unwrapActionResult(await revokeEventCompletion(groupId, eventId, { completion_id: row.id })),
    );

  // Undo a revoke. The row returns to whatever status it had before (auto,
  // confirmed or manual), which only the server knows: show it as confirmed
  // meanwhile and correct it from the reply.
  const onRestore = (row: EventCompletion) =>
    actOnRow(row, "confirmed", "restore", async () => {
      const result = unwrapActionResult(await restoreEventCompletion(groupId, eventId, row.id));
      setRows((prev) =>
        prev === null
          ? prev
          : prev.map((r) => (r.id === row.id ? { ...r, status: result.status as EventCompletion["status"] } : r)),
      );
      if (result.score_change) {
        setReceipt({
          from: "confirm",
          title: row.task_label
            ? t("Restored #{id}: {task}", { id: row.id, task: row.task_label })
            : t("Restored #{id}", { id: row.id }),
          change: result.score_change,
        });
      }
    });

  const onConfirmAll = () => {
    const ids = (rows ?? []).filter((r) => r.status === "pending").map((r) => r.id);
    if (!ids.length) return;
    setError(null);
    setBulkBusy(true);
    // Clear the queue up front; the single reconciling read below puts back
    // anything the server skipped.
    setRows((prev) =>
      prev === null
        ? prev
        : prev.flatMap((r) => {
            if (r.status !== "pending") return [r];
            const confirmed: EventCompletion = { ...r, status: "confirmed" };
            return completionMatchesFilter("confirmed", status) ? [confirmed] : [];
          }),
    );
    startTransition(async () => {
      try {
        // Server caps one call at 200 rows; larger queues go in chunks.
        const result = { confirmed: [] as number[], skipped: [] as { id: number; reason: string }[] };
        for (let i = 0; i < ids.length; i += 200) {
          const part = await confirmEventCompletionsBulk(groupId, eventId, ids.slice(i, i + 200));
          result.confirmed.push(...part.confirmed);
          result.skipped.push(...part.skipped);
        }
        if (result.skipped.length) {
          const list = result.skipped
            .slice(0, 3)
            .map((s) => `#${s.id} (${s.reason})`)
            .join(", ");
          const vars = { done: result.confirmed.length, total: ids.length, list };
          setError(
            result.skipped.length > 3
              ? t("Confirmed {done} of {total}; skipped {list} and {count} more.", {
                  ...vars,
                  count: result.skipped.length - 3,
                })
              : t("Confirmed {done} of {total}; skipped {list}.", vars),
          );
        }
      } catch (err) {
        setError(
          getErrorMessage(err, t("Batch confirm failed. The list below is re-read from the server.")),
        );
      } finally {
        // One reconciling read per batch — not one per row — and it must not
        // wipe the skipped-rows summary just reported above.
        await reload({ keepMessage: true });
        setBulkBusy(false);
      }
    });
  };

  // Manual award form (the escape hatch for pre-join credit and custom tasks).
  // Two modes: "progress" (add an explicit quantity toward the goal — the
  // default, since most awards are one more drop toward a count; suggestion
  // #200) and "complete" (server fills whatever progress remains, so a
  // 50-KC task can be finished in one row). Multi-part tasks
  // (item lists / either-or paths) additionally take a part selection so the
  // award credits a specific item or KC/GP path instead of generic wildcard
  // progress; "complete" always fills the whole task, so the selector only
  // applies in progress mode. `part` encodes the choice: "item:<name>" or
  // "path:<idx>" ("" = whole task).
  //
  // Any award may name a player on the chosen team (typed against the team's
  // roster). A Skill/Boss of the Week race REQUIRES one — its standings are
  // per player, so a team-only row counts for nobody — and swaps the mode
  // for what the award adds: XP/kills gained (optionally under one raced
  // boss) or bonus points.
  const [award, setAward] = useState({
    taskId: 0,
    teamId: 0,
    player: "",
    mode: "progress" as "complete" | "progress",
    credit: "gained" as "gained" | "bonus",
    quantity: 1,
    part: "",
    note: "",
  });
  const awardTask = tasks.find((task) => task.id === award.taskId);
  // Board games: the task on the chosen team's tile, as the original the
  // picker lists (an instance maps back through source_task_id).
  const teamPos = board?.positions.find((p) => p.team_id === award.teamId);
  const tileTask = teamPos?.current_task ?? null;
  const tileSourceId = tileTask
    ? (boardInstanceInfo(tasks.find((task) => task.id === tileTask.id) ?? { config: null })
        ?.sourceTaskId ?? tileTask.id)
    : null;
  const offTile =
    isBoardGame && !!teamPos && award.taskId > 0 && tileSourceId !== award.taskId;
  const isRace = awardTask?.type === "competition";
  const raceIsBoss = isRace && awardTask ? taskConfig(awardTask).metric_kind === "boss" : false;
  const roster = useMemo(
    () => teams.find((team) => team.id === award.teamId)?.members ?? [],
    [teams, award.teamId],
  );
  const typedPlayer = award.player.trim().toLowerCase();
  const awardPlayer = typedPlayer
    ? roster.find((m) => m.player_name.toLowerCase() === typedPlayer)
    : undefined;
  const playerInvalid = typedPlayer !== "" && !awardPlayer;
  // "Any pet" and category tasks don't list their pets, so those need the catalog.
  const [petCatalog, setPetCatalog] = useState<EventPetCategory[] | null>(null);
  const needsPetCatalog = !!awardTask && petAwardNames(awardTask, petCatalog) === null;
  useEffect(() => {
    if (!needsPetCatalog) return;
    let cancelled = false;
    fetchEventPetCategories(groupId)
      .then((rows) => !cancelled && setPetCatalog(rows))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [needsPetCatalog, groupId]);
  const partOptions = useMemo(() => {
    const task = tasks.find((candidate) => candidate.id === award.taskId);
    if (!task) return [];
    const opts: { value: string; label: string }[] = [];
    if (task.type === "competition") {
      // A boss race: a gained award may say which raced boss the kills were at.
      const cfg = taskConfig(task);
      if (cfg.metric_kind !== "boss" || !Array.isArray(cfg.npcs)) return [];
      for (const npc of cfg.npcs) {
        if (typeof npc !== "string") continue;
        const label = npc.replace(/\b\w/g, (c) => c.toUpperCase());
        opts.push({ value: `item:${npc}`, label });
      }
      return opts;
    }
    if (task.type === "pet_collection") {
      return (petAwardNames(task, petCatalog) ?? []).map((name) => ({
        value: `item:${name}`,
        label: name,
      }));
    }
    if (task.type === "loot_sweep") {
      // Per group, so an item listed under two bosses (Dragon 2h under Chaos
      // Elemental AND Venenatis) is two choices: the award credits the boss
      // it names. `sweep:<group>:<item>` resolves to the name + boss on submit.
      const groups = sweepAwardGroups(task);
      const multi = groups.length > 1;
      groups.forEach((g, gi) =>
        g.items.forEach((it, ii) => {
          const where = multi && g.label ? `${g.label}: ` : "";
          const name =
            it.points != null
              ? t("{name} ({points} pts)", { name: it.item_name, points: it.points })
              : it.item_name;
          opts.push({ value: `sweep:${gi}:${ii}`, label: `${where}${name}` });
        }),
      );
      return opts;
    }
    for (const [idx, p] of taskConfigPaths(task).entries()) {
      if (!p.metric) continue; // item/points paths are credited by item name
      const unit = p.metric === "kc" ? "KC" : "GP";
      const scope = p.npcs?.length ? ` — ${p.npcs.join(", ")}` : "";
      opts.push({
        value: `path:${idx}`,
        label: t("Path: {path}", {
          path: `${p.label ?? `${(p.need ?? 1).toLocaleString()} ${unit}`}${scope}`,
        }),
      });
    }
    for (const it of taskConfigItems(task)) {
      opts.push({
        value: `item:${it.item_name}`,
        label:
          it.points != null
            ? t("{name} ({points} pts)", { name: it.item_name, points: it.points })
            : it.item_name,
      });
    }
    return opts;
  }, [tasks, award.taskId, petCatalog, t]);
  const onAward = (e: React.FormEvent) => {
    e.preventDefault();
    if (!award.taskId || !award.teamId || playerInvalid) return;
    if (isRace && !awardPlayer) return;
    const partMode = isRace ? award.credit === "gained" : award.mode === "progress";
    const part = partMode ? award.part : "";
    const sweepPart = part.startsWith("sweep:") && awardTask ? sweepAwardPart(awardTask, part) : null;
    setError(null);
    setAwarding(true);
    startTransition(async () => {
      try {
        const res = await awardEventCompletion(groupId, eventId, {
          task_id: award.taskId,
          team_id: award.teamId,
          player_id: awardPlayer?.player_id,
          credit: isRace ? award.credit : undefined,
          complete: (!isRace && award.mode === "complete") || undefined,
          quantity: isRace || award.mode === "progress" ? award.quantity || 1 : undefined,
          matched_target: sweepPart
            ? sweepPart.item_name
            : part.startsWith("item:")
              ? part.slice(5)
              : undefined,
          matched_npc: sweepPart?.npc,
          path: part.startsWith("path:") ? Number(part.slice(5)) : undefined,
          note: award.note.trim() || undefined,
        });
        const result = unwrapActionResult(res);
        setAward((a) => ({ ...a, note: "" }));
        void loadBoard();
        setReceipt(
          result.score_change
            ? { from: "award", title: t("Award applied"), change: result.score_change }
            : null,
        );
        // The awarded row is server-shaped (id, status, labels), so this one
        // reads it back rather than guessing at it.
        await reload();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't award that completion.")));
      } finally {
        setAwarding(false);
      }
    });
  };

  const pendingCount = (rows ?? []).filter((r) => r.status === "pending").length;

  return (
    <section>
      <h3 className="heading-rule text-osrs-gold mb-4 flex items-center gap-2 pb-1 text-lg font-semibold">
        {t("Review")}
        {status === "pending" && pendingCount > 0 && (
          <span className="bg-osrs-red/80 text-osrs-parchment rounded-full px-2 py-0.5 text-xs font-bold">
            {pendingCount}
          </span>
        )}
      </h3>

      {error && <Alert variant="error">{error}</Alert>}
      {receipt?.from === "confirm" && (
        <EventCreditReceipt
          title={receipt.title}
          change={receipt.change}
          onDismiss={() => setReceipt(null)}
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`rounded px-2.5 py-1 text-xs capitalize ${
              status === s
                ? "bg-osrs-bronze text-osrs-parchment"
                : "text-osrs-parchment-dark/60 hover:text-osrs-gold-bright"
            }`}
          >
            {t(STATUS_LABELS[s] ?? s)}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-3">
          {status === "pending" && (bulkBusy || pendingCount > 1) && (
            <button
              onClick={onConfirmAll}
              disabled={bulkBusy}
              className="text-osrs-gold-bright text-xs hover:underline disabled:opacity-50"
            >
              {bulkBusy ? t("Confirming…") : t("Confirm all ({count})", { count: pendingCount })}
            </button>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            title={t(
              "Re-read the ledger and re-sync the rest of this page (task progress, standings)",
            )}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs disabled:opacity-50"
          >
            {loading ? t("Refreshing…") : t("Refresh")}
          </button>
        </span>
      </div>

      {(teams.length > 0 || tasks.length > 0) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {teams.length > 0 && (
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(Number(e.target.value))}
              title={t("Only show this team's rows")}
              className={filterField}
            >
              <option value={0}>{t("All teams")}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          )}
          {tasks.length > 0 && (
            <select
              value={taskFilter}
              onChange={(e) => setTaskFilter(Number(e.target.value))}
              title={t("Only show this task's rows")}
              className={filterField}
            >
              <option value={0}>{t("All tasks")}</option>
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {filterLabel(task)}
                </option>
              ))}
            </select>
          )}
          {(teamFilter > 0 || taskFilter > 0) && (
            <button
              onClick={() => {
                setTeamFilter(0);
                setTaskFilter(0);
              }}
              className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs"
            >
              {t("Clear filters")}
            </button>
          )}
        </div>
      )}

      {rows !== null && rows.length >= LEDGER_CAP && (
        <p className="text-osrs-gold/80 text-xs">
          {t(
            "Showing the newest {count} entries only. To find older ones, use the Audit tab — it pages through the full history and filters by date, player and team.",
            { count: LEDGER_CAP },
          )}
        </p>
      )}

      {rows === null ? (
        <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading ledger…")}</p>
      ) : rows.length ? (
        <ul className={`divide-osrs-bronze/20 divide-y ${loading ? "opacity-60" : ""}`}>
          {rows.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
              {c.proof_url ? (
                <a href={c.proof_url} target="_blank" rel="noreferrer" className="shrink-0">
                  <img
                    src={c.proof_url}
                    alt={t("proof")}
                    className="border-osrs-bronze/30 size-10 rounded border object-cover"
                  />
                </a>
              ) : (
                <span className="border-osrs-bronze/20 text-osrs-parchment-dark/40 flex size-10 shrink-0 items-center justify-center rounded border text-[10px]">
                  {t("no img")}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {tileTags?.get(c.task_id) && (
                    <span className="text-osrs-gold mr-1.5 font-semibold">
                      {tileTags.get(c.task_id)}
                    </span>
                  )}
                  {c.task_label ?? t("Task #{id}", { id: c.task_id })}
                  {c.matched_target && (
                    <span className="text-osrs-parchment-dark/70"> — {c.matched_target}</span>
                  )}
                  {c.quantity > 1 && <span className="text-osrs-parchment-dark/60"> ×{c.quantity}</span>}
                </span>
                <span className="text-osrs-parchment-dark/60 block truncate text-xs">
                  {c.team_name ?? "—"}
                  {c.player_name ? ` · ${c.player_name}` : ""} · <LocalTime unix={c.created_at} />
                  {c.note ? ` · “${c.note}”` : ""}
                </span>
              </span>
              <span className="text-osrs-parchment-dark/50 shrink-0 text-xs uppercase">
                {t(STATUS_LABELS[c.status] ?? c.status)}
              </span>
              {c.status === "pending" ? (
                <span className="flex shrink-0 gap-1">
                  <button
                    onClick={() => onConfirm(c)}
                    disabled={busy.has(c.id)}
                    className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-2 py-1 text-xs disabled:opacity-50"
                  >
                    {t("Confirm")}
                  </button>
                  <button
                    onClick={() => onReject(c)}
                    disabled={busy.has(c.id)}
                    className="text-osrs-red hover:bg-osrs-red/10 rounded px-2 py-1 text-xs disabled:opacity-50"
                  >
                    {t("Reject")}
                  </button>
                </span>
              ) : REVOCABLE.has(c.status) ? (
                <button
                  onClick={() => onRevoke(c)}
                  disabled={busy.has(c.id)}
                  className="text-osrs-red hover:bg-osrs-red/10 shrink-0 rounded px-2 py-1 text-xs disabled:opacity-50"
                >
                  {t("Revoke")}
                </button>
              ) : c.status === "revoked" && c.source_type !== "bonus" ? (
                <button
                  onClick={() => onRestore(c)}
                  disabled={busy.has(c.id)}
                  title={t("Undo the revoke: count this completion again")}
                  className="text-osrs-gold hover:bg-osrs-gold/10 shrink-0 rounded px-2 py-1 text-xs disabled:opacity-50"
                >
                  {t("Restore")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={status === "pending" ? t("Nothing awaiting review") : t("No ledger entries")}
          hint={
            teamFilter > 0 || taskFilter > 0
              ? t("Nothing matches the team/task filter — clear it to see the rest of the ledger.")
              : status === "pending"
                ? t("Completions that require confirmation will appear here.")
                : t("Try another status filter.")
          }
        />
      )}

      <form onSubmit={onAward} className="mt-5 grid gap-2">
        <div className="grid gap-2 sm:grid-cols-[1fr_9rem_10rem_9rem_5rem_1fr_auto]">
        <EventTaskCombobox
          tasks={awardTasks}
          value={award.taskId || null}
          onChange={(taskId) =>
            setAward((a) => ({ ...a, taskId: taskId ?? 0, part: "", credit: "gained" }))
          }
          tags={tileTags}
          placeholder={isBoardGame ? t("Manual award: task or tile #…") : t("Manual award: task…")}
        />
        <select
          value={award.teamId}
          onChange={(e) => {
            const teamId = Number(e.target.value);
            setAward((a) => {
              // Board games: picking a team with no task chosen yet aims the
              // award at the task on that team's tile.
              const pos = board?.positions.find((p) => p.team_id === teamId);
              const cur = pos?.current_task;
              const src = cur
                ? (boardInstanceInfo(tasks.find((task) => task.id === cur.id) ?? { config: null })
                    ?.sourceTaskId ?? cur.id)
                : null;
              return {
                ...a,
                teamId,
                player: "",
                ...(a.taskId === 0 && src != null ? { taskId: src, part: "" } : {}),
              };
            });
          }}
          className={field}
        >
          <option value={0}>{t("Team…")}</option>
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
        <input
          value={award.player}
          onChange={(e) => setAward((a) => ({ ...a, player: e.target.value }))}
          list={`award-roster-${eventId}`}
          placeholder={isRace ? t("Player (required)") : t("Player (optional)")}
          title={
            isRace
              ? t("Race standings are per player — choose who this is for")
              : t("Credit one player on the team (leave empty for the team as a whole)")
          }
          disabled={!award.teamId}
          aria-invalid={playerInvalid || undefined}
          className={`${field} disabled:opacity-40 ${playerInvalid ? "border-osrs-red" : ""}`}
        />
        <datalist id={`award-roster-${eventId}`}>
          {roster.map((m) => (
            <option key={m.player_id} value={m.player_name} />
          ))}
        </datalist>
        {isRace ? (
          <select
            value={award.credit}
            onChange={(e) =>
              setAward((a) => ({ ...a, credit: e.target.value as "gained" | "bonus", part: "" }))
            }
            title={t("What this award adds to the player's standing")}
            className={field}
          >
            <option value="gained">{raceIsBoss ? t("Add kills") : t("Add XP")}</option>
            <option value="bonus">{t("Add bonus points")}</option>
          </select>
        ) : (
        <select
          value={award.mode}
          onChange={(e) =>
            setAward((a) => ({ ...a, mode: e.target.value as "complete" | "progress" }))
          }
          title={t("Complete the task outright, or add a quantity toward its goal")}
          className={field}
        >
          <option value="complete">{t("Mark complete")}</option>
          <option value="progress">{t("Add progress")}</option>
        </select>
        )}
        <QuantityInput
          min={1}
          value={award.quantity}
          onChange={(quantity) => setAward((a) => ({ ...a, quantity }))}
          title={isRace ? t("Amount added (kills, XP or points)") : t("Quantity added toward the goal")}
          disabled={!isRace && award.mode === "complete"}
          className={`${field} disabled:opacity-40`}
        />
        <input
          value={award.note}
          onChange={(e) => setAward((a) => ({ ...a, note: e.target.value }))}
          placeholder={t("Note (why it's awarded manually)")}
          maxLength={255}
          className={field}
        />
        <button
          type="submit"
          disabled={
            awarding || !award.taskId || !award.teamId || playerInvalid || (isRace && !awardPlayer)
          }
          className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-2 text-sm font-medium disabled:opacity-50"
        >
          {awarding ? t("Awarding…") : t("Award")}
        </button>
        </div>
        {isBoardGame && teamPos && (
          <p className="text-osrs-parchment-dark/70 text-xs">
            {tileTask ? (
              <>
                {t("{team} is on tile #{tile}: {task} ({progress}/{target})", {
                  team: teamPos.team_name,
                  tile: teamPos.tile_idx,
                  task: tileTask.label,
                  progress: tileTask.progress.toLocaleString(),
                  target: tileTask.target.toLocaleString(),
                })}
                {tileSourceId !== award.taskId && tileSourceId != null && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={() => setAward((a) => ({ ...a, taskId: tileSourceId, part: "" }))}
                      className="text-osrs-gold-bright hover:underline"
                    >
                      {t("Use this task")}
                    </button>
                  </>
                )}
              </>
            ) : (
              t("{team} is on tile #{tile}, with no task to complete right now.", {
                team: teamPos.team_name,
                tile: teamPos.tile_idx,
              })
            )}
          </p>
        )}
        {offTile && (
          <p className="text-osrs-gold/90 text-xs">
            {t(
              "This isn't the task on {team}'s tile. The award still scores, but it won't move their piece.",
              { team: teamPos?.team_name ?? "" },
            )}
          </p>
        )}
        {playerInvalid && (
          <p className="text-osrs-red text-xs">
            {t("“{name}” isn’t on this team’s roster — pick a name from the list.", {
              name: award.player.trim(),
            })}
          </p>
        )}
        {partOptions.length > 0 &&
          (isRace ? award.credit === "gained" : award.mode === "progress") && (
          <select
            value={award.part}
            onChange={(e) => setAward((a) => ({ ...a, part: e.target.value }))}
            title={t("Which part of the task this award credits")}
            className={`${field} sm:max-w-md`}
          >
            <option value="">
              {isRace ? t("No specific boss") : t("Whole task (no specific item/part)")}
            </option>
            {partOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        {awardTask &&
          taskConfig(awardTask).once_each === true &&
          partOptions.length > 0 &&
          award.mode === "progress" &&
          !award.part && (
            <p className="text-osrs-gold/90 text-xs">
              {t("Each one counts once per team. Pick which one this was, or another copy of it can count again.")}
            </p>
          )}
        {!isRace && partOptions.length > 0 && award.mode === "complete" && (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("To credit a specific item or path of this task, switch to “Add progress”.")}
          </p>
        )}
      </form>
      {receipt?.from === "award" && (
        <div className="mt-3">
          <EventCreditReceipt
            title={receipt.title}
            change={receipt.change}
            onDismiss={() => setReceipt(null)}
          />
        </div>
      )}
    </section>
  );
}
