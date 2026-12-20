"use client";

/**
 * Loot Sweep: put the event's sets in the order the board reads in. Drag a
 * row by its handle (keyboard: focus the handle, Space, arrows, Space), or
 * use the arrow buttons; nothing is stored until Save. The order lives in each
 * set's config (`position`, see web_api/loot_sweep_order.py), so it applies to
 * the public board, the Activity and this manager alike.
 */

import { useMemo, useState, useTransition } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { EventTask } from "@droptracker/api-types";
import { reorderLootSweepSets } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/events";
import { sweepSummary } from "@/lib/loot-sweep-library";

function Row({
  task,
  index,
  count,
  onMove,
}: {
  task: EventTask;
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  const t = useT();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  });
  const summary = useMemo(() => sweepSummary(task.config), [task.config]);
  const btn =
    "text-osrs-parchment-dark/60 hover:text-osrs-gold-bright rounded px-1.5 py-0.5 text-xs disabled:opacity-25";
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`border-osrs-bronze/20 bg-osrs-brown-dark/40 flex items-center gap-2 rounded border px-2 py-1.5 text-sm ${
        isDragging ? "ring-osrs-gold/60 relative z-10 ring-1" : ""
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={t("Drag {name} to a new place", { name: task.label })}
        className="text-osrs-parchment-dark/50 hover:text-osrs-gold-bright cursor-grab touch-none px-1 active:cursor-grabbing"
      >
        ⠿
      </button>
      <span className="text-osrs-parchment-dark/40 w-6 text-right text-xs tabular-nums">{index + 1}</span>
      <span className="min-w-0 flex-1 truncate">
        {task.label}
        {summary && (
          <span className="text-osrs-parchment-dark/45 ml-2 text-xs">
            {t.plural(summary.itemCount, "{count} item", "{count} items")}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center">
        <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(index, 0)} title={t("Move to top")}>
          ⤒
        </button>
        <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(index, index - 1)} aria-label={t("Move up")}>
          ↑
        </button>
        <button
          type="button"
          className={btn}
          disabled={index === count - 1}
          onClick={() => onMove(index, index + 1)}
          aria-label={t("Move down")}
        >
          ↓
        </button>
        <button
          type="button"
          className={btn}
          disabled={index === count - 1}
          onClick={() => onMove(index, count - 1)}
          title={t("Move to bottom")}
        >
          ⤓
        </button>
      </span>
    </li>
  );
}

export function LootSweepSetOrder({
  groupId,
  eventId,
  sets,
  onSaved,
  onClose,
}: {
  groupId: number | null;
  eventId: number;
  /** The event's sets, in their current board order. */
  sets: EventTask[];
  /** The stored order (every set id). */
  onSaved: (order: number[]) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [order, setOrder] = useState<EventTask[]>(sets);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = order.some((task, i) => task.id !== sets[i]?.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = (from: number, to: number) => setOrder((prev) => arrayMove(prev, from, to));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((x) => x.id === e.active.id);
    const to = order.findIndex((x) => x.id === e.over!.id);
    if (from >= 0 && to >= 0) move(from, to);
  };
  const sortByName = () => setOrder((prev) => [...prev].sort((a, b) => a.label.localeCompare(b.label)));

  const save = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await reorderLootSweepSets(
          groupId,
          eventId,
          order.map((x) => x.id),
        );
        if (!res.ok) {
          setError(res.error);
          return;
        }
        onSaved(res.order);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the set order. Please try again.")));
      }
    });
  };

  return (
    <div className="border-osrs-bronze/25 bg-osrs-brown-dark/30 grid gap-3 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-osrs-gold text-sm font-semibold">{t("Set order")}</h4>
        <button type="button" onClick={onClose} className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm">
          {t("Close")}
        </button>
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("The board lists sets in this order, top to bottom. Drag a set by its handle, or use the arrows.")}
      </p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order.map((x) => x.id)} strategy={verticalListSortingStrategy}>
          <ol className="grid max-h-[32rem] gap-1 overflow-y-auto pr-1">
            {order.map((task, i) => (
              <Row key={task.id} task={task} index={i} count={order.length} onMove={move} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {error && <p className="text-osrs-red text-xs">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={save}
          disabled={pending || !dirty}
          className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? t("Saving…") : t("Save order")}
        </button>
        <button
          type="button"
          onClick={() => setOrder(sets)}
          disabled={pending || !dirty}
          className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright px-2 py-1.5 text-sm disabled:opacity-40"
        >
          {t("Undo changes")}
        </button>
        <button
          type="button"
          onClick={sortByName}
          disabled={pending}
          className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright ml-auto px-2 py-1.5 text-xs"
        >
          {t("Sort A–Z")}
        </button>
      </div>
    </div>
  );
}
