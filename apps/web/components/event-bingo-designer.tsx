"use client";

/**
 * Bingo board designer (Task 20, events-prd.md B1). Admin-only Board section
 * of the event manager: size picker (re-grids, confirms on shrink), click-a-
 * cell editor binding cells to existing tasks / library presets / inline
 * custom tasks / free cells, bonus point fields. Read-only with a notice once
 * the event has started (the API answers 409 then too).
 *
 * Saving is automatic: every change debounces into a PUT (which replaces the
 * whole board), closing the cell editor flushes immediately, and a periodic
 * sweep retries anything still dirty. A revision counter guards the
 * post-save state refresh — the server response only replaces local cells
 * when nothing changed while the save was in flight and no editor is open,
 * so autosave never clobbers in-progress work. Re-saving un-refreshed state
 * is safe: the PUT garbage-collects auto-created tasks the new board no
 * longer references.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { BingoTile } from "@/components/bingo-tile";
import { BoardTaskPalette, PALETTE_DROP_ID, DESIGNER_AUTO_SCROLL } from "@/components/event-board-task-palette";
import {
  bingoClear,
  bingoDrop,
  paletteTasks,
  placements as cellPlacements,
  type AssignPayload,
} from "@/lib/board-assign";
import { EventTaskGenerator } from "@/components/event-task-generator";
import {
  EVENT_BOARD_SIZES,
  EVENT_TASK_TYPES,
  type BingoBoardInput,
  type BingoCellInput,
  type EventDetail,
  type EventTask,
  type EventTaskInput,
  type EventTaskLibraryItem,
} from "@droptracker/api-types";
import { TASK_TYPE_LABELS } from "@/lib/events";
import { getErrorMessage, unwrapActionResult } from "@/lib/errors";
import { Alert } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import type { Translator } from "@/lib/i18n";
import { EventTaskFormWithAi } from "@/components/event-task-form-ai";
import { BoundTaskPanel, EventTaskCombobox } from "@/components/event-task-search";
import { bingoCellName } from "@/lib/board-tasks";
import type { BoardLayoutSummary, BoardPinRequest } from "@/lib/board-tasks";
import { QuantityInput } from "@/components/quantity-input";
import {
  saveEventBingo,
  searchEventTaskLibrary,
  updateGroupEvent,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-3 py-2 text-sm outline-none";

/** Local editing model for one cell. Exactly one binding (or none = free). */
type DesignerCell = {
  label: string;
  taskId: number | null;
  library: EventTaskLibraryItem | null;
  /** Points override for a library pick — the API applies it to the task the
   * pick creates (`points` is only read for `library_item_id` cells; existing
   * bindings score from the task row itself, custom ones from
   * `new_task.points`). */
  points: number | null;
  /** Inline custom task, built by the full EventTaskForm in draft mode —
   * the complete input (config, review flag, visibility…) rides in the
   * board PUT as `new_task`. */
  newTask: EventTaskInput | null;
};

const FREE_CELL: DesignerCell = { label: "", taskId: null, library: null, points: null, newTask: null };

function cellsFromEvent(event: EventDetail, size: number, tasks: EventTask[]): DesignerCell[] {
  const cells: DesignerCell[] = Array.from({ length: size * size }, () => ({ ...FREE_CELL }));
  if (event.bingo && event.bingo.size === size) {
    for (const c of event.bingo.cells) {
      if (c.index < cells.length) {
        // The API stores a *display* label on every cell (the bound task's
        // name, or "Free space" for unbound ones). Only a label that differs
        // from that derived value is a real custom label; importing derived
        // ones as custom froze the tile text — a cell once saved free kept
        // showing "Free space" no matter what task was bound afterwards.
        const derived =
          c.task_id != null
            ? (tasks.find((t) => t.id === c.task_id)?.label ?? "")
            : "Free space";
        const label = c.label.trim() === derived.trim() ? "" : c.label;
        cells[c.index] = { ...FREE_CELL, label, taskId: c.task_id ?? null };
      }
    }
  }
  return cells;
}

/** Re-grid to a new size, keeping cells whose (row, col) still fit. */
function regrid(cells: DesignerCell[], oldSize: number, newSize: number): DesignerCell[] {
  const next: DesignerCell[] = Array.from({ length: newSize * newSize }, () => ({ ...FREE_CELL }));
  for (let r = 0; r < Math.min(oldSize, newSize); r++) {
    for (let c = 0; c < Math.min(oldSize, newSize); c++) {
      const cell = cells[r * oldSize + c];
      if (cell) next[r * newSize + c] = cell;
    }
  }
  return next;
}

