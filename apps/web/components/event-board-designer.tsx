"use client";

/**
 * Board-game designer (web44a): lay out the dice track on a custom board
 * image by clicking to place tiles, then give each tile a difficulty (the
 * default — the tile rolls a random pool task of that tier per landing) or
 * pin one specific task.
 *
 * Autosave is the bingo designer's proven block, cloned: edits mark the
 * board dirty and a 1500 ms debounce PUTs the whole layout; a 30 s sweep
 * retries missed saves; closing the tile editor flushes immediately; a
 * revision guard prevents an in-flight response from clobbering newer edits.
 *
 * Tile rendering follows settings.tile_render (rune icon per difficulty /
 * invisible hotspots / configurable outline) so the designer previews
 * exactly what players will see.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import type {
  BoardDetail,
  BoardInput,
  BoardSettings,
  BoardStyle,
  BoardTile,
  EventDetail,
  EventTask,
  EventTaskDifficulty,
} from "@droptracker/api-types";
import { BOARD_STYLES, EVENT_TASK_DIFFICULTIES } from "@droptracker/api-types";
import {
  addEventTasksFromLibrary,
  fetchEventBoard,
  generateEventBoard,
  saveEventBoard,
  saveEventBoardSettings,
  updateEventTask,
  updateEventTeam,
  uploadEventBoardBackground,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage } from "@/lib/errors";
import { TASK_DIFFICULTY_LABELS } from "@/lib/events";
import { Alert } from "@/components/ui";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import { BoundTaskPanel, EventTaskCombobox } from "@/components/event-task-search";
import { ItemDbIcon } from "@/components/item-db-icon";
import { QuantityInput } from "@/components/quantity-input";
import { BoardLinksOverlay } from "@/components/board-links-overlay";
import { BoardFillPanel } from "@/components/event-board-fill-panel";
import { BoardTileList } from "@/components/event-board-tile-list";
import { BingoTile } from "@/components/bingo-tile";
import {
  BoardTaskPalette,
  DESIGNER_AUTO_SCROLL,
  HOLD_DROP_ID,
  PALETTE_DROP_ID,
} from "@/components/event-board-task-palette";
import {
  applyDrop,
  cycleTier as cycleDifficulty,
  holdAction,
  nearestTile,
  paletteTasks,
  payloadId,
  placements as tilePlacements,
  unpinTask,
  unpinTile,
  type AssignPayload,
} from "@/lib/board-assign";
import {
  batchPicks,
  fillBoard,
  fillNeeds,
  libraryPicks,
  type DealtPins,
  type FillOptions,
} from "@/lib/board-fill";
import type { BoardLayoutSummary, BoardPinRequest } from "@/lib/board-tasks";
import { linkWorksOnce, relinkAfterDelete, suggestLinks, validateBoardLinks } from "@/lib/board-links";
import type { LinkTile } from "@/lib/board-links";

/** Elemental rune item ids — the tile icons in "rune" render mode. */
export const RUNE_ITEM_IDS: Record<EventTaskDifficulty, number> = {
  air: 556,
  water: 555,
  earth: 557,
  fire: 554,
};

/** The bundled 100-tile zig-zag board art (static /img tree) — its tile
 * circles line up exactly with zigzagTiles(100). */
const SAMPLE_BOARD = {
  url: "https://www.droptracker.io/img/events/board-default.png",
  width: 1600,
  height: 1600,
};

// Plain difficulty names (the stored values remain the legacy rune elements).
const DIFFICULTY_LABELS = TASK_DIFFICULTY_LABELS;

type DesignerTile = {
  x: number;
  y: number;
  label: string;
  difficulty: EventTaskDifficulty | null;
  taskId: number | null;
  tileKind: "start" | "normal" | "required" | "finish";
  /** Chute / ladder target (2026-09); null = no link. */
  jumpTo: number | null;
  /** Ladders only: climb on landing, or once the tile's task is completed. */
  jumpWhen: "land" | "complete";
  /** Once per team? null = the board's setting for its kind. */
  jumpOnce: boolean | null;
};

const STYLE_LABELS: Record<BoardStyle, string> = {
  race: msg("Race"),
  chutes_ladders: msg("Chutes & Ladders"),
};

/** The pure-rules view of the layout (lib/board-links). */
function linkTiles(list: DesignerTile[]): LinkTile[] {
  return list.map((t, i) => ({
    idx: i,
    tileKind: t.tileKind,
    jumpTo: t.jumpTo,
    jumpWhen: t.jumpWhen,
    hasTask: t.taskId != null || t.difficulty != null,
  }));
}

/** The most tasks one library request adds (backend _MAX_BULK_LIBRARY_TASKS). */
const MAX_LIBRARY_BATCH = 100;

/** Serpentine default layout: N tiles zig-zagging down the image. */
function zigzagTiles(count: number): DesignerTile[] {
  const cols = 10;
  const rows = Math.ceil(count / cols);
  const tiles: DesignerTile[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const within = i % cols;
    const col = row % 2 === 0 ? within : cols - 1 - within; // snake
    tiles.push({
      x: 0.06 + (col * 0.88) / (cols - 1),
      y: 0.08 + (rows > 1 ? (row * 0.84) / (rows - 1) : 0),
      label: "",
      difficulty: cycleDifficulty(i),
      taskId: null,
      tileKind: i === 0 ? "start" : i === count - 1 ? "finish" : "normal",
      jumpTo: null,
      jumpWhen: "land",
      jumpOnce: null,
    });
  }
  return tiles;
}

function tilesFromBoard(board: BoardDetail): DesignerTile[] {
  return board.tiles.map((t: BoardTile) => ({
    x: t.x,
    y: t.y,
    label: t.label ?? "",
    difficulty: (t.difficulty as EventTaskDifficulty | null) ?? null,
    taskId: t.task_id ?? null,
    tileKind: t.tile_kind,
    jumpTo: t.jump_to ?? null,
    jumpWhen: t.jump_when === "complete" ? "complete" : "land",
    jumpOnce: t.jump_once ?? null,
  }));
}

