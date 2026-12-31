"use client";

/**
 * "Fill board" panel for the board-game designer: pick how tiers run along
 * the track, pick what goes on the tiles, see the per-tier counts, apply.
 * The rules live in lib/board-fill; the designer owns the tiles and does the
 * library top-up, so this only collects options and previews them.
 */
import { useId, useMemo, useState } from "react";
import {
  EVENT_TASK_DIFFICULTIES,
  type EventTask,
  type EventTaskDifficulty,
} from "@droptracker/api-types";
import { ItemDbIcon } from "@/components/item-db-icon";
import { QuantityInput } from "@/components/quantity-input";
import type { TileBinding } from "@/lib/board-assign";
import {
  DEFAULT_FILL,
  FILL_CONTENTS,
  FILL_PATTERNS,
  fillNeeds,
  fillTargets,
  fillableTasks,
  handPinned,
  type DealtPins,
  type FillContent,
  type FillOptions,
  type FillPattern,
} from "@/lib/board-fill";
import { TASK_DIFFICULTY_LABELS } from "@/lib/events";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

const PATTERN_LABELS: Record<FillPattern, string> = {
  random: msg("Fully random"),
  alternating: msg("Alternating"),
  rising: msg("Easy to hard"),
  mix: msg("Custom mix"),
  keep: msg("Keep current tiers"),
};

const PATTERN_HINTS: Record<FillPattern, string> = {
  random: msg("An even mix of tiers in random order."),
  alternating: msg("Easy, medium, hard, elite, repeating along the track."),
  rising: msg("Easy tiles at the start, elite tiles at the finish."),
  mix: msg("Choose how common each tier is; tiles are shuffled."),
  keep: msg("Only choose tasks. Every tile stays in the tier it has now."),
};

const CONTENT_LABELS: Record<FillContent, string> = {
  roll: msg("Draw a task on landing"),
  random: msg("Pin random tasks now"),
  list: msg("Pin tasks in list order"),
};

const CONTENT_HINTS: Record<FillContent, string> = {
  roll: msg("Each team gets its own random task from the tile's tier when it lands."),
  random: msg("Every team gets the same task on the same tile. Each task is used once before any repeats."),
  list: msg("Like random, but tasks go on in the order they appear in your task list."),
};