function cellBindingSummary(cell: DesignerCell, tasks: EventTask[], t: Translator): string {
  if (cell.taskId != null) {
    const task = tasks.find((x) => x.id === cell.taskId);
    return task ? t("Task: {name}", { name: task.label }) : t("Task #{id}", { id: cell.taskId });
  }
  if (cell.library) return t("Library: {name}", { name: cell.library.name });
  if (cell.newTask)
    return t("New {type} task: {name}", { type: t(TASK_TYPE_LABELS[cell.newTask.type]), name: cell.newTask.label });
  return t("Free cell");
}

/** The points this cell actually awards, wherever they come from: the bound
 * task's own points, a library pick's override (defaulting to the preset), or
 * the inline custom task's. null = free cell (no task, no points). */
function cellPoints(cell: DesignerCell, tasks: EventTask[]): number | null {
  if (cell.taskId != null) return tasks.find((t) => t.id === cell.taskId)?.points ?? null;
  if (cell.library) return cell.points ?? cell.library.default_points;
  if (cell.newTask) return cell.newTask.points ?? 0;
  return null;
}

function cellDisplayLabel(cell: DesignerCell, tasks: EventTask[], t: Translator): string {
  if (cell.label.trim()) return cell.label.trim();
  if (cell.taskId != null)
    return tasks.find((x) => x.id === cell.taskId)?.label ?? t("Task #{id}", { id: cell.taskId });
  if (cell.library) return cell.library.name;
  if (cell.newTask) return cell.newTask.label;
  return t("Free");
}

/** Mirrors the API's edit gate: draft, or never activated with a start still
 * in the future — or (web68a) a LIVE event whose "Allow live edits" toggle is
 * on. The live-replace path reconciles cell completions and line/blackout
 * bonuses server-side, so mid-event board changes keep scores honest. */
export function boardEditable(event: EventDetail): boolean {
  if (event.status === "draft") return true;
  if (event.status === "active" && event.allow_live_edits) return true;
  if (event.status === "past") return false;
  const now = Math.floor(Date.now() / 1000);
  return event.activated_at == null && (event.starts_at == null || event.starts_at > now);
}