export function EventBoardDesigner({
  groupId,
  event,
  tasks,
  onSaved,
  onTaskUpdated,
  onShopEnabledChange,
  onLayoutChange,
  pinRequest,
  onTasksAdded,
}: {
  groupId: number | null;
  event: EventDetail;
  tasks: EventTask[];
  onSaved?: (board: BoardDetail) => void;
  /** Reports settings.shop.enabled on load and on every settings save, so the
   * parent can hide the shop item config while the shop is switched off. */
  onShopEnabledChange?: (enabled: boolean) => void;
  /** Reports the tiles (for the task form's "place on tile" picker). */
  onLayoutChange?: (layout: BoardLayoutSummary | null) => void;
  /** Pin a just-created task to a tile, through the normal edit + autosave. */
  pinRequest?: BoardPinRequest | null;
  /** A task edited from inside the tile editor. The layout is untouched —
   * only the parent's task list needs the update. */
  onTaskUpdated?: (task: EventTask) => void;
  /** Library tasks added while filling the board. */
  onTasksAdded: (tasks: EventTask[]) => void;
}) {
  // Deliberately stricter than the bingo board's live-edit unlock (web68a):
  // piece positions reference tiles, so replacing the layout mid-game would
  // strand pieces. Board *settings* stay live-tunable in their own panel.
  const t = useT();
  const editable = event.status === "draft";
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [tiles, setTiles] = useState<DesignerTile[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  // Suggestion #200: "list" edits every tile as a row; "board" is the canvas.
  const [view, setView] = useState<"board" | "list">("board");
  // Clicking empty board space adds a tile only while this is on. It starts
  // on for an empty board and off once there are tiles, so a misclick on a
  // generated grid no longer drops a stray tile.
  const [placeMode, setPlaceMode] = useState(false);
  // What dragging a tile does: "layout" moves it on the image, "assign"
  // carries its task / tier to another tile (a swap) or back to the palette
  // (an unpin). Dropping palette chips onto tiles works in both modes.
  const [mode, setMode] = useState<"layout" | "assign">("layout");
  // Tap-to-place: a palette chip tapped (not dragged) arms it; each tile then
  // tapped receives it until it is disarmed (Esc / tap the chip again).
  const [armed, setArmed] = useState<AssignPayload | null>(null);
  const [activeDrag, setActiveDrag] = useState<AssignPayload | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">(
    "idle",
  );

  // --- Fill board ----------------------------------------------------------
  const [fillOpen, setFillOpen] = useState(false);
  const [filling, setFilling] = useState(false);
  // What the last fill pinned, so filling again redraws those tiles while
  // tasks placed by hand stay protected.
  const [dealt, setDealt] = useState<DealtPins>(new Map());

  // --- Procedural generator (web46a) ---------------------------------------
  const [genOpen, setGenOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  // The seed string used by the most recent roll this session (""=random,
  // null=nothing rolled yet). Drives the "Regenerate" label and the
  // same-seed-produces-an-identical-board warning.
  const [lastGenSeed, setLastGenSeed] = useState<string | null>(null);
  const [gen, setGen] = useState<{
    seed: string;
    regions: number;
    tiles: number;
    style: "path" | "filled" | "grid";
    /** Suggestion #284: "rising" = easy at the start, elite at the finish. */
    difficultyOrder: "mixed" | "rising";
  }>({ seed: "", regions: 8, tiles: 60, style: "path", difficultyOrder: "mixed" });
  // --- Chutes & ladders (2026-09) -------------------------------------------
  // Pick-on-board: the tile whose link target the next tile click sets.
  const [linkPickFor, setLinkPickFor] = useState<number | null>(null);
  const [linksOpen, setLinksOpen] = useState(false);
  const [linkGen, setLinkGen] = useState({ ladders: 5, chutes: 5, minSpan: 8 });
  const [styleBusy, setStyleBusy] = useState(false);

  // --- Autosave plumbing (the bingo designer's block, verbatim pattern) ----
  const revRef = useRef(0);
  const savedRevRef = useRef(0);
  const savingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => void>(() => {});
  const selectedRef = useRef<number | null>(null);
  selectedRef.current = selected;
  const tilesRef = useRef(tiles);
  tilesRef.current = tiles;
  const boardRef = useRef(board);
  boardRef.current = board;

  const schedule = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => flushRef.current(), 1500);
  };
  const markDirty = () => {
    revRef.current += 1;
    setSaveState("dirty");
    schedule();
  };

  // --- Undo / redo over the tiles array ------------------------------------
  // Explicit snapshots taken BEFORE each user mutation (add / drag / edit /
  // delete / auto-set / seed / remove-all). Non-user replacements (initial
  // load, post-flush server adoption, generate) never push here, so the stack
  // can't be corrupted; generate + initial load also reset it outright.
  const HISTORY_CAP = 50;
  const undoStack = useRef<DesignerTile[][]>([]);
  const redoStack = useRef<DesignerTile[][]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const loaded = board != null;
  useEffect(() => {
    if (!onLayoutChange) return;
    if (!loaded) return onLayoutChange(null);
    onLayoutChange({
      kind: "board",
      editable,
      slots: tiles.map((tile, idx) => ({
        idx,
        name:
          tile.tileKind === "start"
            ? t("#{idx} (start)", { idx })
            : tile.tileKind === "finish"
              ? t("#{idx} (finish)", { idx })
              : `#${idx}`,
        taskId: tile.taskId,
        empty: tile.taskId == null && !tile.difficulty,
      })),
    });
  }, [loaded, tiles, editable, onLayoutChange, t]);
  const appliedPin = useRef<number | null>(null);
  useEffect(() => {
    if (!pinRequest || appliedPin.current === pinRequest.nonce) return;
    if (!editable || !tilesRef.current[pinRequest.idx]) return;
    appliedPin.current = pinRequest.nonce;
    updateTile(pinRequest.idx, { taskId: pinRequest.taskId, difficulty: null });
    // updateTile only touches refs + stable setters; re-run on a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinRequest, editable]);
  const shopEnabled = board?.settings.shop.enabled;
  useEffect(() => {
    if (shopEnabled !== undefined) onShopEnabledChange?.(shopEnabled);
  }, [shopEnabled, onShopEnabledChange]);
  const syncHistoryFlags = () => {
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(redoStack.current.length > 0);
  };
  /** Push the pre-mutation tiles onto the undo stack. Defaults to the current
   * tiles; pass an explicit snapshot for drags (captured on mousedown). */
  const pushHistory = (snapshot: DesignerTile[] = tilesRef.current) => {
    undoStack.current.push(snapshot);
    if (undoStack.current.length > HISTORY_CAP) undoStack.current.shift();
    redoStack.current = [];
    syncHistoryFlags();
  };
  const clearHistory = () => {
    undoStack.current = [];
    redoStack.current = [];
    syncHistoryFlags();
  };
  const undo = () => {
    if (!editable || undoStack.current.length === 0) return;
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(tilesRef.current);
    setTiles(prev);
    setSelected(null);
    // CRITICAL: bump revRef via markDirty or the autosave guard no-ops the
    // undo (flush() early-returns when revRef === savedRevRef).
    markDirty();
    syncHistoryFlags();
  };
  const redo = () => {
    if (!editable || redoStack.current.length === 0) return;
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(tilesRef.current);
    setTiles(next);
    setSelected(null);
    markDirty();
    syncHistoryFlags();
  };

  const buildInput = (): BoardInput => ({
    // Background rides along so "use the sample board" persists with the
    // same autosave that persists the tiles it seeded.
    ...(boardRef.current?.background_url
      ? {
          background_url: boardRef.current.background_url,
          bg_width: boardRef.current.bg_width ?? null,
          bg_height: boardRef.current.bg_height ?? null,
        }
      : {}),
    tiles: tilesRef.current.map((t, idx) => ({
      idx,
      x: Math.round(t.x * 10000) / 10000,
      y: Math.round(t.y * 10000) / 10000,
      ...(t.label.trim() ? { label: t.label.trim() } : {}),
      ...(t.taskId != null
        ? { task_id: t.taskId }
        : t.difficulty
          ? { difficulty: t.difficulty }
          : {}),
      tile_kind: t.tileKind,
      ...(t.jumpTo != null
        ? {
            jump_to: t.jumpTo,
            ...(t.jumpWhen === "complete" && t.jumpTo > idx
              ? { jump_when: "complete" as const }
              : {}),
            ...(t.jumpOnce != null ? { jump_once: t.jumpOnce } : {}),
          }
        : {}),
    })),
  });

  const flush = async () => {
    if (!editable || savingRef.current) return;
    if (revRef.current === savedRevRef.current) return;
    // The backend refuses an invalid link set (422); surface the same rule
    // here, next to the board, instead of a bare "Autosave failed".
    const problems = validateBoardLinks(linkTiles(tilesRef.current), t);
    if (problems.length > 0) {
      setError(t("Fix the links before the board can save: {problem}", { problem: problems[0] }));
      setSaveState("error");
      return;
    }
    savingRef.current = true;
    setSaveState("saving");
    const rev = revRef.current;
    try {
      const detail = await saveEventBoard(groupId, event.id, buildInput());
      savedRevRef.current = rev;
      setError(null);
      if (revRef.current === rev && selectedRef.current == null) {
        setBoard(detail);
        setTiles(tilesFromBoard(detail));
        setSaveState("saved");
      } else {
        setSaveState("dirty");
        schedule();
      }
      onSaved?.(detail);
    } catch (err) {
      setError(getErrorMessage(err, t("Autosave failed.")));
      setSaveState("error");
    } finally {
      savingRef.current = false;
    }
  };
  flushRef.current = flush;

  useEffect(() => {
    const sweep = setInterval(() => {
      if (saveState === "dirty" && !savingRef.current) flushRef.current();
    }, 30_000);
    return () => clearInterval(sweep);
  }, [saveState]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveState === "dirty" || saveState === "saving" || saveState === "error") {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  // --- Initial load ---------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    fetchEventBoard(groupId, event.id)
      .then((b) => {
        if (cancelled) return;
        setBoard(b);
        setTiles(tilesFromBoard(b));
        setPlaceMode(b.tiles.length === 0);
        clearHistory(); // fresh board load starts with an empty undo stack
      })
      .catch((err) => !cancelled && setError(getErrorMessage(err, t("Couldn't load the board."))));
    return () => {
      cancelled = true;
    };
  }, [groupId, event.id, t]);

  // --- Board interactions ----------------------------------------------------
  const imgRef = useRef<HTMLDivElement | null>(null);
  const dragIdx = useRef<number | null>(null);

  const fractionAt = (e: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const el = imgRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x, y };
  };

  const onBoardClick = (e: React.MouseEvent) => {
    if (!editable) return;
    if (dragIdx.current != null) return; // drag end, not a place
    if (armed) return; // placing a palette pick: only tiles take it
    if (linkPickFor != null) {
      // Clicking empty board while picking a link target = cancel the pick.
      setLinkPickFor(null);
      return;
    }
    if (!placeMode) {
      // Not placing: an empty-board click just closes the open tile.
      if (selectedRef.current != null) closeEditor();
      return;
    }
    const pos = fractionAt(e);
    if (!pos) return;
    pushHistory();
    setTiles((prev) => {
      const next = [
        ...prev,
        {
          ...pos,
          label: "",
          difficulty: cycleDifficulty(prev.length),
          taskId: null,
          tileKind: prev.length === 0 ? ("start" as const) : ("normal" as const),
          jumpTo: null,
          jumpWhen: "land" as const,
          jumpOnce: null,
        },
      ];
      return next;
    });
    setSelected(tiles.length);
    markDirty();
  };

  // Pointer (not mouse) events, so tiles can be moved by touch as well. In
  // assign mode the tile's drag belongs to dnd-kit instead.
  const onTilePointerDown = (idx: number) => (e: React.PointerEvent) => {
    if (!editable || mode !== "layout" || e.button !== 0) return;
    e.stopPropagation();
    dragIdx.current = null;
    // Snapshot the layout BEFORE any drag movement; pushed once on mouseup if
    // the pointer actually moved (a plain click never mutates tiles).
    const beforeDrag = tilesRef.current;
    const start = { x: e.clientX, y: e.clientY };
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) < 4) return;
      dragIdx.current = idx;
      const el = imgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height));
      setTiles((prev) => prev.map((t, i) => (i === idx ? { ...t, x, y } : t)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (dragIdx.current != null) {
        pushHistory(beforeDrag);
        markDirty();
        // Let the click handler see "this was a drag" then clear.
        setTimeout(() => {
          dragIdx.current = null;
        }, 0);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const updateTile = (idx: number, patch: Partial<DesignerTile>) => {
    pushHistory();
    setTiles((prev) => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
    markDirty();
  };

  // --- Drag-and-drop task placement -----------------------------------------
  /** Commit a whole-array transform from lib/board-assign as ONE undo step
   * (a swap touches two tiles). null = the drop changed nothing. */
  const commitTiles = (next: DesignerTile[] | null) => {
    if (!next) return;
    pushHistory();
    setTiles(next);
    markDirty();
  };
  const dropOnTile = (payload: AssignPayload, idx: number) => {
    // A parked task pinned onto a tile is in play again.
    const hold = holdAction(payload, "tile", tilesRef.current, isSetAside);
    if (hold) void setTaskAside(hold.taskId, false);
    commitTiles(applyDrop(tilesRef.current, payload, idx));
  };

  // --- Holding area (suggestion #284) ---------------------------------------
  // Parking a task sets it aside on the server (no difficulty tile draws it)
  // and takes it off every tile it was pinned to. The flag is saved BEFORE
  // the tiles change: the board's autosave deletes a designer-created pin
  // that has left the board unless it is already set aside.
  const isSetAside = (taskId: number) => taskById.get(taskId)?.set_aside === true;
  const setTaskAside = async (taskId: number, value: boolean): Promise<boolean> => {
    const task = taskById.get(taskId);
    if (!task) return false;
    const res = await updateEventTask(groupId, event.id, taskId, { set_aside: value });
    if (!res.ok) {
      setError(res.error || t("Couldn't move the task. Please try again."));
      return false;
    }
    onTaskUpdated?.({ ...task, set_aside: value });
    return true;
  };
  const parkTask = async (taskId: number) => {
    if (!(await setTaskAside(taskId, true))) return;
    commitTiles(unpinTask(tilesRef.current, taskId, cycleDifficulty));
  };

  const sensors = useSensors(
    // A few px of travel before a drag starts, so a plain tap stays a click
    // (arming a chip / opening a tile).
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );
  /** Where the pointer is now, as a board fraction (PointerSensor's
   * activator is always a PointerEvent; delta is the travel since). */
  const dragPoint = (e: DragMoveEvent | DragEndEvent) => {
    const start = e.activatorEvent as PointerEvent;
    return fractionAt({ clientX: start.clientX + e.delta.x, clientY: start.clientY + e.delta.y });
  };
  /** The tile under the pointer: nearest centre within ~28px. */
  const tileUnder = (e: DragMoveEvent | DragEndEvent): number | null => {
    const pos = dragPoint(e);
    const rect = imgRef.current?.getBoundingClientRect();
    if (!pos || !rect) return null;
    return nearestTile(pos, tilesRef.current, rect.width, rect.height, 28);
  };
  const onDragStart = (e: DragStartEvent) => {
    setActiveDrag((e.active.data.current as AssignPayload | undefined) ?? null);
    setArmed(null);
  };
  const onDragMove = (e: DragMoveEvent) => {
    const idx = tileUnder(e);
    const payload = e.active.data.current as AssignPayload | undefined;
    // A tile is never its own target.
    setDropIdx(payload?.kind === "tile" && payload.idx === idx ? null : idx);
  };
  const onDragEnd = (e: DragEndEvent) => {
    const payload = e.active.data.current as AssignPayload | undefined;
    setActiveDrag(null);
    setDropIdx(null);
    if (!payload || !editable) return;
    // The holding area sits inside the palette, so a drop on it collides
    // with both: look for it first.
    if (e.collisions?.some((c) => c.id === HOLD_DROP_ID)) {
      const hold = holdAction(payload, "hold", tilesRef.current, isSetAside);
      if (hold) void parkTask(hold.taskId);
      return;
    }
    if (e.over?.id === PALETTE_DROP_ID) {
      const hold = holdAction(payload, "palette", tilesRef.current, isSetAside);
      if (hold) void setTaskAside(hold.taskId, false);
      else if (payload.kind === "tile")
        commitTiles(unpinTile(tilesRef.current, payload.idx, cycleDifficulty(payload.idx)));
      return;
    }
    const idx = tileUnder(e);
    if (idx != null) dropOnTile(payload, idx);
  };
  const onDragCancel = () => {
    setActiveDrag(null);
    setDropIdx(null);
  };

  // Esc disarms tap-to-place.
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setArmed(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [armed]);

  const deleteTile = (idx: number) => {
    pushHistory();
    // The track re-indexes, so every link past the removed tile shifts down
    // and a link INTO it dies.
    setTiles((prev) => relinkAfterDelete(prev.filter((_, i) => i !== idx), idx));
    setSelected(null);
    setLinkPickFor(null);
    markDirty();
  };

  // --- Chutes & ladders tools (2026-09) --------------------------------------
  const linkProblems = useMemo(() => validateBoardLinks(linkTiles(tiles), t), [tiles, t]);
  const linkCount = tiles.filter((t) => t.jumpTo != null).length;
  const isChutes = board?.settings.style === "chutes_ladders";

  const setStyle = async (style: BoardStyle) => {
    if (!board || style === board.settings.style) return;
    setStyleBusy(true);
    setError(null);
    try {
      const settings = await saveEventBoardSettings(groupId, event.id, { style });
      setBoard((prev) => (prev ? { ...prev, settings } : prev));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't change the board style.")));
    } finally {
      setStyleBusy(false);
    }
  };

  const placeLinks = () => {
    const placed = suggestLinks(linkTiles(tiles), {
      ladders: linkGen.ladders,
      chutes: linkGen.chutes,
      minSpan: linkGen.minSpan,
    });
    if (placed.size === 0) {
      setError(
        t("No room for more links with those settings — lower the minimum span, add tiles, or clear some links."),
      );
      return;
    }
    setError(null);
    pushHistory();
    setTiles((prev) =>
      prev.map((t, i) =>
        placed.has(i) ? { ...t, jumpTo: placed.get(i)!, jumpWhen: "land" as const, jumpOnce: null } : t,
      ),
    );
    markDirty();
  };

  const clearLinks = () => {
    if (linkCount === 0) return;
    if (!window.confirm(t("Remove all {count} chute(s) and ladder(s) from this board?", { count: linkCount }))) return;
    pushHistory();
    setTiles((prev) =>
      prev.map((t) => (t.jumpTo != null ? { ...t, jumpTo: null, jumpWhen: "land" as const, jumpOnce: null } : t)),
    );
    setLinkPickFor(null);
    markDirty();
  };

  const closeEditor = () => {
    setSelected(null);
    flushRef.current();
  };

  // --- Fill board (tier presets + bulk task placement, lib/board-fill) -------
  const fillTiles = async (opts: FillOptions, topUp: boolean) => {
    setFilling(true);
    setError(null);
    let pool = tasks;
    try {
      if (topUp) {
        const picks = libraryPicks(fillNeeds(tilesRef.current, tasks, opts, dealt));
        for (const batch of batchPicks(picks, MAX_LIBRARY_BATCH)) {
          const res = await addEventTasksFromLibrary(groupId, event.id, { picks: batch });
          // Don't half-fill the board: what was added is in the task list, and
          // pressing Fill again asks only for what is still missing.
          if (!res.ok) {
            setError(res.error);
            return;
          }
          pool = [...pool, ...res.created];
          onTasksAdded(res.created);
        }
      }
      const filled = fillBoard(tilesRef.current, pool, opts, dealt);
      setSelected(null);
      commitTiles(filled.tiles);
      setDealt(filled.dealt);
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't add the tasks. Please try again.")));
    } finally {
      setFilling(false);
    }
  };

  const seedZigzag = () => {
    if (
      tiles.length > 0 &&
      !window.confirm(t("Replace the current {count} tile(s) with a fresh 100-tile zig-zag layout?", { count: tiles.length }))
    ) {
      return;
    }
    pushHistory();
    // No custom art yet → drop in the bundled sample board (its printed
    // tiles line up with this exact layout).
    setBoard((prev) =>
      prev && !prev.background_url
        ? {
            ...prev,
            background_url: SAMPLE_BOARD.url,
            bg_width: SAMPLE_BOARD.width,
            bg_height: SAMPLE_BOARD.height,
          }
        : prev,
    );
    setTiles(zigzagTiles(100));
    setSelected(null);
    setPlaceMode(false);
    markDirty();
  };

  const removeAll = () => {
    if (!editable || tiles.length === 0) return;
    if (
      !window.confirm(
        t("Remove all {count} tiles from this board? This cannot be undone except via Undo.", { count: tiles.length }),
      )
    ) {
      return;
    }
    pushHistory();
    setTiles([]);
    setSelected(null);
    setPlaceMode(true);
    markDirty();
  };

  // Keyboard: Ctrl/Cmd+Z = undo, Ctrl+Y or Ctrl/Cmd+Shift+Z = redo. Ignored
  // while typing in the tile editor (or any editable field) and mid-drag.
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const el = e.target as HTMLElement | null;
      if (el) {
        const tag = el.tagName;
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || el.isContentEditable)
          return;
      }
      if (dragIdx.current != null) return; // don't fight an in-progress drag
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // undo/redo only touch refs + stable setters, so the mount-time closures
    // stay correct; re-subscribe only when editability flips.
  }, [editable]);

  // Procedurally roll a whole board (art + sequential tile track) server-side.
  // The result is already persisted, so we sync the autosave revision and
  // adopt the returned board rather than marking dirty.
  const trimmedGenSeed = gen.seed.trim();
  // Re-rolling with the same explicit seed reproduces the identical board.
  const sameSeedRepeat =
    lastGenSeed !== null && trimmedGenSeed !== "" && trimmedGenSeed === lastGenSeed;

  const generateBoard = async () => {
    // One confirmation, whichever matters most: an identical-board warning when
    // the seed hasn't changed, otherwise the destructive-replace warning.
    let confirmMsg = "";
    if (sameSeedRepeat) {
      confirmMsg = t(
        "The seed is still {seed} — regenerating with the same seed produces the exact same board. Change or clear the seed for a different one. Regenerate anyway?",
        { seed: trimmedGenSeed },
      );
    } else if (tiles.length > 0) {
      confirmMsg = t("Replace the current {count} tile(s) and background with a freshly generated board?", {
        count: tiles.length,
      });
    }
    if (confirmMsg && !window.confirm(confirmMsg)) return;

    setGenerating(true);
    setError(null);
    try {
      const detail = await generateEventBoard(groupId, event.id, {
        seed: trimmedGenSeed ? Number(trimmedGenSeed) : null,
        regions: gen.regions,
        tiles: gen.tiles,
        style: gen.style,
        difficulty_order: gen.difficultyOrder,
        ...(gen.style === "grid" ? { title: "Chutes & Ladders", subtitle: event.name } : {}),
      });
      // Panel intentionally stays open so the admin can re-roll until happy.
      adoptGenerated(detail, trimmedGenSeed); // remember what we rolled with ("" = random)
    } catch (err) {
      setError(getErrorMessage(err, "Board generation failed."));
    } finally {
      setGenerating(false);
    }
  };

  /** A server-generated board is already persisted: adopt it and sync the
   * autosave revision so nothing re-PUTs it; a fresh board is a clean slate
   * for undo and any half-made link pick. */
  const adoptGenerated = (detail: BoardDetail, seedUsed: string) => {
    setBoard(detail);
    setTiles(tilesFromBoard(detail));
    setSelected(null);
    setLinkPickFor(null);
    clearHistory();
    setPlaceMode(detail.tiles.length === 0);
    savedRevRef.current = revRef.current;
    setSaveState("saved");
    setLastGenSeed(seedUsed);
    onSaved?.(detail);
  };

  // The Chutes & Ladders preset: the classic 10×10 numbered grid (art +
  // 100 tiles reading bottom-left to top), ready for links.
  const generateGrid = async () => {
    if (
      tiles.length > 0 &&
      !window.confirm(
        t("Replace the current {count} tile(s) and background with a fresh 10×10 numbered grid?", {
          count: tiles.length,
        }),
      )
    ) {
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const detail = await generateEventBoard(groupId, event.id, {
        seed: null,
        tiles: 100,
        style: "grid",
        difficulty_order: gen.difficultyOrder,
        title: "Chutes & Ladders",
        subtitle: event.name,
      });
      adoptGenerated(detail, "");
    } catch (err) {
      setError(getErrorMessage(err, "Board generation failed."));
    } finally {
      setGenerating(false);
    }
  };

  // --- Background upload -----------------------------------------------------
  const [uploading, setUploading] = useState(false);
  const onUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await uploadEventBoardBackground(groupId, event.id, form);
      setBoard((prev) => (prev ? { ...prev, ...res } : prev));
    } catch (err) {
      setError(getErrorMessage(err, t("Background upload failed.")));
    } finally {
      setUploading(false);
    }
  };

  const render = board?.settings.tile_render;
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const paletteAll = useMemo(() => paletteTasks(tasks), [tasks]);
  const placeable = useMemo(() => paletteAll.filter((x) => !x.set_aside), [paletteAll]);
  const parked = useMemo(() => paletteAll.filter((x) => x.set_aside), [paletteAll]);
  const placed = useMemo(() => tilePlacements(tiles), [tiles]);
  const aspect =
    board?.bg_width && board?.bg_height ? board.bg_width / board.bg_height : 16 / 10;

  if (!board) {
    return (
      <div className="text-osrs-parchment-dark/60 text-sm">
        {error ? <Alert variant="error">{error}</Alert> : t("Loading the board…")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}
      {!editable && (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t("The board layout is locked while the event is live — settings below stay editable.")}
        </p>
      )}

      <BoardStylePicker value={board.settings.style} busy={styleBusy} onChange={setStyle} />

      <div className="flex flex-wrap items-center gap-2">
        <label className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark cursor-pointer rounded px-3 py-1.5 text-sm font-medium">
          {uploading ? t("Uploading…") : board.background_url ? t("Replace image") : t("Upload board image")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            disabled={!editable || uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUpload(f);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => setGenOpen((v) => !v)}
          disabled={!editable}
          className="border-osrs-gold/60 text-osrs-gold hover:bg-osrs-gold/10 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          aria-expanded={genOpen}
          title={t("Procedurally generate a whole board — art and the tile track")}
        >
          {t("✨ Generate board")}
        </button>
        <button
          type="button"
          onClick={() => setFillOpen((v) => !v)}
          disabled={!editable || tiles.length === 0}
          className="border-osrs-gold/60 text-osrs-gold hover:bg-osrs-gold/10 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          aria-expanded={fillOpen}
          title={t("Set the difficulty and task of every tile from a preset")}
        >
          {t("Fill board")}
        </button>
        {isChutes && (
          <>
            <button
              type="button"
              onClick={generateGrid}
              disabled={!editable || generating}
              className="border-osrs-gold/60 text-osrs-gold hover:bg-osrs-gold/10 rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
              title={t("Generate the classic 10×10 numbered grid — art and 100 tiles")}
            >
              {t("🪜 10×10 grid")}
            </button>
            <button
              type="button"
              onClick={() => setLinksOpen((v) => !v)}
              disabled={!editable || tiles.length < 10}
              className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
              aria-expanded={linksOpen}
              title={t("Place a set of chutes and ladders at random (needs at least 10 tiles)")}
            >
              {t("Add ladders & chutes")}
            </button>
            <button
              type="button"
              onClick={clearLinks}
              disabled={!editable || linkCount === 0}
              className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
            >
              {t("Clear links")}
            </button>
          </>
        )}
        <button
          type="button"
          onClick={seedZigzag}
          disabled={!editable}
          className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
        >
          {t("Zig-zag 100 tiles")}
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={!editable || !canUndo}
          className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
          title={t("Undo (Ctrl+Z)")}
          aria-label={t("Undo")}
        >
          ↶ {t("Undo")}
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={!editable || !canRedo}
          className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-3 py-1.5 text-sm disabled:opacity-50"
          title={t("Redo (Ctrl+Y or Ctrl+Shift+Z)")}
          aria-label={t("Redo")}
        >
          ↷ {t("Redo")}
        </button>
        <button
          type="button"
          onClick={removeAll}
          disabled={!editable || tiles.length === 0}
          className="border-osrs-red/40 text-osrs-red/90 hover:border-osrs-red hover:bg-osrs-red/10 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
          title={t("Remove every tile from the board (undoable)")}
        >
          {t("Remove all")}
        </button>
        <span className="text-osrs-parchment-dark/60 ml-auto text-xs">
          {t.plural(tiles.length, "{count} tile", "{count} tiles")}
        </span>
        <SaveStatus state={saveState} onSave={() => flushRef.current()} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="border-osrs-bronze/40 inline-flex overflow-hidden rounded border text-sm">
          {(["board", "list"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                // The tile editor only lives on the canvas; close it (and
                // flush) so autosave keeps adopting the server's layout.
                if (v === "list" && selectedRef.current != null) closeEditor();
                setView(v);
              }}
              aria-pressed={view === v}
              className={`px-3 py-1.5 ${
                view === v
                  ? "bg-osrs-bronze text-osrs-parchment"
                  : "text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
              }`}
            >
              {v === "board" ? t("Board") : t("List")}
            </button>
          ))}
        </div>
        {view === "board" && editable && (
          <div
            className="border-osrs-bronze/40 inline-flex overflow-hidden rounded border text-sm"
            role="group"
            aria-label={t("What dragging a tile does")}
          >
            {(["layout", "assign"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  // Placing new tiles is a layout job; don't leave it on
                  // under the assign mode's tile clicks.
                  if (m === "assign") setPlaceMode(false);
                }}
                aria-pressed={mode === m}
                title={
                  m === "layout"
                    ? t("Drag tiles to move them on the board")
                    : t(
                        "Drag a tile onto another to swap their tasks, or onto the task list to unpin",
                      )
                }
                className={`px-3 py-1.5 ${
                  mode === m
                    ? "bg-osrs-bronze text-osrs-parchment"
                    : "text-osrs-parchment-dark/70 hover:text-osrs-gold-bright"
                }`}
              >
                {m === "layout" ? t("Move tiles") : t("Assign tasks")}
              </button>
            ))}
          </div>
        )}
        {view === "board" && editable && mode === "layout" && (
          <label
            className="flex items-center gap-1.5 text-sm"
            title={t("While on, clicking an empty spot on the board adds a tile there")}
          >
            <input
              type="checkbox"
              checked={placeMode}
              onChange={(e) => setPlaceMode(e.target.checked)}
            />
            {t("Click to add tiles")}
          </label>
        )}
        <span className="text-osrs-parchment-dark/50 text-xs">
          {view === "list"
            ? t("Pick each tile's task in order. Open a tile for links, tile type and points.")
            : editable && mode === "assign"
              ? t(
                  "Drag a tile onto another to swap their tasks, or onto the task list to unpin it.",
                )
              : placeMode
                ? t("Click an empty spot to add a tile. Click a tile to edit it.")
                : t("Click a tile to edit it.")}
        </span>
      </div>

      {genOpen && editable && (
        <div className="border-osrs-gold/30 bg-osrs-brown-dark/40 space-y-3 rounded border p-3">
          <h4 className="text-osrs-gold text-sm font-semibold">{t("Procedural board generator")}</h4>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t(
              "Rolls a full board — winding path art plus every tile placed in order (start → finish). Difficulty either cycles easy → medium → hard → elite along the track, or climbs from easy at the start to elite at the finish. Replaces the current layout and background; you can still edit any tile afterward.",
            )}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Seed (blank = random)")}</span>
              <input
                type="number"
                value={gen.seed}
                placeholder={t("random")}
                onChange={(e) => setGen((g) => ({ ...g, seed: e.target.value }))}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Tiles (10–400)")}</span>
              <QuantityInput
                min={10}
                max={400}
                value={gen.tiles}
                onChange={(tiles) => setGen((g) => ({ ...g, tiles }))}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
            {gen.style !== "grid" && (
              <label className="block text-sm">
                <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Regions (2–11)")}</span>
                <QuantityInput
                  min={2}
                  max={11}
                  value={gen.regions}
                  onChange={(regions) => setGen((g) => ({ ...g, regions }))}
                  className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
                />
              </label>
            )}
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Style")}</span>
              <select
                value={gen.style}
                onChange={(e) =>
                  setGen((g) => ({ ...g, style: e.target.value as "path" | "filled" | "grid" }))
                }
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              >
                <option value="path">{t("Path (winding track)")}</option>
                <option value="filled">{t("Filled (dense map)")}</option>
                <option value="grid">{t("Numbered grid (Chutes & Ladders)")}</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Difficulty")}</span>
              <select
                value={gen.difficultyOrder}
                onChange={(e) =>
                  setGen((g) => ({ ...g, difficultyOrder: e.target.value as "mixed" | "rising" }))
                }
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
                title={t("On a numbered grid, easy to hard puts the easy tiles on the bottom rows and elite on the top")}
              >
                <option value="mixed">{t("Alternating")}</option>
                <option value="rising">{t("Easy to hard (start to finish)")}</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={generateBoard}
              disabled={generating}
              className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold/90 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
            >
              {generating
                ? t("Generating…")
                : lastGenSeed === null
                  ? t("Generate board")
                  : t("🎲 Regenerate")}
            </button>
            <button
              type="button"
              onClick={() => setGenOpen(false)}
              disabled={generating}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold text-xs disabled:opacity-50"
            >
              {lastGenSeed === null ? t("Cancel") : t("Close")}
            </button>
            {sameSeedRepeat ? (
              <span className="text-osrs-red/90 text-xs">
                {t(
                  "⚠ Same seed as the last roll — you'll get an identical board. Clear or change the seed for a new one.",
                )}
              </span>
            ) : (
              <span className="text-osrs-parchment-dark/50 text-xs">
                {lastGenSeed === null
                  ? t("Generates exactly the tile count you enter. Don't like it? Re-roll — the panel stays open.")
                  : t("Re-roll for a new board (blank seed = a fresh one each time).")}
              </span>
            )}
          </div>
        </div>
      )}

      {fillOpen && editable && tiles.length > 0 && (
        <BoardFillPanel
          tiles={tiles}
          tasks={tasks}
          dealt={dealt}
          busy={filling}
          tierIconIds={RUNE_ITEM_IDS}
          onApply={fillTiles}
          onClose={() => setFillOpen(false)}
        />
      )}

      {linksOpen && editable && isChutes && (
        <div className="border-osrs-gold/30 bg-osrs-brown-dark/40 space-y-3 rounded border p-3">
          <h4 className="text-osrs-gold text-sm font-semibold">{t("Add ladders & chutes")}</h4>
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t(
              "Places new links at random on normal tiles — never on the start, the finish or a required tile — and keeps the ones you already have. Links never chain, and a ladder never skips a required tile. Every link stays editable from its tile afterward.",
            )}
          </p>
          <div className="grid max-w-md grid-cols-3 gap-3">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Ladders")}</span>
              <QuantityInput
                min={0}
                max={50}
                value={linkGen.ladders}
                onChange={(ladders) => setLinkGen((g) => ({ ...g, ladders }))}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Chutes")}</span>
              <QuantityInput
                min={0}
                max={50}
                value={linkGen.chutes}
                onChange={(chutes) => setLinkGen((g) => ({ ...g, chutes }))}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Min. span (tiles)")}</span>
              <QuantityInput
                min={1}
                max={99}
                value={linkGen.minSpan}
                onChange={(minSpan) => setLinkGen((g) => ({ ...g, minSpan }))}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={placeLinks}
              className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold/90 rounded px-3 py-1.5 text-sm font-semibold"
            >
              {t("Place links")}
            </button>
            <button
              type="button"
              onClick={() => setLinksOpen(false)}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold text-xs"
            >
              {t("Close")}
            </button>
            <span className="text-osrs-parchment-dark/50 text-xs">
              {t.plural(linkCount, "{count} link on the board", "{count} links on the board")}
            </span>
          </div>
        </div>
      )}

      {linkProblems.length > 0 && (
        <Alert variant="error">
          <span className="block text-xs font-semibold">{t("Fix these before the board can save:")}</span>
          <ul className="mt-1 list-disc pl-4 text-xs">
            {linkProblems.slice(0, 5).map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </Alert>
      )}

      {view === "list" && (
        <BoardTileList
          tiles={tiles}
          tasks={tasks}
          editable={editable}
          onChange={updateTile}
          onOpen={(idx) => {
            setView("board");
            setSelected(idx);
          }}
        />
      )}

      <DndContext
        sensors={sensors}
        // Gentler than dnd-kit's default, which flung the page (see the constant).
        autoScroll={DESIGNER_AUTO_SCROLL}
        // Only the palette is a dnd-kit droppable (the unpin zone); tile
        // targets are resolved by nearestTile from the pointer position.
        collisionDetection={pointerWithin}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        {/* On a wide screen the task palette is a side column running the full
            height of the designer, and everything else stacks in the left one,
            so a long task list never pushes the tile editor away from the board
            (suggestion #284). The 1fr second row is what takes up any height
            the palette has to spare; with two auto rows it would be shared out
            and open a gap above the settings. On a phone the order is board,
            tile editor, palette, settings. */}
        <div
          className={
            editable && view === "board"
              ? "grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1fr)_24rem]"
              : "space-y-4"
          }
        >
          <div
            hidden={view !== "board"}
            className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1"
          >
            {/* The board surface */}
            <div
              ref={imgRef}
              onClick={onBoardClick}
              className="border-osrs-bronze/30 relative w-full overflow-hidden rounded border bg-black/30 select-none"
              style={{ aspectRatio: `${aspect}` }}
              role="application"
              aria-label={
                linkPickFor != null
                  ? t("Board designer — click the tile that tile {idx} should link to", {
                      idx: linkPickFor,
                    })
                  : placeMode
                    ? t("Board designer: click to place a tile")
                    : t("Board designer: click a tile to edit it")
              }
            >
              {board.background_url ? (
                <img
                  src={board.background_url}
                  alt=""
                  className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                  draggable={false}
                />
              ) : (
                <div className="text-osrs-parchment-dark/40 pointer-events-none absolute inset-0 flex items-center justify-center text-sm">
                  {t("Upload a board image, or use the zig-zag layout on a plain background.")}
                </div>
              )}
              <BoardLinksOverlay
                tiles={tiles.map((t, i) => ({
                  idx: i,
                  x: t.x,
                  y: t.y,
                  jump_to: t.jumpTo,
                  jump_when: t.jumpWhen,
                }))}
                width={board.bg_width ?? 1600}
                height={board.bg_height ?? 1000}
                highlight={selected}
              />
              {linkPickFor != null && (
                <div className="text-osrs-gold pointer-events-none absolute inset-x-0 top-0 z-30 bg-black/75 px-3 py-1.5 text-center text-xs">
                  {t("Click the tile that tile {idx} should link to — click the board to cancel.", {
                    idx: linkPickFor,
                  })}
                </div>
              )}
              {tiles.map((tile, i) => (
                <TileMarker
                  key={i}
                  tile={tile}
                  idx={i}
                  renderMode={render?.mode ?? "rune"}
                  outlineWidth={render?.outline_width ?? 2}
                  outlineColor={render?.outline_color ?? "#ffcc33"}
                  iconSize={render?.icon_size ?? 20}
                  selected={selected === i}
                  editable={editable}
                  assignMode={editable && mode === "assign"}
                  dropTarget={dropIdx === i || (activeDrag?.kind === "tile" && activeDrag.idx === i)}
                  taskLabel={tile.taskId != null ? (taskById.get(tile.taskId)?.label ?? null) : null}
                  onPointerDown={onTilePointerDown(i)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (dragIdx.current != null) return;
                    if (armed && editable) {
                      dropOnTile(armed, i);
                      return;
                    }
                    if (linkPickFor != null) {
                      if (i !== linkPickFor) updateTile(linkPickFor, { jumpTo: i });
                      setLinkPickFor(null);
                      return;
                    }
                    setSelected((prev) => (prev === i ? null : i));
                  }}
                />
              ))}
            </div>
            {view === "board" && selected != null && tiles[selected] && (
              <TileEditor
                // Keyed by tile so switching tiles resets the editor's own UI state
                // (task search box, open task form) instead of carrying it over.
                key={selected}
                groupId={groupId}
                eventId={event.id}
                tile={tiles[selected]}
                idx={selected}
                count={tiles.length}
                linkRules={board.settings.links}
                tasks={tasks}
                taskById={taskById}
                editable={editable}
                // The LAYOUT locks once the game starts, but the tasks it points at
                // stay editable until the event is a frozen record.
                taskEditable={event.status !== "past"}
                liveEvent={event.status === "active"}
                onChange={(patch) => updateTile(selected, patch)}
                onTaskUpdated={onTaskUpdated}
                onDelete={() => deleteTile(selected)}
                onClose={closeEditor}
                picking={linkPickFor === selected}
                onPickOnBoard={() => setLinkPickFor((cur) => (cur === selected ? null : selected))}
              />
            )}
          </div>
          {editable && (
            <div
              hidden={view !== "board"}
              className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1"
            >
              <BoardTaskPalette
                tasks={placeable}
                placements={placed}
                armed={armed}
                onArm={setArmed}
                unpinActive={activeDrag?.kind === "tile"}
                tierIcon={(d) => <ItemDbIcon itemId={RUNE_ITEM_IDS[d]} size={20} />}
                setAside={parked}
                holdActive={
                  activeDrag != null &&
                  holdAction(activeDrag, "hold", tiles, isSetAside) != null
                }
              />
            </div>
          )}
          <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
            <BoardSettingsSection
              groupId={groupId}
              event={event}
              settings={board.settings}
              hasLinks={linkCount > 0}
              onSaved={(settings) => setBoard((prev) => (prev ? { ...prev, settings } : prev))}
            />

            <GamePiecesSection groupId={groupId} event={event} />
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDrag ? (
            <DragPreview payload={activeDrag} tiles={tiles} taskById={taskById} />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function SaveStatus({
  state,
  onSave,
}: {
  state: "idle" | "dirty" | "saving" | "saved" | "error";
  onSave: () => void;
}) {
  const t = useT();
  return (
    <span className="flex items-center gap-2 text-xs">
      {state === "saving" && <span className="text-osrs-parchment-dark/60">{t("Saving…")}</span>}
      {state === "saved" && <span className="text-osrs-green">{t("All changes saved ✓")}</span>}
      {state === "error" && <span className="text-osrs-red">{t("Autosave failed")}</span>}
      {(state === "dirty" || state === "error") && (
        <button
          type="button"
          onClick={onSave}
          className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-2 py-1"
        >
          {t("Save now")}
        </button>
      )}
    </span>
  );
}

function TileMarker({
  tile,
  idx,
  renderMode,
  outlineWidth,
  outlineColor,
  iconSize,
  selected,
  editable,
  assignMode,
  dropTarget,
  taskLabel,
  onPointerDown,
  onClick,
}: {
  tile: DesignerTile;
  idx: number;
  renderMode: "rune" | "invisible" | "outline";
  outlineWidth: number;
  outlineColor: string;
  iconSize: number;
  selected: boolean;
  editable: boolean;
  /** Dragging the tile carries its binding (dnd-kit) instead of moving it. */
  assignMode: boolean;
  /** Highlight: the tile a drag would land on (or the tile being dragged). */
  dropTarget: boolean;
  /** The pinned task's name, for the tooltip. */
  taskLabel: string | null;
  onPointerDown: (e: React.PointerEvent) => void;
  onClick: (e: React.MouseEvent) => void;
}) {
  const t = useT();
  const drag = useDraggable({
    id: `tile:${idx}`,
    data: { kind: "tile", idx } satisfies AssignPayload,
    disabled: !assignMode,
  });
  const isEndpoint = tile.tileKind === "start" || tile.tileKind === "finish";
  const isRequired = tile.tileKind === "required";
  // Only difficulty tiles in "rune" mode actually render a rune icon; the
  // circle grows with the icon so the ring stays proportional. Everything
  // else (endpoints, invisible/outline hotspots) keeps the fixed 32px circle.
  const showsRune = renderMode === "rune" && !!tile.difficulty && tile.taskId == null;
  const dim = showsRune ? iconSize + 12 : 32;
  const base =
    "absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[10px] font-bold";
  // In the designer, invisible tiles still show a faint hotspot so they can
  // be selected — players see nothing (event-board-view renders them empty).
  const style: React.CSSProperties = {
    left: `${tile.x * 100}%`,
    top: `${tile.y * 100}%`,
    width: dim,
    height: dim,
    cursor: editable ? "grab" : "pointer",
    // Both drag paths are pointer-driven; stop the browser panning instead.
    touchAction: editable ? "none" : undefined,
  };
  if (renderMode === "outline" || isEndpoint) {
    style.border = `${outlineWidth}px solid ${isEndpoint ? "#ffd700" : outlineColor}`;
  } else if (renderMode === "invisible") {
    style.border = "1px dashed rgba(255,255,255,0.25)";
  }
  // A required stop wears a red ring in every render mode — the checkpoint
  // has to be visible to be fair.
  if (isRequired) style.border = `${Math.max(2, outlineWidth)}px solid #e05c4d`;
  if (selected) style.boxShadow = "0 0 0 3px rgba(255, 215, 0, 0.7)";
  if (dropTarget) style.boxShadow = "0 0 0 4px rgba(110, 231, 140, 0.85)";
  const linkNote =
    tile.jumpTo != null
      ? tile.jumpTo > idx
        ? t("ladder to {tile}", { tile: tile.jumpTo })
        : t("chute to {tile}", { tile: tile.jumpTo })
      : "";

  return (
    <button
      ref={drag.setNodeRef}
      type="button"
      className={`${base} bg-black/45 text-white hover:bg-black/70`}
      style={style}
      {...(assignMode ? drag.listeners : { onPointerDown })}
      onClick={onClick}
      title={[
        isRequired ? t("Tile {idx} (required stop)", { idx }) : t("Tile {idx}", { idx }),
        linkNote,
        taskLabel,
        tile.label,
      ]
        .filter(Boolean)
        .join(" — ")}
    >
      {tile.taskId != null && (
        // Pinned-task marker: a small gold dot, so placed tiles read at a glance.
        <span
          aria-hidden
          className="bg-osrs-gold absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-1 ring-black"
        />
      )}
      {showsRune ? (
        <ItemDbIcon itemId={RUNE_ITEM_IDS[tile.difficulty!]} size={iconSize} />
      ) : (
        <span>{tile.tileKind === "start" ? "S" : tile.tileKind === "finish" ? "F" : idx}</span>
      )}
    </button>
  );
}

/** What follows the pointer while dragging: the task's tile art, or the
 * tier's rune (a dragged tile shows whatever it carries). */
function DragPreview({
  payload,
  tiles,
  taskById,
}: {
  payload: AssignPayload;
  tiles: DesignerTile[];
  taskById: ReadonlyMap<number, EventTask>;
}) {
  const t = useT();
  let taskId: number | null = null;
  let difficulty: EventTaskDifficulty | null = null;
  if (payload.kind === "task") taskId = payload.taskId;
  else if (payload.kind === "tier") difficulty = payload.difficulty;
  else {
    taskId = tiles[payload.idx]?.taskId ?? null;
    difficulty = tiles[payload.idx]?.difficulty ?? null;
  }
  const task = taskId != null ? taskById.get(taskId) : undefined;
  return (
    <div
      key={payloadId(payload)}
      className="border-osrs-gold bg-osrs-brown-dark/90 pointer-events-none flex h-16 w-16 cursor-grabbing items-center justify-center rounded border shadow-lg"
    >
      {task ? (
        <BingoTile label={task.label} task={task} />
      ) : difficulty ? (
        <ItemDbIcon itemId={RUNE_ITEM_IDS[difficulty]} size={32} />
      ) : (
        <span className="text-osrs-parchment-dark/60 text-[10px]">{t("Empty")}</span>
      )}
    </div>
  );
}

function TileEditor({
  groupId,
  eventId,
  tile,
  idx,
  count,
  linkRules,
  tasks,
  taskById,
  editable,
  taskEditable,
  liveEvent,
  onChange,
  onTaskUpdated,
  onDelete,
  onClose,
  picking,
  onPickOnBoard,
}: {
  groupId: number | null;
  eventId: number;
  tile: DesignerTile;
  idx: number;
  count: number;
  /** The board's once-per-team rules, which a link follows by default. */
  linkRules: BoardSettings["links"];
  tasks: EventTask[];
  taskById: Map<number, EventTask>;
  editable: boolean;
  /** Whether the pinned task itself can be edited (looser than `editable`,
   * which gates the layout). */
  taskEditable: boolean;
  liveEvent: boolean;
  onChange: (patch: Partial<DesignerTile>) => void;
  onTaskUpdated?: (task: EventTask) => void;
  onDelete: () => void;
  onClose: () => void;
  /** Pick-on-board mode for this tile's link target (2026-09). */
  picking: boolean;
  onPickOnBoard: () => void;
}) {
  const t = useT();
  const field =
    "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-2 py-1.5 text-sm outline-none";
  const pinned = tile.taskId != null ? taskById.get(tile.taskId) : undefined;
  const canLink = tile.tileKind !== "start" && tile.tileKind !== "finish";
  const isLadder = tile.jumpTo != null && tile.jumpTo > idx;
  return (
    <div className="border-osrs-bronze/30 bg-osrs-brown-dark/50 space-y-3 rounded border p-3">
      <div className="flex items-center justify-between">
        <h4 className="text-osrs-gold text-sm font-semibold">
          {t("Tile {idx}", { idx })}{" "}
          <span className="text-osrs-parchment-dark/50 font-normal">{t("of {count}", { count })}</span>
        </h4>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onDelete}
            disabled={!editable}
            className="text-osrs-red/80 hover:text-osrs-red text-xs disabled:opacity-50"
          >
            {t("Delete tile")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold text-xs"
          >
            {t("Done")}
          </button>
        </div>
      </div>

      <div className="text-sm">
        <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
          {t("Difficulty — a random task of this tier is rolled each time a team lands here")}
        </span>
        <div className="flex flex-wrap gap-1.5">
          {EVENT_TASK_DIFFICULTIES.map((d) => (
            <button
              key={d}
              type="button"
              disabled={!editable}
              onClick={() => onChange({ difficulty: d, taskId: null })}
              className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${
                tile.difficulty === d && tile.taskId == null
                  ? "border-osrs-gold bg-osrs-brown-dark/70"
                  : "border-osrs-bronze/30 hover:border-osrs-gold/60"
              } disabled:opacity-50`}
            >
              <ItemDbIcon itemId={RUNE_ITEM_IDS[d]} size={14} />
              {t(DIFFICULTY_LABELS[d])}
            </button>
          ))}
          <button
            type="button"
            disabled={!editable}
            onClick={() => onChange({ difficulty: null, taskId: null })}
            className={`rounded border px-2 py-1 text-xs ${
              tile.difficulty == null && tile.taskId == null
                ? "border-osrs-gold bg-osrs-brown-dark/70"
                : "border-osrs-bronze/30 hover:border-osrs-gold/60"
            } disabled:opacity-50`}
          >
            {t("Rest tile (no task)")}
          </button>
        </div>
      </div>

      <div className="space-y-2 text-sm">
        <span className="text-osrs-parchment-dark/70 block text-xs">
          {t("…or pin one specific task (every landing gets exactly this task)")}
        </span>
        <EventTaskCombobox
          tasks={tasks}
          value={tile.taskId}
          disabled={!editable}
          onChange={(taskId) =>
            onChange(taskId != null ? { taskId, difficulty: null } : { taskId: null })
          }
          placeholder={t("Type to find a task — leave empty for “not pinned”")}
          clearLabel={t("Unpin")}
        />
        {tile.taskId != null && !taskById.has(tile.taskId) && (
          <span className="text-osrs-red block text-xs">
            {t("Pinned task no longer exists — pick another or a difficulty.")}
          </span>
        )}
        {/* Points live on the task, not the tile: the API's tile payload has
            no points field (difficulty tiles score whatever task they roll),
            so the tile editor edits the pinned task itself. */}
        {pinned ? (
          <BoundTaskPanel
            groupId={groupId}
            eventId={eventId}
            task={pinned}
            editable={taskEditable}
            liveEvent={liveEvent}
            onTaskUpdated={onTaskUpdated}
          />
        ) : (
          tile.difficulty != null && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              {t(
                "Points come from whichever {difficulty} task this tile rolls — set them on the tasks themselves in the Tasks tab.",
                { difficulty: t(DIFFICULTY_LABELS[tile.difficulty]).toLowerCase() },
              )}
            </p>
          )
        )}
      </div>

      {canLink && (
        <div className="border-osrs-bronze/25 space-y-2 rounded border p-2 text-sm">
          <span className="text-osrs-parchment-dark/70 block text-xs">
            {t(
              "Chute or ladder — the tile a landing here sends the piece to (lower = chute, higher = ladder)",
            )}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              max={count - 1}
              value={tile.jumpTo ?? ""}
              placeholder={t("tile #")}
              disabled={!editable}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === "") {
                  onChange({ jumpTo: null, jumpWhen: "land", jumpOnce: null });
                  return;
                }
                const n = Number(raw);
                if (Number.isInteger(n) && n >= 0 && n < count && n !== idx) {
                  onChange({ jumpTo: n, ...(n < idx ? { jumpWhen: "land" as const } : {}) });
                }
              }}
              className={`${field} w-24`}
            />
            <button
              type="button"
              onClick={onPickOnBoard}
              disabled={!editable}
              className={`rounded border px-2 py-1 text-xs disabled:opacity-50 ${
                picking
                  ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold"
                  : "border-osrs-bronze/40 hover:border-osrs-gold"
              }`}
            >
              {picking ? t("Click a tile on the board…") : t("Pick on board")}
            </button>
            <button
              type="button"
              onClick={() => onChange({ jumpTo: null, jumpWhen: "land", jumpOnce: null })}
              disabled={!editable || tile.jumpTo == null}
              className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-2 py-1 text-xs disabled:opacity-50"
            >
              {t("Clear")}
            </button>
            {tile.jumpTo != null && (
              <span className={`text-xs ${isLadder ? "text-emerald-300" : "text-red-300"}`}>
                {isLadder
                  ? t("🪜 Ladder to tile {tile}", { tile: tile.jumpTo })
                  : t("🕳️ Chute to tile {tile}", { tile: tile.jumpTo })}
              </span>
            )}
          </div>
          {isLadder && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Climb when")}</span>
              <select
                value={tile.jumpWhen}
                disabled={!editable}
                onChange={(e) => onChange({ jumpWhen: e.target.value as "land" | "complete" })}
                className={field}
              >
                <option value="land">{t("A team lands here (classic)")}</option>
                <option value="complete">{t("A team completes this tile's task (earn the climb)")}</option>
              </select>
              {tile.jumpWhen === "complete" && tile.taskId == null && tile.difficulty == null && (
                <span className="text-osrs-red block text-xs">
                  {t("An earned ladder needs a task — give this tile a difficulty or pin a task.")}
                </span>
              )}
            </label>
          )}
          {tile.jumpTo != null && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("How often it works")}
              </span>
              <select
                value={tile.jumpOnce == null ? "" : tile.jumpOnce ? "once" : "always"}
                disabled={!editable}
                onChange={(e) =>
                  onChange({ jumpOnce: e.target.value === "" ? null : e.target.value === "once" })
                }
                className={field}
              >
                <option value="">
                  {linkWorksOnce({ idx, jumpTo: tile.jumpTo }, linkRules)
                    ? t("Board setting (once per team)")
                    : t("Board setting (every time)")}
                </option>
                <option value="once">{t("Once per team")}</option>
                <option value="always">{t("Every time")}</option>
              </select>
            </label>
          )}
          {tile.jumpTo != null &&
            tile.jumpWhen === "land" &&
            (linkWorksOnce({ idx, jumpTo: tile.jumpTo, jumpOnce: tile.jumpOnce }, linkRules) ? (
              <span className="text-osrs-parchment-dark/50 block text-xs">
                {tile.taskId != null || tile.difficulty
                  ? t("A team that lands here again stays and gets this tile's own task.")
                  : t("A team that lands here again stays put. This tile has no task, so they just roll again.")}
              </span>
            ) : (
              (tile.taskId != null || tile.difficulty) && (
                <span className="text-osrs-parchment-dark/50 block text-xs">
                  {t(
                    "A landing-triggered link moves the piece straight on, so this tile's own task is never drawn — the destination's is.",
                  )}
                </span>
              )
            ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Label (optional)")}</span>
          <input
            value={tile.label}
            disabled={!editable}
            onChange={(e) => onChange({ label: e.target.value })}
            className={field}
            maxLength={255}
          />
        </label>
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Tile kind")}</span>
          <select
            value={tile.tileKind}
            disabled={!editable}
            onChange={(e) => onChange({ tileKind: e.target.value as DesignerTile["tileKind"] })}
            className={field}
          >
            <option value="start">{t("Start")}</option>
            <option value="normal">{t("Normal")}</option>
            <option value="required">{t("Required stop")}</option>
            <option value="finish">{t("Finish")}</option>
          </select>
          {tile.tileKind === "required" && (
            <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
              {t(
                "A team whose roll would pass this tile stops on it and must complete its task before moving on. Cleared once per team.",
              )}
            </span>
          )}
          {tile.tileKind === "finish" && (
            <span className="text-osrs-parchment-dark/60 mt-1 block text-xs">
              {tile.difficulty || tile.taskId != null
                ? t("Reaching the finish assigns this task — completing it wins.")
                : t("Reaching the finish wins. Give it a difficulty or a pinned task to make teams complete one first.")}
            </span>
          )}
        </label>
      </div>
    </div>
  );
}

/** The board style (settings.style): a preset the designer's tools and the
 * player copy key off. Saved immediately, like the other settings. */
function BoardStylePicker({
  value,
  busy,
  onChange,
}: {
  value: BoardStyle;
  busy: boolean;
  onChange: (style: BoardStyle) => void;
}) {
  const t = useT();
  return (
    <div className="border-osrs-bronze/20 flex flex-wrap items-center gap-3 rounded border p-3">
      <span className="text-osrs-gold text-sm font-semibold">{t("Board style")}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={t("Board style")}>
        {BOARD_STYLES.map((style) => (
          <button
            key={style}
            type="button"
            role="radio"
            aria-checked={value === style}
            disabled={busy}
            onClick={() => onChange(style)}
            className={`rounded border px-3 py-1 text-sm disabled:opacity-50 ${
              value === style
                ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold font-semibold"
                : "border-osrs-bronze/40 hover:border-osrs-gold"
            }`}
          >
            {t(STYLE_LABELS[style])}
          </button>
        ))}
      </div>
      <span className="text-osrs-parchment-dark/60 text-xs">
        {value === "chutes_ladders"
          ? t(
              "A numbered grid with chutes and ladders. Generate the 10×10 grid, then place links — or add one to any tile by hand. For the classic feel, turn coins and the shop off in the settings below.",
            )
          : t("The winding dice track: every tile draws a task, the first team to the finish wins.")}
      </span>
    </div>
  );
}

/** Board settings (§2.5) — saved immediately per control (PATCH merge), NOT
 * part of the layout autosave: settings stay editable while the event runs. */
function BoardSettingsSection({
  groupId,
  event,
  settings,
  hasLinks,
  onSaved,
}: {
  groupId: number | null;
  event: EventDetail;
  settings: BoardSettings;
  /** The board has a chute or ladder, whatever its style. */
  hasLinks: boolean;
  onSaved: (s: BoardSettings) => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patch = async (p: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveEventBoardSettings(groupId, event.id, p));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't save the settings.")));
    } finally {
      setBusy(false);
    }
  };

  const field =
    "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1 text-sm outline-none";
  const m = settings.movement;
  const r = settings.tile_render;
  const c = settings.coins;
  // Per-event power-up tuning (web45a+): kept permissive on the read side —
  // the backend owns the defaults and deep-merges patches.
  const roadblock = (settings.items?.behaviors?.roadblock ?? {}) as {
    break_on?: "pass" | "land" | "both";
    stall_turns?: number;
  };

  return (
    <fieldset className="border-osrs-bronze/20 space-y-3 rounded border p-3" disabled={busy}>
      <legend className="text-osrs-gold px-1 text-sm font-semibold">{t("Board settings")}</legend>
      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Movement")}</span>
          <select
            value={m.mode}
            onChange={(e) => patch({ movement: { mode: e.target.value } })}
            className={`${field} w-full`}
          >
            <option value="dice">{t("Dice roll")}</option>
            <option value="fixed_step">{t("Fixed step")}</option>
          </select>
        </label>
        {m.mode === "dice" ? (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Dice")}</span>
            <span className="flex items-center gap-1.5">
              <QuantityInput
                min={1}
                max={8}
                value={m.dice_count}
                commitOn="blur"
                onChange={(dice_count) => patch({ movement: { dice_count } })}
                className={`${field} w-16`}
              />
              <span className="text-osrs-parchment-dark/60 text-xs">d</span>
              <QuantityInput
                min={1}
                max={100}
                value={m.dice_sides}
                commitOn="blur"
                onChange={(dice_sides) => patch({ movement: { dice_sides } })}
                className={`${field} w-16`}
              />
            </span>
            <span className="text-osrs-parchment-dark/50 mt-1 block text-xs">
              {t("1-sided dice have no randomness, so they save as a fixed step of the same size.")}
            </span>
          </label>
        ) : (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Tiles per turn")}</span>
            <QuantityInput
              min={1}
              max={20}
              value={m.fixed_step}
              commitOn="blur"
              onChange={(fixed_step) => patch({ movement: { fixed_step } })}
              className={`${field} w-20`}
            />
          </label>
        )}
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Roll trigger")}</span>
          <select
            value={m.trigger}
            onChange={(e) => patch({ movement: { trigger: e.target.value } })}
            className={`${field} w-full`}
          >
            <option value="manual">{t("Manual — someone presses Roll")}</option>
            <option value="auto">{t("Automatic on completion")}</option>
          </select>
        </label>
        {m.trigger === "manual" && (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Who may roll")}</span>
            <select
              value={m.manual_roller}
              onChange={(e) => patch({ movement: { manual_roller: e.target.value } })}
              className={`${field} w-full`}
            >
              <option value="team">{t("Team members")}</option>
              <option value="group_admin">{t("Group admins only")}</option>
              <option value="either">{t("Either")}</option>
            </select>
          </label>
        )}
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Exact finish")}</span>
          <select
            value={settings.win.exact_finish ?? "off"}
            onChange={(e) => patch({ win: { exact_finish: e.target.value } })}
            className={`${field} w-full`}
          >
            <option value="off">{t("Off — an overshoot lands on the finish")}</option>
            <option value="stay">{t("Stay — an overshoot loses the move (roll again)")}</option>
            <option value="bounce">{t("Bounce — an overshoot bounces back from the finish")}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Tile rendering")}</span>
          <select
            value={r.mode}
            onChange={(e) => patch({ tile_render: { mode: e.target.value } })}
            className={`${field} w-full`}
          >
            <option value="rune">{t("Rune icons (by difficulty)")}</option>
            <option value="invisible">{t("Invisible (my image shows the tiles)")}</option>
            <option value="outline">{t("Outline hotspots")}</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Standings banner")}</span>
          <select
            value={r.standings_position ?? "bottom-right"}
            onChange={(e) => patch({ tile_render: { standings_position: e.target.value } })}
            className={`${field} w-full`}
          >
            <option value="bottom-right">{t("Bottom right")}</option>
            <option value="bottom-left">{t("Bottom left")}</option>
            <option value="top-right">{t("Top right")}</option>
            <option value="top-left">{t("Top left")}</option>
            <option value="hidden">{t("Hidden (standings still show below the board)")}</option>
          </select>
        </label>
        {r.mode === "outline" && (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">{t("Outline")}</span>
            <span className="flex items-center gap-1.5">
              <QuantityInput
                min={1}
                max={12}
                value={r.outline_width}
                commitOn="blur"
                onChange={(outline_width) => patch({ tile_render: { outline_width } })}
                className={`${field} w-16`}
              />
              <input
                type="color"
                defaultValue={r.outline_color}
                onBlur={(e) => {
                  if (e.target.value !== r.outline_color)
                    patch({ tile_render: { outline_color: e.target.value } });
                }}
                className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent"
              />
            </span>
          </label>
        )}
        {r.mode === "rune" && (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("Rune icon size ({size}px)", { size: r.icon_size ?? 20 })}
            </span>
            <span className="flex items-center gap-2">
              <input
                type="range"
                min={8}
                max={64}
                defaultValue={r.icon_size ?? 20}
                key={r.icon_size ?? 20}
                onPointerUp={(e) => {
                  const v = Number((e.target as HTMLInputElement).value);
                  if (v >= 8 && v <= 64 && v !== (r.icon_size ?? 20))
                    patch({ tile_render: { ...r, icon_size: v } });
                }}
                onKeyUp={(e) => {
                  const v = Number((e.target as HTMLInputElement).value);
                  if (v >= 8 && v <= 64 && v !== (r.icon_size ?? 20))
                    patch({ tile_render: { ...r, icon_size: v } });
                }}
                className="flex-1"
              />
              <QuantityInput
                min={8}
                max={64}
                value={r.icon_size ?? 20}
                commitOn="blur"
                onChange={(icon_size) => patch({ tile_render: { ...r, icon_size } })}
                className={`${field} w-16`}
              />
            </span>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={c.enabled}
            onChange={(e) => patch({ coins: { enabled: e.target.checked } })}
          />
          {t("Coins enabled")}
        </label>
        {c.enabled && (
          <div className="text-sm lg:col-span-2">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("Coins per completed task (by tile difficulty)")}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              {EVENT_TASK_DIFFICULTIES.map((d) => (
                <span key={d} className="flex items-center gap-1">
                  <ItemDbIcon itemId={RUNE_ITEM_IDS[d]} size={14} />
                  <QuantityInput
                    min={0}
                    value={c.per_difficulty[d] ?? c.default}
                    commitOn="blur"
                    onChange={(v) => patch({ coins: { per_difficulty: { [d]: v } } })}
                    className={`${field} w-20`}
                  />
                </span>
              ))}
            </span>
          </div>
        )}
        {(settings.style === "chutes_ladders" || hasLinks) && (
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.links.chutes_once}
                onChange={(e) => patch({ links: { chutes_once: e.target.checked } })}
              />
              {t("Each chute works once per team")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.links.ladders_once}
                onChange={(e) => patch({ links: { ladders_once: e.target.checked } })}
              />
              {t("Each ladder works once per team")}
            </label>
            <span className="text-osrs-parchment-dark/50 w-full text-xs">
              {t(
                "After that, a team landing there stays and gets that tile's own task. Open a chute or ladder on the board to give it its own rule.",
              )}
            </span>
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.mercy.enabled}
            onChange={(e) => patch({ mercy: { enabled: e.target.checked } })}
          />
          {t("Mercy rule (auto-complete stuck tasks)")}
        </label>
        {settings.mercy.enabled && (
          <label className="block text-sm">
            <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
              {t("Hours before mercy")}
            </span>
            <QuantityInput
              min={1}
              max={336}
              value={settings.mercy.base_hours}
              commitOn="blur"
              onChange={(base_hours) => patch({ mercy: { base_hours } })}
              className={`${field} w-20`}
            />
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.shop.enabled}
            onChange={(e) => patch({ shop: { enabled: e.target.checked } })}
          />
          {t("Shop enabled")}{" "}
          <span className="text-osrs-parchment-dark/50 text-xs">
            {t("(coins, power-ups & PvP — configure items under Shop)")}
          </span>
        </label>
      </div>

      {settings.shop.enabled && (
        <div className="border-osrs-bronze/20 space-y-2 rounded border p-3">
          <h4 className="text-osrs-gold text-xs font-semibold">{t("Power-up behavior")}</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Dinh's Bulwark (roadblock) — when does it break?")}
              </span>
              <select
                value={roadblock.break_on ?? "pass"}
                onChange={(e) =>
                  patch({ items: { behaviors: { roadblock: { break_on: e.target.value } } } })
                }
                className={`${field} w-full`}
              >
                <option value="pass">{t("Breaks when a team is stopped passing through it")}</option>
                <option value="land">{t("Breaks only when a team lands exactly on it")}</option>
                <option value="both">{t("Breaks on either")}</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("Turns the blocked team loses")}
              </span>
              <QuantityInput
                min={0}
                max={3}
                value={roadblock.stall_turns ?? 1}
                commitOn="blur"
                onChange={(stall_turns) =>
                  patch({ items: { behaviors: { roadblock: { stall_turns } } } })
                }
                className={`${field} w-20`}
              />
            </label>
          </div>
        </div>
      )}
    </fieldset>
  );
}

/** Per-team game-piece picker: an OSRS item id rendered as the piece. */
function GamePiecesSection({
  groupId,
  event,
}: {
  groupId: number | null;
  event: EventDetail;
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [savingTeam, setSavingTeam] = useState<number | null>(null);
  const [pieces, setPieces] = useState<Record<number, number | null>>(() =>
    Object.fromEntries((event.teams ?? []).map((team) => [team.id, team.piece_item_id ?? null])),
  );

  const setPiece = async (teamId: number, itemIdRaw: string) => {
    const itemId = itemIdRaw.trim() ? Number(itemIdRaw.trim()) : null;
    if (itemId != null && (!Number.isInteger(itemId) || itemId <= 0)) {
      setError(t("Piece must be a positive OSRS item id."));
      return;
    }
    setSavingTeam(teamId);
    setError(null);
    try {
      await updateEventTeam(groupId, event.id, teamId, { piece_item_id: itemId });
      setPieces((prev) => ({ ...prev, [teamId]: itemId }));
    } catch (err) {
      setError(getErrorMessage(err, t("Couldn't save the piece.")));
    } finally {
      setSavingTeam(null);
    }
  };

  const teams = event.teams ?? [];
  if (teams.length === 0) return null;

  return (
    <fieldset className="border-osrs-bronze/20 space-y-2 rounded border p-3">
      <legend className="text-osrs-gold px-1 text-sm font-semibold">{t("Game pieces")}</legend>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t(
          "Each team's piece is an OSRS item icon (enter an item id — e.g. 13652 for a dragon claw). Leave empty for the team's color dot.",
        )}
      </p>
      {error && <Alert variant="error">{error}</Alert>}
      <ul className="space-y-1.5">
        {teams.map((team) => (
          <li key={team.id} className="flex items-center gap-2 text-sm">
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: team.color ?? "#c8a25a" }}
            />
            <span className="w-40 truncate">{team.name}</span>
            <ItemDbIcon itemId={pieces[team.id]} size={22} />
            <input
              type="number"
              min={1}
              placeholder={t("item id")}
              defaultValue={pieces[team.id] ?? ""}
              onBlur={(e) => {
                const next = e.target.value.trim() ? Number(e.target.value.trim()) : null;
                if (next !== (pieces[team.id] ?? null)) setPiece(team.id, e.target.value);
              }}
              disabled={savingTeam === team.id}
              className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-28 rounded border px-2 py-1 text-sm outline-none"
            />
            {savingTeam === team.id && (
              <span className="text-osrs-parchment-dark/50 text-xs">{t("Saving…")}</span>
            )}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
