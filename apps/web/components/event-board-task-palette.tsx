"use client";

/**
 * Task palette for the board-game and bingo designers: the side list of
 * event tasks (plus, on a board game, the difficulty tiers) an admin drags
 * onto tiles or cells — the old site's bingo board designer, rebuilt on
 * @dnd-kit so it works with touch too.
 *
 * Must render inside the designer's DndContext. Every chip is both
 * draggable and a button: tapping one "arms" it, and the next tile tapped on
 * the board receives it — the touch- and keyboard-friendly path. The whole
 * panel is also a drop zone: dragging a tile's pinned task back here unpins
 * it.
 *
 * Unlike the old editor, placed tasks stay listed (a task may be pinned on
 * several tiles); each shows the tiles it sits on, and "Unplaced only" hides
 * them when hunting for what is left.
 *
 * Board games also get a holding area under the list (suggestion #284): a
 * task dragged there is set aside, so it stays in the event but no
 * difficulty tile ever draws it. Dragging it onto a tile or back to the list
 * puts it in play again. The designer owns the rules (lib/board-assign
 * holdAction); this panel only renders the zone.
 */
import { useMemo, useState, type ReactNode } from "react";
import { useDraggable, useDroppable, type AutoScrollOptions } from "@dnd-kit/core";
import {
  EVENT_TASK_DIFFICULTIES,
  type EventTask,
  type EventTaskDifficulty,
} from "@droptracker/api-types";
import { BingoTile } from "@/components/bingo-tile";
import {
  EMPTY_TASK_FILTER,
  TaskSearchBar,
  filterTasks,
  type TaskFilter,
} from "@/components/event-task-search";
import { TASK_DIFFICULTY_LABELS } from "@/lib/events";
import { payloadId, type AssignPayload } from "@/lib/board-assign";
import { useT } from "@/lib/i18n/areas/events";

/**
 * Auto-scroll for both designers' DndContext while a task is dragged.
 *
 * dnd-kit's default scrolls once the pointer is in the outer 20% of the
 * window, at up to 10 px every 5 ms (~2,000 px/s). A board's top row usually
 * sits inside that zone, so reaching for a top tile flung the page and pushed
 * the board off-screen (measured: ~700 px/s with the pointer 12% from the top).
 *
 * Here scrolling starts only within the outer 10% (you have to mean it) and
 * tops out at ~500 px/s (5 px every 10 ms) right at the edge. dnd-kit moves
 * `acceleration × closeness` px per tick and Chromium drops sub-pixel scrolls,
 * so a coarser tick (10 ms, not 5) is what keeps the slow outer part of the
 * zone moving at all.
 *
 * Only the window scrolls: the palette's task list is a scroll container too,
 * and dnd-kit scrolls it faster the further the pointer is ABOVE it (its
 * speed has no cap outside the container), which is exactly where a task
 * dragged to the board goes.
 */
export const DESIGNER_AUTO_SCROLL: AutoScrollOptions = {
  threshold: { x: 0.05, y: 0.1 },
  acceleration: 5,
  interval: 10,
  canScroll: (el) =>
    el === document.scrollingElement || el === document.documentElement || el === document.body,
};

export const PALETTE_DROP_ID = "board-task-palette";
/** The holding area's drop zone. It sits inside the palette's, so a drop
 * there reports both: check for this id among the collisions first. */
export const HOLD_DROP_ID = "board-task-hold";

const hashTag = (idx: number): string => `#${idx}`;