export function BoardFillPanel({
  tiles,
  tasks,
  dealt,
  busy,
  tierIconIds,
  onApply,
  onClose,
}: {
  tiles: readonly TileBinding[];
  tasks: EventTask[];
  /** Pins placed by the previous fill, which may be dealt again. */
  dealt: DealtPins;
  busy: boolean;
  tierIconIds: Record<EventTaskDifficulty, number>;
  onApply: (opts: FillOptions, topUp: boolean) => void;
  onClose: () => void;
}) {
  const t = useT();
  const id = useId();
  const [opts, setOpts] = useState<FillOptions>(DEFAULT_FILL);
  const [topUp, setTopUp] = useState(false);
  const set = (patch: Partial<FillOptions>) => setOpts((o) => ({ ...o, ...patch }));

  const needs = useMemo(() => fillNeeds(tiles, tasks, opts, dealt), [tiles, tasks, opts, dealt]);
  const targets = useMemo(() => fillTargets(tiles, opts, dealt).length, [tiles, opts, dealt]);
  const pool = useMemo(() => fillableTasks(tasks), [tasks]);
  const untiered = pool.filter((task) => !task.difficulty).length;
  const pinned = handPinned(tiles, dealt);
  const rest = tiles.filter((tile) => tile.taskId == null && !tile.difficulty).length;
  const short = needs.reduce((sum, n) => sum + n.short, 0);
  const pins = opts.content !== "roll";
  const tierBlind = pins && opts.pattern === "random";
  const emptyTiers = needs.filter((n) => n.bucket !== "any" && n.tiles > 0 && n.tasks === 0);
  // Keeping the tiers and rolling on landing would change nothing.
  const idle = opts.pattern === "keep" && !pins && opts.keepPinned;

  return (
    <div
      className="border-osrs-gold/30 bg-osrs-brown-dark/40 space-y-4 rounded border p-3"
      data-testid="board-fill-panel"
    >
      <div>
        <h4 className="text-osrs-gold text-sm font-semibold">{t("Fill board")}</h4>
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t(
            "Sets the difficulty and task of every tile at once. Positions, chutes and ladders stay as they are, and Undo puts it all back.",
          )}
        </p>
      </div>

      <Choices
        name={`${id}-pattern`}
        legend={t("Difficulty pattern")}
        values={FILL_PATTERNS}
        value={opts.pattern}
        labels={PATTERN_LABELS}
        onChange={(pattern) => set({ pattern })}
        hint={
          tierBlind
            ? t("Any task can land on any tile, whatever its tier.")
            : t(PATTERN_HINTS[opts.pattern])
        }
      />

      {opts.pattern === "mix" && (
        <div className="flex flex-wrap gap-3">
          {EVENT_TASK_DIFFICULTIES.map((d) => (
            <label key={d} className="block text-sm">
              <span className="text-osrs-parchment-dark/70 mb-1 block text-xs">
                {t("{tier} share", { tier: t(TASK_DIFFICULTY_LABELS[d]) })}
              </span>
              <QuantityInput
                min={0}
                max={100}
                value={opts.weights[d]}
                emptyAs={0}
                onChange={(n) => set({ weights: { ...opts.weights, [d]: n } })}
                className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-20 rounded border px-2 py-1.5 text-sm outline-none"
              />
            </label>
          ))}
        </div>
      )}

      <Choices
        name={`${id}-content`}
        legend={t("What goes on the tiles")}
        values={FILL_CONTENTS}
        value={opts.content}
        labels={CONTENT_LABELS}
        onChange={(content) => set({ content })}
        hint={t(CONTENT_HINTS[opts.content])}
      />

      {(pinned > 0 || rest > 0) && (
        <div className="space-y-1.5 text-sm">
          {pinned > 0 && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={opts.keepPinned}
                onChange={(e) => set({ keepPinned: e.target.checked })}
              />
              {t("Keep tasks already pinned to tiles ({count})", { count: pinned })}
            </label>
          )}
          {rest > 0 && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={opts.keepRest}
                onChange={(e) => set({ keepRest: e.target.checked })}
              />
              {t("Leave rest tiles empty ({count})", { count: rest })}
            </label>
          )}
        </div>
      )}

      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {needs.map((n) => (
          <li
            key={n.bucket}
            className={`bg-black/20 rounded border px-2.5 py-2 text-xs ${
              n.short > 0 || (n.tiles > 0 && n.tasks === 0)
                ? "border-osrs-gold/60"
                : "border-osrs-bronze/25"
            }`}
          >
            <span className="text-osrs-parchment flex items-center gap-1.5 text-sm font-medium">
              {n.bucket !== "any" && <ItemDbIcon itemId={tierIconIds[n.bucket]} size={16} />}
              {n.bucket === "any" ? t("Any tier") : t(TASK_DIFFICULTY_LABELS[n.bucket])}
            </span>
            <span className="text-osrs-parchment-dark/70 block tabular-nums">
              {t.plural(n.tiles, "{count} tile", "{count} tiles")}
              {" · "}
              {t.plural(n.tasks, "{count} task", "{count} tasks")}
            </span>
          </li>
        ))}
      </ul>

      {short > 0 && (
        <div className="space-y-1.5 text-sm">
          <p className="text-osrs-gold text-xs">
            {t.plural(
              short,
              "{count} more task is needed to fill every tile without repeats.",
              "{count} more tasks are needed to fill every tile without repeats.",
            )}
          </p>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={topUp} onChange={(e) => setTopUp(e.target.checked)} />
            {t("Add the missing tasks from the library first")}
          </label>
        </div>
      )}
      {emptyTiers.length > 0 && !(topUp && short > 0) && (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t(
            "Tiles in a tier with no tasks draw from all your tasks when a team lands. Tiers without tasks: {tiers}.",
            {
              tiers: emptyTiers
                .map((n) => t(TASK_DIFFICULTY_LABELS[n.bucket as EventTaskDifficulty]))
                .join(", "),
            },
          )}
        </p>
      )}
      {untiered > 0 && !tierBlind && (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t.plural(
            untiered,
            "{count} task has no difficulty, so it won't be placed by tier. Set one in the Tasks tab.",
            "{count} tasks have no difficulty, so they won't be placed by tier. Set one in the Tasks tab.",
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onApply(opts, topUp && short > 0)}
          disabled={busy || targets === 0 || idle}
          className="bg-osrs-gold text-osrs-brown-dark hover:bg-osrs-gold/90 rounded px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? t("Filling…") : t.plural(targets, "Fill {count} tile", "Fill {count} tiles")}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="text-osrs-parchment-dark/70 hover:text-osrs-gold text-xs disabled:opacity-50"
        >
          {t("Close")}
        </button>
        {dealt.size > 0 && (
          <span className="text-osrs-parchment-dark/50 text-xs">
            {t("Not happy with it? Fill again for a new draw.")}
          </span>
        )}
      </div>
    </div>
  );
}

/** A radio group drawn as chips, with the chosen option's hint below. */
function Choices<V extends string>({
  name,
  legend,
  values,
  value,
  labels,
  onChange,
  hint,
}: {
  name: string;
  legend: string;
  values: readonly V[];
  value: V;
  labels: Record<V, string>;
  onChange: (v: V) => void;
  hint: string;
}) {
  const t = useT();
  return (
    <fieldset>
      <legend className="text-osrs-parchment-dark/70 mb-1.5 text-xs">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <label
            key={v}
            className={`focus-within:ring-osrs-gold/60 cursor-pointer rounded border px-3 py-1.5 text-sm focus-within:ring-2 ${
              v === value
                ? "border-osrs-gold bg-osrs-gold/10 text-osrs-gold"
                : "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:border-osrs-gold"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={v}
              checked={v === value}
              onChange={() => onChange(v)}
              className="sr-only"
            />
            {t(labels[v])}
          </label>
        ))}
      </div>
      <p className="text-osrs-parchment-dark/60 mt-1.5 text-xs">{hint}</p>
    </fieldset>
  );
}
