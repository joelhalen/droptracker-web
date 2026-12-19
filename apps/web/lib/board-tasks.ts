/**
 * Board-game task bookkeeping shared by the review tab and the designers.
 *
 * A landing clones the tile's task into a per-team INSTANCE
 * (`config.board_instance`, see services/boardgame_engine._materialize_instance).
 * Only that instance moves the team's piece, and it carries the original's
 * label, so a plain task list shows the same name several times. These
 * helpers tell the two apart and label tasks by the tile they sit on.
 */
import type { BoardTile, EventTask } from "@droptracker/api-types";
import { taskConfig } from "@/lib/events";

export type BoardInstanceInfo = {
  sourceTaskId: number | null;
  teamId: number | null;
  tileIdx: number | null;
};

const int = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) ? v : null;

/** The instance markers on a task, or null for an ordinary task. */
export function boardInstanceInfo(task: Pick<EventTask, "config">): BoardInstanceInfo | null {
  const cfg = taskConfig(task);
  if (!cfg.board_instance) return null;
  return {
    sourceTaskId: int(cfg.source_task_id),
    teamId: int(cfg.team_id),
    tileIdx: int(cfg.tile_idx),
  };
}

export const isBoardInstance = (task: Pick<EventTask, "config">): boolean =>
  boardInstanceInfo(task) !== null;

/** "#37" style tags: originals by the tile(s) that pin them, instances by the
 * tile they were drawn for. Tasks on no tile get no tag. */
export function boardTileTags(
  tasks: EventTask[],
  tiles: Pick<BoardTile, "idx" | "task_id">[],
): Map<number, string> {
  const byTask = new Map<number, number[]>();
  for (const t of tiles) {
    if (t.task_id == null) continue;
    const list = byTask.get(t.task_id) ?? [];
    list.push(t.idx);
    byTask.set(t.task_id, list);
  }
  const tags = new Map<number, string>();
  for (const task of tasks) {
    const inst = boardInstanceInfo(task);
    const idxs = inst
      ? inst.tileIdx != null
        ? [inst.tileIdx]
        : []
      : (byTask.get(task.id) ?? []).sort((a, b) => a - b);
    if (idxs.length) tags.set(task.id, idxs.map((i) => `#${i}`).join(", "));
  }
  return tags;
}

/** One placeable spot on an event's board: a dice-board tile or a bingo cell.
 * The designers report these up so the task form can offer "place on tile". */
export type BoardSlot = {
  idx: number;
  /** "#37" for a tile, "Row 2, column 3" for a bingo cell. */
  name: string;
  /** The task pinned there now, if any. */
  taskId: number | null;
  /** Holds nothing at all (no task, tier or library pick). */
  empty: boolean;
};

export type BoardLayoutSummary = {
  kind: "board" | "bingo";
  /** Whether the designer can take edits right now (layout not locked). */
  editable: boolean;
  slots: BoardSlot[];
};

/** Ask a designer to pin a task to one of its slots. `nonce` makes a repeat
 * request for the same slot distinct. */
export type BoardPinRequest = { idx: number; taskId: number; nonce: number };

export const bingoCellName = (idx: number, size: number): string =>
  `Row ${Math.floor(idx / size) + 1}, column ${(idx % size) + 1}`;

/**
 * The tasks a public task list shows: only those actually on the event's board.
 *
 * - Bingo (any event with a bingo grid): tasks bound to a cell. A task in the
 *   list but on no cell can never be completed — the engine only matches
 *   cell-bound tasks (services/event_engine.py, "bingo_board") — so listing
 *   it just advertises something nobody can score.
 * - Board game: tasks pinned to a tile, plus the per-team copies the game
 *   made as teams landed on tiles (where all the progress lives). Pool tasks a
 *   difficulty tile hasn't drawn yet stay off the list. Without the board
 *   (it failed to load), every task shows, as before.
 * - Every other kind: all tasks.
 *
 * The manager keeps the full list; this is for the public page and Activity.
 */
export function publicEventTasks<T extends Pick<EventTask, "id" | "config">>(
  event: {
    kind?: string | null;
    tasks: T[];
    bingo?: { cells: { task_id?: number | null }[] } | null;
  },
  boardTiles?: Pick<BoardTile, "task_id">[] | null,
): T[] {
  if (event.kind === "board_game") {
    if (!boardTiles) return event.tasks;
    const pinned = new Set(boardTiles.map((t) => t.task_id).filter((id): id is number => id != null));
    return event.tasks.filter((task) => pinned.has(task.id) || isBoardInstance(task));
  }
  if (event.bingo) {
    const onBoard = new Set(
      event.bingo.cells.map((c) => c.task_id).filter((id): id is number => id != null),
    );
    return event.tasks.filter((task) => onBoard.has(task.id));
  }
  return event.tasks;
}