export function EventBingoDesigner({
  groupId,
  event,
  tasks,
  onSaved,
  onTaskUpdated,
  onLayoutChange,
  pinRequest,
}: {
  groupId: number | null;
  event: EventDetail;
  tasks: EventTask[];
  /** Reports the cells (for the task form's "place on the board" picker). */
  onLayoutChange?: (layout: BoardLayoutSummary | null) => void;
  /** Pin a just-created task to a cell, through the normal edit + autosave. */
  pinRequest?: BoardPinRequest | null;
  /** Fired with the refreshed detail after a successful save (the PUT can
   * create/delete tasks, so the whole manager state refreshes). */
  onSaved: (detail: EventDetail) => void;
  /** A task edited from inside the cell editor (points or the full form).
   * Board state is untouched — only the parent's task list needs the update. */
  onTaskUpdated?: (task: EventTask) => void;
}) {
  const t = useT();
  const editable = boardEditable(event);
  const initialSize = event.bingo?.size && event.bingo.size >= 3 ? event.bingo.size : (event.board_size ?? 5);
  const [size, setSize] = useState<number>(initialSize);
  const [cells, setCells] = useState<DesignerCell[]>(() => cellsFromEvent(event, initialSize, tasks));
  const [selected, setSelected] = useState<number | null>(null);
  const [bonusLine, setBonusLine] = useState(String(event.bonus_line_points ?? 0));
  const [bonusBlackout, setBonusBlackout] = useState(String(event.bonus_blackout_points ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");

  // Autosave plumbing. `rev` bumps on every edit; `savedRev` is the last
  // revision persisted. Timers and the interval always call the freshest
  // flush via `flushRef` (assigned every render) so they never see stale
  // state. `savingRef` serializes PUTs — the completion handler reschedules
  // when edits arrived mid-flight.
  const revRef = useRef(0);
  const savedRevRef = useRef(0);
  const savingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => void>(() => {});
  const selectedRef = useRef<number | null>(null);
  const saveStateRef = useRef(saveState);

  const selectedCell = selected != null ? cells[selected] : undefined;

  const schedule = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => flushRef.current(), 1500);
  };

  const markDirty = () => {
    revRef.current++;
    setSaveState("dirty");
    schedule();
  };

  const buildInput = (): BingoBoardInput => ({
    size,
    cells: cells.map((cell, idx): BingoCellInput => {
      const out: BingoCellInput = { idx };
      const label = cell.label.trim();
      if (label) out.label = label;
      if (cell.taskId != null) out.task_id = cell.taskId;
      else if (cell.library) {
        out.library_item_id = cell.library.id;
        if (cell.points != null) out.points = cell.points;
      } else if (cell.newTask) {
        // The full draft input — the API validates it like a task POST and
        // dedupes identical resubmissions across autosaves.
        out.new_task = cell.newTask;
      }
      return out;
    }),
  });

  const flush = async () => {
    if (!editable || savingRef.current) return;
    if (revRef.current === savedRevRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    savingRef.current = true;
    setSaveState("saving");
    const rev = revRef.current;
    const line = Number(bonusLine);
    const blackout = Number(bonusBlackout);
    const bonusValid =
      Number.isInteger(line) && line >= 0 && Number.isInteger(blackout) && blackout >= 0;
    const input = buildInput();
    try {
      if (
        bonusValid &&
        (line !== (event.bonus_line_points ?? 0) || blackout !== (event.bonus_blackout_points ?? 0))
      ) {
        const bonusRes = await updateGroupEvent(groupId, event.id, {
          bonus_line_points: line,
          bonus_blackout_points: blackout,
        });
        unwrapActionResult(bonusRes);
      }
      const detail = await saveEventBingo(groupId, event.id, input);
      savedRevRef.current = rev;
      setError(
        bonusValid
          ? null
          : t("Bonus points must be non-negative whole numbers — the board was saved without them."),
      );
      if (revRef.current === rev) {
        // Only adopt the server's cells (library/custom picks become real
        // task bindings) when nothing changed mid-flight and no cell editor
        // is open — otherwise keep local state; a follow-up save converges.
        if (selectedRef.current == null) {
          setCells(cellsFromEvent(detail, detail.bingo?.size ?? size, detail.tasks));
        }
        setSaveState("saved");
      } else {
        setSaveState("dirty");
        schedule();
      }
      onSaved(detail);
    } catch (err) {
      setError(getErrorMessage(err, t("Autosave failed. Your changes are kept locally — edit again or press Save now to retry.")));
      setSaveState("error");
    } finally {
      savingRef.current = false;
    }
  };

  // Keep refs pointing at this render's values for timers/handlers.
  useEffect(() => {
    flushRef.current = flush;
    selectedRef.current = selected;
    saveStateRef.current = saveState;
  });

  // Periodic sweep: saves anything still dirty (e.g. a tab left idle with
  // the cell editor open). Deliberately skips the error state — errors retry
  // on the next edit or via the Save now button instead of looping.
  useEffect(() => {
    const id = setInterval(() => {
      if (saveStateRef.current === "dirty" && !savingRef.current) flushRef.current();
    }, 30_000);
    return () => {
      clearInterval(id);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Warn before the browser unloads with unsaved work (autosave narrows the
  // window to ~seconds, but a failed save could still be pending).
  const hasUnsaved = saveState === "dirty" || saveState === "saving" || saveState === "error";
  useEffect(() => {
    if (!hasUnsaved) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsaved]);

  /** Closing the tile editor flushes right away — finishing a tile is the
   * natural "my edit is done" moment. */
  const closeEditor = () => {
    setSelected(null);
    // selectedRef updates after the re-render; the flush only reads it at
    // completion time, so kicking it off now is safe.
    flushRef.current();
  };

  const onSizeChange = (next: number) => {
    if (next === size) return;
    if (next < size) {
      const dropped = cells.some((cell, i) => {
        const r = Math.floor(i / size);
        const c = i % size;
        const bound = cell.taskId != null || cell.library || cell.newTask || cell.label.trim();
        return bound && (r >= next || c >= next);
      });
      if (
        dropped &&
        !window.confirm(t("Shrinking to {size}×{size} removes the cells outside the new grid. Continue?", { size: next }))
      ) {
        return;
      }
    }
    setCells((prev) => regrid(prev, size, next));
    setSize(next);
    setSelected(null);
    markDirty();
  };

  const updateCell = (idx: number, patch: Partial<DesignerCell>) => {
    setCells((prev) => prev.map((cell, i) => (i === idx ? { ...cell, ...patch } : cell)));
    markDirty();
  };

  useEffect(() => {
    onLayoutChange?.({
      kind: "bingo",
      editable,
      slots: cells.map((cell, idx) => ({
        idx,
        name: bingoCellName(idx, size),
        taskId: cell.taskId,
        empty: cell.taskId == null && !cell.library && !cell.newTask,
      })),
    });
  }, [cells, size, editable, onLayoutChange]);
  const appliedPin = useRef<number | null>(null);
  useEffect(() => {
    if (!pinRequest || appliedPin.current === pinRequest.nonce) return;
    if (!editable || pinRequest.idx >= cells.length) return;
    appliedPin.current = pinRequest.nonce;
    updateCell(pinRequest.idx, {
      taskId: pinRequest.taskId,
      library: null,
      points: null,
      newTask: null,
    });
    // updateCell only touches refs + stable setters; re-run on a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinRequest, editable]);

  // --- Drag-and-drop task placement (shared palette with the board game) ---
  // Drag a palette task onto a cell to bind it, a cell onto another cell to
  // swap them whole, or a cell back onto the palette to clear it. Tapping a
  // palette chip "arms" it; each cell then tapped receives it.
  const [armed, setArmed] = useState<AssignPayload | null>(null);
  const [activeDrag, setActiveDrag] = useState<AssignPayload | null>(null);
  const placeable = useMemo(() => paletteTasks(tasks), [tasks]);
  const placed = useMemo(() => cellPlacements(cells), [cells]);
  const taskById = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const sensors = useSensors(
    // A few px of travel before a drag starts, so a tap stays a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  const commitCells = (next: DesignerCell[] | null) => {
    if (!next) return;
    setCells(next);
    markDirty();
  };
  const onDragStart = (e: DragStartEvent) => {
    setActiveDrag((e.active.data.current as AssignPayload | undefined) ?? null);
    setArmed(null);
  };
  const onDragEnd = (e: DragEndEvent) => {
    const payload = e.active.data.current as AssignPayload | undefined;
    setActiveDrag(null);
    const overId = e.over?.id;
    if (!payload || overId == null) return;
    if (overId === PALETTE_DROP_ID) {
      if (payload.kind === "tile") commitCells(bingoClear(cells, payload.idx, FREE_CELL));
      return;
    }
    const m = /^cell:(\d+)$/.exec(String(overId));
    if (m) commitCells(bingoDrop(cells, payload, Number(m[1])));
  };
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setArmed(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed]);

  /** "Fill for me": generated tasks go into cells that are free and carry no
   * label of their own (a deliberately labelled free space stays free). */
  const [showGenerator, setShowGenerator] = useState(false);
  const emptyCells = cells.reduce<number[]>((acc, cell, idx) => {
    if (cell.taskId == null && !cell.library && !cell.newTask && !cell.label.trim()) acc.push(idx);
    return acc;
  }, []);

  const fillEmptyCells = (generated: EventTaskInput[]) => {
    // The generator returns tasks easiest first; shuffle so difficulty is
    // spread over the board instead of banding easy rows at the top.
    const pool = generated
      .map((task) => ({ task, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .map((x) => x.task);
    const targets = new Set(emptyCells.slice(0, pool.length));
    let next = 0;
    setCells((prev) =>
      prev.map((cell, idx) => {
        const task = targets.has(idx) ? pool[next] : undefined;
        if (!task) return cell;
        next++;
        return { ...FREE_CELL, newTask: task };
      }),
    );
    setSelected(null);
    setShowGenerator(false);
    markDirty();
  };

  if (!editable) {
    return (
      <div className="space-y-3">
        <Alert variant="info">
          {event.status === "past"
            ? t("The event has ended — the bingo board is a frozen record.")
            : t(
                "The event has started, so the bingo board is locked. Cell completions now come from the engine and the Review queue. Need to fix the board mid-event? Turn on “Allow live edits” on the General tab. Changes re-check every team's cells and line bonuses, and everything is audited.",
              )}
        </Alert>
        {event.bingo ? (
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${event.bingo.size}, minmax(0, 1fr))` }}
          >
            {event.bingo.cells.map((cell) => (
              <div
                key={cell.index}
                className="border-osrs-bronze/30 bg-osrs-brown-dark/40 text-osrs-parchment-dark/80 flex aspect-square flex-col items-center justify-center rounded border p-1 text-center text-[11px] leading-tight"
              >
                <span className="line-clamp-3">{cell.label}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-osrs-parchment-dark/60 text-sm">{t("No board was configured for this event.")}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Board size")}</span>
          <select
            value={size}
            onChange={(e) => onSizeChange(Number(e.target.value))}
            className={field}
          >
            {EVENT_BOARD_SIZES.map((s) => (
              <option key={s} value={s}>
                {s} × {s}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Line bonus (pts)")}</span>
          <input
            type="number"
            min={0}
            value={bonusLine}
            onChange={(e) => {
              setBonusLine(e.target.value);
              markDirty();
            }}
            className={`${field} w-28`}
            title={t("Points a team earns for each completed row/column/diagonal. 0 disables.")}
          />
        </label>
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Blackout bonus (pts)")}</span>
          <input
            type="number"
            min={0}
            value={bonusBlackout}
            onChange={(e) => {
              setBonusBlackout(e.target.value);
              markDirty();
            }}
            className={`${field} w-28`}
            title={t("Points for completing the whole board. 0 disables.")}
          />
        </label>
        <div className="flex items-center gap-3 pb-2">
          <button
            onClick={() => flushRef.current()}
            disabled={saveState === "saving" || saveState === "saved" || saveState === "idle"}
            className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-2 text-sm disabled:opacity-50"
            title={t("Changes save automatically — this forces an immediate save")}
          >
            {t("Save now")}
          </button>
          <SaveStatus state={saveState} />
        </div>
        {!showGenerator && emptyCells.length > 0 && (
          <div className="pb-2">
            <button
              type="button"
              onClick={() => {
                closeEditor();
                setShowGenerator(true);
              }}
              className="border-osrs-gold/50 text-osrs-gold hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-3 py-2 text-sm font-medium"
              title={t("Build a balanced set of tasks for the empty cells")}
            >
              {emptyCells.length === cells.length
                ? t("Fill the board for me")
                : t.plural(emptyCells.length, "Fill {count} empty cell for me", "Fill {count} empty cells for me")}
            </button>
          </div>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {showGenerator && (
        <EventTaskGenerator
          groupId={groupId}
          eventId={event.id}
          mode="cells"
          defaultCount={Math.max(1, emptyCells.length)}
          onUse={fillEmptyCells}
          onClose={() => setShowGenerator(false)}
        />
      )}

      <DndContext
        sensors={sensors}
        // Gentler than dnd-kit's default, which flung the page (see the constant).
        autoScroll={DESIGNER_AUTO_SCROLL}
        collisionDetection={pointerWithin}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveDrag(null)}
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
          <div className="min-w-0 space-y-3">
            <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
              {cells.map((cell, idx) => {
                const isSelected = selected === idx;
                return (
                  <GridCell
                    key={idx}
                    idx={idx}
                    cell={cell}
                    tasks={tasks}
                    selected={isSelected}
                    onClick={() => {
                      if (armed) return commitCells(bingoDrop(cells, armed, idx));
                      if (isSelected) closeEditor();
                      else setSelected(idx);
                    }}
                  />
                );
              })}
            </div>
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t(
                "Click a cell to bind it to a task, pick one from the library, or leave it free. Or drag tasks from the list onto cells, drag a cell onto another to swap them, or back onto the list to clear it. Free cells complete for every team the moment the event starts. Changes save automatically.",
              )}
            </p>
          </div>
          <BoardTaskPalette
            kind="bingo"
            tasks={placeable}
            placements={placed}
            armed={armed}
            onArm={setArmed}
            unpinActive={activeDrag?.kind === "tile"}
            slotTag={(i) => `R${Math.floor(i / size) + 1}C${(i % size) + 1}`}
          />
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDrag ? <CellDragPreview payload={activeDrag} cells={cells} taskById={taskById} /> : null}
        </DragOverlay>
      </DndContext>

      {selected != null && selectedCell && (
        <CellEditorModal onClose={closeEditor}>
          <CellEditor
            key={selected}
            groupId={groupId}
            eventId={event.id}
            idx={selected}
            size={size}
            cell={selectedCell}
            tasks={tasks}
            liveEvent={event.status === "active"}
            onChange={(patch) => updateCell(selected, patch)}
            onTaskUpdated={onTaskUpdated}
            onClose={closeEditor}
          />
        </CellEditorModal>
      )}
    </div>
  );
}

/** One designer cell: a button that is both draggable (its content moves to
 * another cell or back to the palette) and a drop target. */
function GridCell({
  idx,
  cell,
  tasks,
  selected,
  onClick,
}: {
  idx: number;
  cell: DesignerCell;
  tasks: EventTask[];
  selected: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const drop = useDroppable({ id: `cell:${idx}` });
  const drag = useDraggable({ id: `tile:${idx}`, data: { kind: "tile", idx } satisfies AssignPayload });
  const isFree = cell.taskId == null && !cell.library && !cell.newTask;
  const points = cellPoints(cell, tasks);
  const over = drop.isOver && !drag.isDragging;
  // A cell bound to an event task draws the same tile art as the public board
  // and the palette chip it was dragged from (BingoTile: icons, badge, value;
  // it falls back to the label when the task has no art). Library picks and
  // inline new tasks have no EventTask yet, so they stay text until saved.
  const task = cell.taskId != null ? tasks.find((x) => x.id === cell.taskId) : undefined;
  const label = cellDisplayLabel(cell, tasks, t);
  return (
    <button
      ref={(el) => {
        drop.setNodeRef(el);
        drag.setNodeRef(el);
      }}
      type="button"
      {...drag.listeners}
      onClick={onClick}
      title={cellBindingSummary(cell, tasks, t)}
      aria-label={label}
      className={`relative flex aspect-square touch-none flex-col items-center justify-center rounded border text-center text-[11px] leading-tight transition-colors select-none ${
        task ? "p-0" : "p-1"
      } ${
        over
          ? "border-osrs-green bg-osrs-green/10 text-osrs-parchment"
          : selected
            ? "border-osrs-gold bg-osrs-gold/10 text-osrs-parchment"
            : isFree
              ? "border-osrs-bronze/20 bg-osrs-brown-dark/20 text-osrs-parchment-dark/50"
              : "border-osrs-bronze/40 bg-osrs-brown-dark/40 text-osrs-parchment-dark/90 hover:border-osrs-gold/60"
      } ${drag.isDragging ? "opacity-40" : ""}`}
    >
      {isFree && !cell.label.trim() ? (
        // The public board's free tile (star + FREE); a free cell with its own
        // label keeps showing that label below.
        <BingoTile label="" free />
      ) : task ? (
        <>
          <BingoTile label={label} task={task} />
          {points != null && (
            <span
              className="bg-osrs-brown-dark/85 text-osrs-gold-bright/90 absolute top-0.5 right-0.5 rounded px-1 text-[9px] tabular-nums"
              aria-hidden
            >
              {t("{points} pts", { points })}
            </span>
          )}
        </>
      ) : (
        <>
          <span className="line-clamp-3">{label}</span>
          {isFree ? (
            <span className="mt-0.5 text-[9px] uppercase opacity-60">{t("free")}</span>
          ) : (
            points != null && (
              <span className="text-osrs-gold-bright/80 mt-0.5 text-[9px] tabular-nums">
                {t("{points} pts", { points })}
              </span>
            )
          )}
        </>
      )}
    </button>
  );
}

/** What follows the pointer while dragging: the task's tile art, or the
 * dragged cell's label. */
function CellDragPreview({
  payload,
  cells,
  taskById,
}: {
  payload: AssignPayload;
  cells: DesignerCell[];
  taskById: ReadonlyMap<number, EventTask>;
}) {
  const t = useT();
  const cell = payload.kind === "tile" ? cells[payload.idx] : undefined;
  const taskId = payload.kind === "task" ? payload.taskId : (cell?.taskId ?? null);
  const task = taskId != null ? taskById.get(taskId) : undefined;
  return (
    <div className="border-osrs-gold bg-osrs-brown-dark/90 pointer-events-none flex h-16 w-16 cursor-grabbing items-center justify-center rounded border p-0.5 text-center text-[10px] leading-tight shadow-lg">
      {task ? (
        <BingoTile label={task.label} task={task} />
      ) : (
        <span className="line-clamp-3">{cell ? cellDisplayLabel(cell, [...taskById.values()], t) : ""}</span>
      )}
    </div>
  );
}

function SaveStatus({ state }: { state: "idle" | "dirty" | "saving" | "saved" | "error" }) {
  const t = useT();
  if (state === "idle") {
    return <span className="text-osrs-parchment-dark/50 text-xs">{t("Autosaves as you edit")}</span>;
  }
  if (state === "saving") {
    return <span className="text-osrs-parchment-dark/70 text-sm">{t("Saving…")}</span>;
  }
  if (state === "saved") {
    return <span className="text-osrs-green text-sm">{t("All changes saved ✓")}</span>;
  }
  if (state === "error") {
    return <span className="text-osrs-red text-sm">{t("Autosave failed")}</span>;
  }
  return <span className="text-osrs-parchment-dark/70 text-sm">{t("Unsaved changes…")}</span>;
}

/** Floating card for the cell editor, so configuring a tile doesn't require
 * scrolling beneath the board. Backdrop click and Escape both close it (the
 * cell edits apply live to board state, so closing never loses work). */
function CellEditorModal({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Configure bingo cell")}
        className="card-pop menu-in relative max-h-[85vh] w-full max-w-3xl overflow-y-auto p-4"
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Pre-fill shape for the draft-mode EventTaskForm: a cell's saved draft
 * input dressed up as an EventTask (the id is never used in draft mode). */
function taskFromDraft(input: EventTaskInput): EventTask {
  return {
    id: -1,
    ...input,
    target: input.target ?? null,
    target_value: input.target_value ?? null,
    requires_confirmation: input.requires_confirmation ?? false,
    visibility: input.visibility ?? "private",
    difficulty: input.difficulty ?? null,
    config: input.config ?? null,
  };
}

function CellEditor({
  groupId,
  eventId,
  idx,
  size,
  cell,
  tasks,
  liveEvent,
  onChange,
  onTaskUpdated,
  onClose,
}: {
  groupId: number | null;
  eventId: number;
  idx: number;
  size: number;
  cell: DesignerCell;
  tasks: EventTask[];
  liveEvent: boolean;
  onChange: (patch: Partial<DesignerCell>) => void;
  onTaskUpdated?: (task: EventTask) => void;
  onClose: () => void;
}) {
  const t = useT();
  const row = Math.floor(idx / size);
  const col = idx % size;
  const [tab, setTab] = useState<"library" | "existing" | "custom">(
    cell.newTask ? "custom" : cell.taskId != null ? "existing" : "library",
  );

  // Library search state.
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [results, setResults] = useState<EventTaskLibraryItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  // Search as you type: one run when the tab first opens (so presets are on
  // screen without clicking anything) and 300 ms after each keystroke. The
  // sequence guard drops out-of-order responses.
  useEffect(() => {
    if (tab !== "library") return;
    const mine = ++searchSeq.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const found = await searchEventTaskLibrary(groupId, {
          query: query.trim() || undefined,
          type: typeFilter || undefined,
        });
        if (searchSeq.current !== mine) return;
        setResults(found);
        setSearchError(null);
      } catch (err) {
        if (searchSeq.current !== mine) return;
        setSearchError(getErrorMessage(err, t("Library search failed. Please try again.")));
      } finally {
        if (searchSeq.current === mine) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [tab, query, typeFilter, groupId, t]);

  const boundTask = cell.taskId != null ? tasks.find((x) => x.id === cell.taskId) : undefined;
  const effectivePoints = cellPoints(cell, tasks);

  const tabBtn = (key: typeof tab, label: string) => (
    <button
      onClick={() => setTab(key)}
      className={`rounded px-2 py-1 text-xs ${
        tab === key
          ? "bg-osrs-bronze/30 text-osrs-gold-bright"
          : "text-osrs-parchment-dark/60 hover:text-osrs-gold-bright"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-osrs-gold text-sm font-semibold">
          {t("Cell {idx}", { idx })}{" "}
          <span className="text-osrs-parchment-dark/50 font-normal">
            {t("(row {row}, col {col})", { row: row + 1, col: col + 1 })}
          </span>
          <span className="text-osrs-parchment-dark/60 ml-2 font-normal">— {cellBindingSummary(cell, tasks, t)}</span>
        </h4>
        <button onClick={onClose} className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm">
          {t("Close")}
        </button>
      </div>

      <label className="block text-sm">
        <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
          {t("Cell label (optional — defaults to the task name)")}
        </span>
        <input
          value={cell.label}
          onChange={(e) => onChange({ label: e.target.value })}
          maxLength={255}
          placeholder={t("e.g. Any Barrows piece")}
          className={`${field} w-full`}
        />
      </label>

      {/* What this tile is worth, wherever the number comes from — the three
          binding kinds each store points somewhere different. */}
      <div className="border-osrs-bronze/25 bg-osrs-brown-dark/30 flex flex-wrap items-center gap-3 rounded border px-2 py-1.5">
        <span className="text-osrs-parchment-dark/70 text-xs">{t("Cell points")}</span>
        {cell.library ? (
          <>
            <QuantityInput
              min={0}
              value={cell.points ?? cell.library.default_points}
              onChange={(points) => onChange({ points })}
              className={`${field} w-24 py-1`}
              aria-label={t("Points for this cell")}
            />
            <span className="text-osrs-parchment-dark/50 text-xs">
              {t("Override for “{name}” (preset default {points}).", {
                name: cell.library.name,
                points: cell.library.default_points,
              })}
            </span>
          </>
        ) : effectivePoints != null ? (
          <>
            <span className="text-osrs-gold-bright text-sm tabular-nums">{t("{points} pts", { points: effectivePoints })}</span>
            <span className="text-osrs-parchment-dark/50 text-xs">
              {cell.newTask
                ? t("From the custom task below — change it in the form's Points field.")
                : t("From the task itself — edit it under “Existing task”.")}
            </span>
          </>
        ) : (
          <span className="text-osrs-parchment-dark/50 text-xs">
            {t("Free cell — no task, no points. It completes for every team at the start.")}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {tabBtn("library", t("Task library"))}
        {tabBtn("existing", t("Existing task"))}
        {tabBtn("custom", t("Custom task"))}
        <span className="grow" />
        <button
          onClick={() => onChange({ taskId: null, library: null, newTask: null, points: null })}
          className="border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold hover:text-osrs-gold-bright rounded border px-2 py-1 text-xs"
          title={t("Label-only cell that counts as completed for every team from the start")}
        >
          {t("Make free cell")}
        </button>
      </div>

      {tab === "library" && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search presets by name…")}
              aria-label={t("Search the task library")}
              className={`${field} min-w-40 flex-1`}
            />
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={field}>
              <option value="">{t("All types")}</option>
              {EVENT_TASK_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t(TASK_TYPE_LABELS[type])}
                </option>
              ))}
            </select>
            <span className="text-osrs-parchment-dark/50 self-center text-xs">
              {searching
                ? t("Searching…")
                : results
                  ? t.plural(results.length, "{count} preset", "{count} presets")
                  : ""}
            </span>
          </div>
          {searchError && <p className="text-osrs-red text-xs">{searchError}</p>}
          {results && (
            <ul className="border-osrs-bronze/20 max-h-56 overflow-y-auto rounded border">
              {results.length ? (
                results.map((item) => (
                  <li key={item.id}>
                    <button
                      onClick={() =>
                        onChange({
                          library: item,
                          taskId: null,
                          newTask: null,
                          points: item.default_points,
                        })
                      }
                      className={`hover:bg-osrs-bronze/10 flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm ${
                        cell.library?.id === item.id ? "bg-osrs-bronze/15" : ""
                      }`}
                    >
                      <span>
                        {item.name}
                        <span className="text-osrs-parchment-dark/50 ml-2 text-xs uppercase">
                          {t(TASK_TYPE_LABELS[item.type])}
                        </span>
                        {/* item.difficulty (air/water/earth/fire) is the legacy
                            BoardGame tier — meaningless for bingo, so not shown.
                            Future board-style event types may surface it again. */}
                        {item.visibility === "private" && (
                          <span
                            className="border-osrs-bronze/40 text-osrs-parchment-dark/70 ml-2 rounded border px-1 text-[10px] uppercase"
                            title={t("Saved privately by your clan — other clans can't see it")}
                          >
                            {t("private")}
                          </span>
                        )}
                      </span>
                      <span className="text-osrs-parchment-dark/60 shrink-0 text-xs">
                        {t("{points} pts", { points: item.default_points })}
                      </span>
                    </button>
                  </li>
                ))
              ) : (
                <li className="text-osrs-parchment-dark/50 px-3 py-2 text-xs">{t("No matching presets.")}</li>
              )}
            </ul>
          )}
        </div>
      )}

      {tab === "existing" && (
        <div className="space-y-2">
          {tasks.length ? (
            <>
              <EventTaskCombobox
                tasks={tasks}
                value={cell.taskId}
                onChange={(taskId) =>
                  onChange({ taskId, library: null, newTask: null, points: null })
                }
                placeholder={t("Type to find a task already on this event…")}
                clearLabel={t("Unbind")}
              />
              {boundTask && (
                <BoundTaskPanel
                  groupId={groupId}
                  eventId={eventId}
                  task={boundTask}
                  editable
                  liveEvent={liveEvent}
                  onTaskUpdated={onTaskUpdated}
                />
              )}
            </>
          ) : (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t(
                "This event has no tasks yet — add one in the Tasks section, or use the library/custom options here.",
              )}
            </p>
          )}
        </div>
      )}

      {tab === "custom" && (
        <div className="space-y-2">
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t(
              "The full task form — item/NPC pickers, collection modes, admin review and library sharing all work exactly like the Tasks section. The task is created when the board saves and appears under Tasks too.",
            )}
          </p>
          <EventTaskFormWithAi
            groupId={groupId}
            eventId={eventId}
            initial={cell.newTask ? taskFromDraft(cell.newTask) : undefined}
            onDraftSubmit={(input) =>
              onChange({ taskId: null, library: null, points: null, newTask: input })
            }
            omitTypes={["loot_sweep"]}
            hideDifficulty
            submitLabel={cell.newTask ? t("Update cell task") : t("Use this task")}
          />
        </div>
      )}
    </div>
  );
}