export function BoardTaskPalette({
  tasks,
  placements,
  armed,
  onArm,
  unpinActive,
  tierIcon,
  kind = "board",
  slotTag = hashTag,
  setAside,
  holdActive = false,
}: {
  /** Already palette-filtered (no instances / managed tasks). */
  tasks: EventTask[];
  /** taskId → tile indexes it is pinned to. */
  placements: ReadonlyMap<number, number[]>;
  /** The tap-to-place selection, if any. */
  armed: AssignPayload | null;
  onArm: (payload: AssignPayload | null) => void;
  /** A board tile is being dragged — show the panel as an unpin target. */
  unpinActive: boolean;
  /** Board games only: render the tier chips with this icon. Omitted (bingo)
   * = no tier row. */
  tierIcon?: (difficulty: EventTaskDifficulty) => ReactNode;
  /** Which designer: drives the help text ("tile" vs "cell"). */
  kind?: "board" | "bingo";
  /** Short name of a slot for the "placed on" badge. */
  slotTag?: (idx: number) => string;
  /** The tasks parked in the holding area. Omitted = no holding area. */
  setAside?: EventTask[];
  /** Something that can be parked is being dragged: show the zone as a target. */
  holdActive?: boolean;
}) {
  const t = useT();
  const [filter, setFilter] = useState<TaskFilter>(EMPTY_TASK_FILTER);
  const [unplacedOnly, setUnplacedOnly] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: PALETTE_DROP_ID });

  const tags = useMemo(() => {
    const m = new Map<number, string>();
    for (const [id, idxs] of placements) m.set(id, idxs.map(slotTag).join(", "));
    return m;
  }, [placements, slotTag]);
  const shown = useMemo(() => {
    const list = filterTasks(tasks, filter, tags);
    return unplacedOnly ? list.filter((task) => !placements.has(task.id)) : list;
  }, [tasks, filter, tags, unplacedOnly, placements]);

  const armedId = armed ? payloadId(armed) : null;
  const toggle = (p: AssignPayload) => onArm(armedId === payloadId(p) ? null : p);

  return (
    <aside
      ref={setNodeRef}
      aria-label={t("Task palette")}
      className={`bg-osrs-brown-dark/40 flex max-h-[32rem] flex-col rounded border p-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] ${
        unpinActive
          ? isOver
            ? "border-osrs-red bg-osrs-red/10"
            : "border-osrs-red/50 border-dashed"
          : "border-osrs-bronze/30"
      }`}
    >
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h4 className="text-osrs-gold text-sm font-semibold">{t("Tasks")}</h4>
        {armed && (
          <button
            type="button"
            onClick={() => onArm(null)}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs"
          >
            {t("Cancel placing")}
          </button>
        )}
      </div>
      <p className="text-osrs-parchment-dark/60 mb-3 text-xs">
        {kind === "bingo"
          ? unpinActive
            ? t("Drop here to clear the cell.")
            : armed
              ? t("Now tap cells on the board to place it. Esc to stop.")
              : t("Drag onto a cell, or tap one here and then tap cells.")
          : unpinActive
            ? t("Drop here to unpin the tile's task.")
            : armed
              ? t("Now tap tiles on the board to place it. Esc to stop.")
              : t("Drag onto a tile, or tap one here and then tap tiles.")}
      </p>

      {tierIcon && (
        <div className="mb-3 grid grid-cols-4 gap-1.5">
          {EVENT_TASK_DIFFICULTIES.map((d) => {
            const p: AssignPayload = { kind: "tier", difficulty: d };
            return (
              <PaletteChip
                key={d}
                payload={p}
                armed={armedId === payloadId(p)}
                onClick={() => toggle(p)}
                title={t("{tier} tier — the tile rolls a random {tier} task on each landing", {
                  tier: t(TASK_DIFFICULTY_LABELS[d]),
                })}
                className="flex flex-col items-center gap-0.5 py-1.5"
              >
                {tierIcon(d)}
                <span className="text-[10px]">{t(TASK_DIFFICULTY_LABELS[d])}</span>
              </PaletteChip>
            );
          })}
        </div>
      )}

      <TaskSearchBar
        tasks={tasks}
        value={filter}
        onChange={setFilter}
        shown={shown.length}
        minTasks={1}
      />
      <label className="text-osrs-parchment-dark/70 mb-2 flex items-center gap-1.5 text-xs">
        <input
          type="checkbox"
          checked={unplacedOnly}
          onChange={(e) => setUnplacedOnly(e.target.checked)}
        />
        {t("Unplaced only")}
      </label>

      <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
        {tasks.length === 0 ? (
          <p className="text-osrs-parchment-dark/50 text-xs">
            {t("No tasks yet — add some in the Tasks tab, then drag them onto the board.")}
          </p>
        ) : shown.length === 0 ? (
          <p className="text-osrs-parchment-dark/50 text-xs">{t("No tasks match.")}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-3">
            {shown.map((task) => {
              const p: AssignPayload = { kind: "task", taskId: task.id };
              const tag = tags.get(task.id);
              return (
                <li key={task.id}>
                  <PaletteChip
                    payload={p}
                    armed={armedId === payloadId(p)}
                    onClick={() => toggle(p)}
                    title={[task.label, tag ? t("On the board: {tiles}", { tiles: tag }) : ""]
                      .filter(Boolean)
                      .join(" — ")}
                    className="flex w-full flex-col"
                  >
                    <span className="aspect-square w-full">
                      <BingoTile label={task.label} task={task} />
                    </span>
                    <span className="line-clamp-2 min-h-[2.5em] px-1 pt-0.5 text-[11px] leading-tight break-words">
                      {task.label}
                    </span>
                    <span
                      className={`px-1 pb-0.5 text-[9px] ${tag ? "text-osrs-gold" : "text-osrs-parchment-dark/40"}`}
                    >
                      {task.difficulty ? `${t(TASK_DIFFICULTY_LABELS[task.difficulty])} · ` : ""}
                      {tag ?? t("unplaced")}
                    </span>
                  </PaletteChip>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {setAside && (
        <HoldingArea
          tasks={setAside}
          active={holdActive}
          armedId={armedId}
          onToggle={toggle}
        />
      )}
    </aside>
  );
}

/** The holding area: tasks the managers parked. Each chip drags (or taps)
 * like a palette chip, so a parked task goes straight onto a tile. */
function HoldingArea({
  tasks,
  active,
  armedId,
  onToggle,
}: {
  tasks: EventTask[];
  active: boolean;
  armedId: string | null;
  onToggle: (p: AssignPayload) => void;
}) {
  const t = useT();
  const { setNodeRef, isOver } = useDroppable({ id: HOLD_DROP_ID });
  return (
    <section
      ref={setNodeRef}
      aria-label={t("Set aside")}
      className={`mt-3 shrink-0 rounded border p-2 ${
        active
          ? isOver
            ? "border-osrs-gold bg-osrs-gold/10"
            : "border-osrs-gold/60 border-dashed"
          : "border-osrs-bronze/30 bg-black/20"
      }`}
    >
      <h5 className="text-osrs-gold text-xs font-semibold">
        {t("Set aside")}
        {tasks.length > 0 && ` (${tasks.length})`}
      </h5>
      <p className="text-osrs-parchment-dark/60 mb-2 text-[11px]">
        {active
          ? t("Drop here to set the task aside. It comes off the board and no tile will draw it.")
          : tasks.length
            ? t("Kept in the event, but no tile draws them. Drag one onto a tile or back to the list to use it.")
            : t("Drag a task or a tile here to keep a task out of play without deleting it.")}
      </p>
      {tasks.length > 0 && (
        <ul className="grid max-h-40 grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-5 lg:grid-cols-3">
          {tasks.map((task) => {
            const p: AssignPayload = { kind: "task", taskId: task.id };
            return (
              <li key={task.id}>
                <PaletteChip
                  payload={p}
                  armed={armedId === payloadId(p)}
                  onClick={() => onToggle(p)}
                  title={task.label}
                  className="flex w-full flex-col opacity-80"
                >
                  <span className="aspect-square w-full">
                    <BingoTile label={task.label} task={task} />
                  </span>
                  <span className="line-clamp-2 min-h-[2.5em] px-1 py-0.5 text-[11px] leading-tight break-words">
                    {task.label}
                  </span>
                </PaletteChip>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PaletteChip({
  payload,
  armed,
  onClick,
  title,
  className = "",
  children,
}: {
  payload: AssignPayload;
  armed: boolean;
  onClick: () => void;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({
    id: payloadId(payload),
    data: payload,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onClick}
      title={title}
      aria-pressed={armed}
      className={`bg-black/30 hover:border-osrs-gold cursor-grab touch-none overflow-hidden rounded border text-center select-none ${
        armed ? "border-osrs-gold ring-osrs-gold/60 ring-2" : "border-osrs-bronze/30"
      } ${isDragging ? "opacity-40" : ""} ${className}`}
    >
      {children}
    </button>
  );
}
