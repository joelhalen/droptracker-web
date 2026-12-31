"use client";

/**
 * The board designer's List view (suggestion #200): every tile as a row, so a
 * numbered board can be filled in order without clicking into each tile on
 * the canvas. Edits go through the designer's own tile patch (undo + autosave
 * included); anything the row can't show opens the full tile editor.
 */
import { useMemo, useState } from "react";
import type { EventTask, EventTaskDifficulty } from "@droptracker/api-types";
import { EVENT_TASK_DIFFICULTIES } from "@droptracker/api-types";
import { TASK_DIFFICULTY_LABELS } from "@/lib/events";
import { boardTileTags } from "@/lib/board-tasks";
import { EventTaskCombobox } from "@/components/event-task-search";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

export type TileListRow = {
  label: string;
  difficulty: EventTaskDifficulty | null;
  taskId: number | null;
  tileKind: "start" | "normal" | "required" | "finish";
  jumpTo: number | null;
};

const KIND_LABELS: Record<TileListRow["tileKind"], string> = {
  start: msg("Start"),
  normal: "",
  required: msg("Required stop"),
  finish: msg("Finish"),
};

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1.5 text-sm outline-none disabled:opacity-50";

export function BoardTileList({
  tiles,
  tasks,
  editable,
  onChange,
  onOpen,
}: {
  tiles: TileListRow[];
  tasks: EventTask[];
  editable: boolean;
  onChange: (idx: number, patch: Partial<TileListRow>) => void;
  /** Open the full tile editor for this tile (links, kind, points). */
  onOpen: (idx: number) => void;
}) {
  const t = useT();
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  // Which tiles already pin each task, so a duplicate pin is visible in the
  // picker ("#12" next to a task that sits on tile 12).
  const tags = useMemo(
    () => boardTileTags(tasks, tiles.map((tile, idx) => ({ idx, task_id: tile.taskId }))),
    [tasks, tiles],
  );
  const tierOf = useMemo(() => new Map(tasks.map((task) => [task.id, task.difficulty])), [tasks]);
  const assigned = tiles.filter((tile) => tile.taskId != null || tile.difficulty).length;
  const unplaced = tasks.filter((task) => !tags.has(task.id)).length;
  const rows = tiles
    .map((tile, idx) => ({ tile, idx }))
    .filter(({ tile }) => !onlyEmpty || (tile.taskId == null && !tile.difficulty));

  return (
    <div className="space-y-2">
      <div className="text-osrs-parchment-dark/70 flex flex-wrap items-center gap-3 text-xs">
        <span>
          {t("{assigned} of {total} tiles have a task", { assigned, total: tiles.length })}
          {unplaced > 0 && ` · ${t.plural(unplaced, "{count} task not on any tile yet", "{count} tasks not on any tile yet")}`}
        </span>
        <label className="ml-auto flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={onlyEmpty}
            onChange={(e) => setOnlyEmpty(e.target.checked)}
          />
          {t("Only tiles without a task")}
        </label>
      </div>

      <div className="text-osrs-parchment-dark/50 hidden grid-cols-[3.5rem_minmax(0,1fr)_9rem_minmax(0,12rem)_4rem] gap-2 px-1 text-[11px] uppercase sm:grid">
        <span>{t("Tile")}</span>
        <span>{t("Pinned task")}</span>
        <span>{t("Or roll a tier")}</span>
        <span>{t("Label")}</span>
        <span />
      </div>
      <ul className="divide-osrs-bronze/20 divide-y">
        {rows.map(({ tile, idx }) => (
          <li
            key={idx}
            className="grid grid-cols-1 gap-2 py-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_9rem_minmax(0,12rem)_4rem] sm:items-center"
          >
            <span className="text-sm">
              <span className="text-osrs-gold font-semibold">#{idx}</span>
              {KIND_LABELS[tile.tileKind] && (
                <span className="text-osrs-parchment-dark/60 block text-[11px]">
                  {t(KIND_LABELS[tile.tileKind])}
                </span>
              )}
              {tile.jumpTo != null && (
                <span className="text-osrs-parchment-dark/60 block text-[11px]">
                  {tile.jumpTo > idx
                    ? t("Ladder to #{tile}", { tile: tile.jumpTo })
                    : t("Chute to #{tile}", { tile: tile.jumpTo })}
                </span>
              )}
            </span>
            <EventTaskCombobox
              tasks={tasks}
              value={tile.taskId}
              disabled={!editable}
              tags={tags}
              onChange={(taskId) =>
                onChange(idx, taskId != null ? { taskId, difficulty: null } : { taskId: null })
              }
              placeholder={t("Find a task")}
              clearLabel={t("Unpin")}
            />
            <select
              value={tile.taskId != null ? "" : (tile.difficulty ?? "")}
              disabled={!editable}
              onChange={(e) =>
                onChange(idx, {
                  difficulty: (e.target.value || null) as EventTaskDifficulty | null,
                  taskId: null,
                })
              }
              aria-label={t("Tile {idx} difficulty", { idx })}
              className={field}
            >
              <option value="">
                {tile.taskId == null
                  ? t("Rest tile")
                  : tierOf.get(tile.taskId)
                    ? t("Pinned ({tier})", { tier: t(TASK_DIFFICULTY_LABELS[tierOf.get(tile.taskId)!]) })
                    : t("Pinned")}
              </option>
              {EVENT_TASK_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {t(TASK_DIFFICULTY_LABELS[d])}
                </option>
              ))}
            </select>
            <input
              value={tile.label}
              disabled={!editable}
              onChange={(e) => onChange(idx, { label: e.target.value })}
              placeholder={t("Label (optional)")}
              maxLength={255}
              aria-label={t("Tile {idx} label", { idx })}
              className={field}
            />
            <button
              type="button"
              onClick={() => onOpen(idx)}
              className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-xs"
              title={t("Open this tile on the board for links, tile type and points")}
            >
              {t("Open")}
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && (
        <p className="text-osrs-parchment-dark/60 text-sm">
          {tiles.length ? t("Every tile has a task.") : t("No tiles yet. Generate a board or add tiles first.")}
        </p>
      )}
    </div>
  );
}
