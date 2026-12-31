"use client";

/**
 * Live board-game view (web44a): the board image with tile overlay + team
 * pieces, and a per-team side panel (piece, tile, coins, current task with a
 * progress bar, and the Roll button when the team is awaiting its roll).
 *
 * Realtime: listens on the event's SSE scope and refetches the board on
 * board_roll / completion frames (the board payload is small; a refetch is
 * simpler and safer than patching state client-side).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type {
  BoardDetail,
  BoardPosition,
  BoardRollResult,
  BoardShopState,
  BoardStandingsPosition,
  BoardTile,
  EventDetail,
  RealtimeEvent,
} from "@droptracker/api-types";
import {
  buyBoardItem,
  fetchBoardShop,
  fetchPublicEventBoard,
  resolveBoardChoice,
  rollBoardAsMember,
  useBoardItem,
} from "@/app/(site)/(public)/events/[id]/actions";
import { RUNE_ITEM_IDS } from "@/components/event-board-designer";

/** Options accepted by the "use an item" transport (numeric + targeted effects). */
export type UseBoardItemOpts = {
  teamId?: number;
  targetTeamId?: number;
  targetTileIdx?: number;
  value?: number;
};

/**
 * The board view's data transport. Defaults to the site's cookie-backed server
 * actions; the Discord Activity injects bearer-token twins so the same
 * component renders identically inside the iframe (rule #1: browser → BFF).
 */
export type BoardActions = {
  fetchBoard: (eventId: number) => Promise<BoardDetail>;
  roll: (eventId: number, teamId?: number) => Promise<BoardRollResult>;
  fetchShop: (eventId: number, teamId?: number) => Promise<BoardShopState>;
  buy: (
    eventId: number,
    shopItemId: number,
    teamId?: number,
  ) => Promise<{ team_id: number; inventory_id: number; coins: number }>;
  use: (
    eventId: number,
    inventoryId: number,
    opts: UseBoardItemOpts,
  ) => Promise<Record<string, unknown>>;
  resolveChoice: (eventId: number, choiceIndex: number) => Promise<Record<string, unknown>>;
};

/** The player guide behind the board's "How to play" link. */
const HOW_TO_PLAY_URL = "https://www.droptracker.io/docs/events-board";

/** Site default: the cookie-session server actions. */
const SITE_BOARD_ACTIONS: BoardActions = {
  fetchBoard: fetchPublicEventBoard,
  roll: rollBoardAsMember,
  fetchShop: fetchBoardShop,
  buy: buyBoardItem,
  use: useBoardItem,
  resolveChoice: resolveBoardChoice,
};

/** The elemental rune name + the difficulty tier it stands for (mirrors the
 * board designer's air→easy … fire→elite convention). */
const RUNE_ELEMENT: Record<string, string> = {
  air: "Air",
  water: "Water",
  earth: "Earth",
  fire: "Fire",
};
const RUNE_TIER: Record<string, string> = {
  air: msg("easy"),
  water: msg("medium"),
  earth: msg("hard"),
  fire: msg("elite"),
};

/** Shop item families (the API's `item_type` enum), as shown on the cards. */
const ITEM_TYPE_LABELS: Record<string, string> = {
  movement: msg("movement"),
  offensive: msg("offensive"),
  defensive: msg("defensive"),
  economy: msg("economy"),
  utility: msg("utility"),
};

/** Effects whose USE targets a rival team (reuse the team picker). */
const TEAM_TARGET_EFFECTS = new Set([
  "steal_item",
  "reroll_opponent_task",
  "knockback",
  "freeze_opponent",
]);
/** Tailwind placement for each standings-banner corner. */
const STANDINGS_CORNER: Record<Exclude<BoardStandingsPosition, "hidden">, string> = {
  "bottom-right": "bottom-2 right-2",
  "bottom-left": "bottom-2 left-2",
  "top-right": "top-2 right-2",
  "top-left": "top-2 left-2",
};

/** Effects whose USE takes a numeric value (choose_roll — pick your move). */
const VALUE_EFFECTS = new Set(["choose_roll"]);

/** Last-resort descriptions per effect key, for a backend that predates
 * `effect_summary`. The server's summary is preferred everywhere because it is
 * generated from the event's RESOLVED behavior — these are generic, so a
 * board that tuned "freeze" to 3 turns would be mis-described by this table. */
const EFFECT_DESCRIPTIONS: Record<string, string> = {
  extra_dice: msg("Adds an extra die to your next roll."),
  reroll_move: msg("Reroll your last dice roll and move again."),
  choose_roll: msg("Choose exactly how many tiles to advance on your next move."),
  ward: msg("Shields your team from the next offensive item aimed at you."),
  cleanse: msg("Clears a freeze or debuff currently on your team."),
  coin_toll: msg("Charges rivals a coin toll when they pass your piece."),
  reroll_task: msg("Swap your current task for a fresh one of the same tier."),
  boost_coins: msg("Boosts the coins you earn from your next completed task."),
  skip_task: msg("Instantly completes your current task."),
  choose_task: msg("Draw several candidate tasks, then pick which one to attempt."),
  steal_item: msg("Steal a random power-up from a rival team."),
  reroll_opponent_task: msg("Force a rival team to reroll their current task."),
  knockback: msg("Knock a rival team back several tiles."),
  freeze_opponent: msg("Freeze a rival so their next roll doesn't move them."),
  roadblock: msg("Drop a roadblock on a tile to stall whoever hits it."),
  advance: msg("Teleport forward without completing a task."),
  shield: msg("Absorbs the next offensive item aimed at you."),
};

/** What the player picks when using an item (mirrors the backend's TARGETING). */
const TARGETING_LABELS: Record<string, string> = {
  self: msg("your team"),
  team: msg("aim at a rival"),
  tile: msg("place on a tile"),
  value: msg("pick a number"),
};

/** The best available explanation for an item: the server's event-accurate
 * summary, then the catalog prose, then the static fallback table. */
function effectText(
  item: {
    effect: string;
    effect_summary?: string | null;
    description?: string | null;
  },
  t: Translator,
): string | undefined {
  const fallback = EFFECT_DESCRIPTIONS[item.effect];
  return item.effect_summary || item.description || (fallback ? t(fallback) : undefined);
}
import { getErrorMessage } from "@/lib/errors";
import { msg, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";
import { teamColorMap } from "@/lib/events";
import { linkWorksOnce } from "@/lib/board-links";
import { useEventStream } from "@/lib/use-event-stream";
import { LiveStatusBadge } from "@/components/live-status-badge";
import { Alert, Button } from "@/components/ui";
import { ItemDbIcon } from "@/components/item-db-icon";
import { QuantityInput } from "@/components/quantity-input";
import { HoverCard } from "@/components/hover-card";
import { TaskDetailSheet, useCoarsePointer } from "@/components/task-detail";
import { BoardLinksOverlay } from "@/components/board-links-overlay";

export function EventBoardView({
  event,
  initialBoard,
  viewerTeamId,
  leadership,
  viewerRole,
  actions = SITE_BOARD_ACTIONS,
  openLink,
}: {
  event: EventDetail;
  initialBoard: BoardDetail;
  viewerTeamId: number | null;
  /** Team-leadership knobs (web48a); when enabled, plain members can't roll
   * or shop — their team's leader acts for them. */
  leadership?: { enabled: boolean; co_leaders: boolean; selection: string } | null;
  /** The viewer's leadership role on their team, if any. */
  viewerRole?: "leader" | "co_leader" | null;
  /** Data transport — defaults to the site server actions; the Activity passes
   * bearer-token BFF fetchers so the same component works inside the iframe. */
  actions?: BoardActions;
  /** Discord Activity: opens outbound links through the SDK — a
   * `target="_blank"` link does nothing inside the iframe. Site: unset. */
  openLink?: (url: string) => void;
}) {
  const t = useT();
  const [board, setBoard] = useState<BoardDetail>(initialBoard);
  const [error, setError] = useState<string | null>(null);
  const [rolling, startRoll] = useTransition();
  const [lastDice, setLastDice] = useState<number[] | null>(null);
  // Touch: tapping a tile opens a bottom sheet with its detail card.
  const [sheetTileIdx, setSheetTileIdx] = useState<number | null>(null);
  const coarse = useCoarsePointer();

  const refetch = useCallback(() => {
    actions
      .fetchBoard(event.id)
      .then(setBoard)
      .catch(() => {});
  }, [actions, event.id]);

  // Audit P0-13: board assembly is a heavy uncached read, and busy events
  // emit frame bursts (every teammate's drop). Coalesce refetches through a
  // trailing-edge debounce so N frames in a burst cost one fetch, and skip
  // `progress` frames entirely — partial progress can't move pieces, and it
  // is by far the highest-frequency kind (200 viewers × a few frames/sec
  // used to self-inflict a read storm on the popular events).
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleRefetch = useCallback(() => {
    if (refetchTimer.current) return; // a fetch is already scheduled
    refetchTimer.current = setTimeout(() => {
      refetchTimer.current = null;
      refetch();
    }, 600);
  }, [refetch]);
  useEffect(
    () => () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    },
    [],
  );

  const onFrame = useCallback(
    (frame: RealtimeEvent) => {
      if (frame.type !== "event_update") return;
      const kind = (frame.data as { kind?: string }).kind;
      if (
        kind === "board_roll" ||
        kind === "board_task_complete" ||
        kind === "board_item_used" ||
        kind === "board_blocked" ||
        kind === "completion"
      ) {
        scheduleRefetch();
      }
    },
    [scheduleRefetch],
  );
  const { state: streamState } = useEventStream([`event:${event.id}`], onFrame);

  const colors = useMemo(() => teamColorMap(event.teams ?? []), [event.teams]);
  const render = board.settings.tile_render;
  const iconSize = render.icon_size ?? 20;
  const standingsPosition = render.standings_position ?? "bottom-right";
  // The totals a choose_roll (Wizard's Mind Bomb) may pick, mirroring the
  // server's range in boardgame_shop._use_choose_roll. A fixed_step board —
  // which is also what a 1-sided die normalizes to — has exactly one.
  const fixedStep = Math.max(1, board.settings.movement.fixed_step);
  const [diceMin, diceMax] =
    board.settings.movement.mode === "fixed_step"
      ? [fixedStep, fixedStep]
      : [
          board.settings.movement.dice_count,
          board.settings.movement.dice_count * board.settings.movement.dice_sides,
        ];
  // The viewer's own team position — drives the pending task-choice picker.
  const myPosition =
    viewerTeamId != null
      ? (board.positions.find((p) => p.team_id === viewerTeamId) ?? null)
      : null;
  const aspect =
    board.bg_width && board.bg_height ? board.bg_width / board.bg_height : 16 / 10;

  // Live standings for the bottom-right banner: leading team first (furthest
  // along the track, coins break ties). Same ordering as the panel below.
  const standings = useMemo(
    () => [...board.positions].sort((a, b) => b.tile_idx - a.tile_idx || b.coins - a.coins),
    [board.positions],
  );

  // Pieces stacked per tile so co-located teams fan out.
  const byTile = useMemo(() => {
    const m = new Map<number, BoardPosition[]>();
    for (const p of board.positions) {
      const list = m.get(p.tile_idx) ?? [];
      list.push(p);
      m.set(p.tile_idx, list);
    }
    return m;
  }, [board.positions]);

  const tileAt = useMemo(() => new Map(board.tiles.map((bt) => [bt.idx, bt])), [board.tiles]);

  // Placed tile-bound effects (roadblocks/bulwarks) grouped by their tile so a
  // tile's detail card can note obstacles sitting on it.
  const effectsByTile = useMemo(() => {
    const m = new Map<number, BoardDetail["effects"]>();
    for (const eff of board.effects ?? []) {
      const list = m.get(eff.target_tile_idx) ?? [];
      list.push(eff);
      m.set(eff.target_tile_idx, list);
    }
    return m;
  }, [board.effects]);

  /** Who a tile's chute or ladder no longer moves, when it works once per
   * team. Finished events predating the rule would be described wrongly. */
  const linkUse = (tile: BoardTile): string[] | null =>
    tile.jump_to != null &&
    event.status !== "past" &&
    linkWorksOnce(
      { idx: tile.idx, jumpTo: tile.jump_to, jumpOnce: tile.jump_once },
      board.settings.links,
    )
      ? board.positions.filter((p) => p.used_links.includes(tile.idx)).map((p) => p.team_name)
      : null;

  const [rollNote, setRollNote] = useState<string | null>(null);
  const doRoll = (teamId: number) => {
    setError(null);
    setRollNote(null);
    startRoll(async () => {
      try {
        const res = await actions.roll(event.id, teamId);
        setLastDice(res.dice);
        const notes: string[] = [];
        if (res.frozen) notes.push(`❄️ ${t("Frozen — the piece didn't move!")}`);
        if (res.roadblock)
          notes.push(
            `🚧 ${t("Stopped short by a roadblock on tile {tile}!", { tile: res.roadblock.tile_idx })}`,
          );
        if (res.required_stop)
          notes.push(
            `⛔ ${t("Stopped at required tile {tile} — complete it to move on.", {
              tile: res.required_stop.tile_idx,
            })}`,
          );
        if (res.jump)
          notes.push(
            res.jump.kind === "ladder"
              ? `🪜 ${t("Ladder!")} ${res.jump.from} → ${res.jump.to}`
              : `🕳️ ${t("Chute!")} ${res.jump.from} → ${res.jump.to}`,
          );
        if (res.spent_link)
          notes.push(
            res.spent_link.kind === "ladder"
              ? `🪜 ${t("Your team already used this ladder, so the piece stays on tile {tile}.", { tile: res.spent_link.from })}`
              : `🕳️ ${t("Your team already used this chute, so the piece stays on tile {tile}.", { tile: res.spent_link.from })}`,
          );
        if (res.overshoot)
          notes.push(
            res.overshoot.mode === "stay"
              ? `↩️ ${t("Overshot the finish — the move is lost, roll again.")}`
              : `↩️ ${t("Overshot the finish and bounced back to tile {tile}.", {
                  tile: res.overshoot.to,
                })}`,
          );
        if (res.finish_task) notes.push(`🏁 ${t("On the finish tile — complete its task to win!")}`);
        setRollNote(notes.length ? notes.join("  ") : null);
        refetch();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't roll.")));
      }
    });
  };

  const manual = board.settings.movement.trigger === "manual";
  const rollerRule = board.settings.movement.manual_roller;

  // web48a: with team leadership on, only the team's leader/co-leader (or an
  // event admin — `event.can_manage`) may roll and shop for the team.
  const leaderGated =
    (leadership?.enabled ?? false) && event.can_manage !== true && viewerRole == null;
  const coLeaders = leadership?.co_leaders ?? false;

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}

      <div className="flex items-center justify-between gap-2">
        <p className="text-osrs-parchment-dark/60 text-[11px]">
          {board.settings.style === "chutes_ladders"
            ? t(
                "Complete your task → roll → move. Ladders lift you, chutes drop you. First to the finish wins.",
              )
            : t("Complete your task → earn coins → roll → move. First to the finish wins.")}
        </p>
        <LiveStatusBadge state={streamState} />
        {openLink ? (
          <button
            type="button"
            onClick={() => openLink(HOW_TO_PLAY_URL)}
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold shrink-0 text-[11px] underline"
          >
            {t("How to play ↗")}
          </button>
        ) : (
          <a
            href={HOW_TO_PLAY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-osrs-parchment-dark/70 hover:text-osrs-gold shrink-0 text-[11px] underline"
          >
            {t("How to play ↗")}
          </a>
        )}
      </div>

      <div
        className="border-osrs-bronze/30 relative w-full overflow-hidden rounded border bg-black/30"
        style={{ aspectRatio: `${aspect}` }}
      >
        {board.background_url && (
          <img
            src={board.background_url}
            alt={t("{name} board", { name: event.name })}
            className="pointer-events-none absolute inset-0 h-full w-full object-fill"
            draggable={false}
          />
        )}

        {/* Chute / ladder arrows (2026-09) — under the tiles and pieces. */}
        <BoardLinksOverlay
          tiles={board.tiles}
          width={board.bg_width ?? 1600}
          height={board.bg_height ?? 1000}
        />

        {/* Tiles */}
        {board.tiles.map((bt) => {
          const isEndpoint = bt.tile_kind === "start" || bt.tile_kind === "finish";
          const isRequired = bt.tile_kind === "required";
          // Required stops stay visible even when the art draws the tiles —
          // a checkpoint nobody can see is a trap, not a rule.
          // Every other tile draws nothing over the art but keeps an
          // invisible hit target, so hover/tap still shows what it asks for.
          const hiddenTile = render.mode === "invisible" && !isEndpoint && !isRequired;
          // The rune-icon tiles grow with the configured icon size; every
          // other tile keeps the fixed 28px circle.
          const showsRune = render.mode === "rune" && !!bt.difficulty;
          const dim = showsRune ? iconSize + 12 : hiddenTile ? 36 : 28;
          // Positioning lives on the interactive anchor; the visual circle
          // fills it. `z-10` keeps the hit target above the background image.
          const anchorStyle: React.CSSProperties = {
            position: "absolute",
            left: `${bt.x * 100}%`,
            top: `${bt.y * 100}%`,
            width: dim,
            height: dim,
          };
          const circleStyle: React.CSSProperties = {};
          if (render.mode === "outline" || isEndpoint) {
            circleStyle.border = `${render.outline_width}px solid ${
              isEndpoint ? "#ffd700" : render.outline_color
            }`;
          }
          if (isRequired) {
            circleStyle.border = `${Math.max(2, render.outline_width)}px solid #e05c4d`;
            circleStyle.boxShadow = "0 0 0 2px rgba(0,0,0,0.5)";
          }
          const circle = hiddenTile ? (
            <div className="size-full cursor-pointer rounded-full" />
          ) : (
            <div
              className="flex size-full cursor-pointer items-center justify-center rounded-full bg-black/35 text-[9px] text-white/90"
              style={circleStyle}
            >
              {render.mode === "rune" && bt.difficulty ? (
                <ItemDbIcon itemId={RUNE_ITEM_IDS[bt.difficulty]} size={iconSize} />
              ) : (
                <span>
                  {bt.tile_kind === "start" ? "S" : bt.tile_kind === "finish" ? "F" : bt.idx}
                </span>
              )}
            </div>
          );
          const card = (
            <TileCard
              tile={bt}
              teamsHere={byTile.get(bt.idx) ?? []}
              effectsHere={effectsByTile.get(bt.idx) ?? []}
              finishIdx={board.finish_idx ?? null}
              colors={colors}
              linkUse={linkUse(bt)}
            />
          );
          // Touch: tap opens a bottom sheet. Pointer: in-place hover card.
          if (coarse) {
            return (
              <button
                key={bt.idx}
                type="button"
                className="z-10 -translate-x-1/2 -translate-y-1/2"
                style={anchorStyle}
                onClick={() => setSheetTileIdx(bt.idx)}
                aria-label={bt.label ?? t("Tile {tile}", { tile: bt.idx })}
              >
                {circle}
              </button>
            );
          }
          return (
            <HoverCard
              key={bt.idx}
              className="z-10 -translate-x-1/2 -translate-y-1/2"
              style={anchorStyle}
              width={280}
              content={card}
            >
              {circle}
            </HoverCard>
          );
        })}

        {/* Placed tile effects (web49a): roadblocks/bulwarks shown to
            everyone so the board reflects live obstacles. */}
        {(board.effects ?? []).map((eff) => {
          const tile = tileAt.get(eff.target_tile_idx);
          if (!tile) return null;
          const placedBy = board.positions.find(
            (p) => p.team_id === eff.placed_by_team_id,
          )?.team_name;
          return (
            <div
              key={`eff-${eff.id}`}
              className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${tile.x * 100}%`,
                top: `calc(${tile.y * 100}% + 15px)`,
              }}
              title={`${eff.name ?? t("Roadblock")}${
                placedBy ? ` — ${t("placed by {team}", { team: placedBy })}` : ""
              }`}
            >
              <div className="flex items-center justify-center rounded-full border-2 border-red-500/80 bg-black/70 p-0.5 shadow">
                {eff.icon_item_id ? (
                  <ItemDbIcon itemId={eff.icon_item_id} size={18} />
                ) : (
                  <span className="text-xs leading-none">⛔</span>
                )}
              </div>
            </div>
          );
        })}

        {/* Team pieces */}
        {[...byTile.entries()].map(([tileIdx, positions]) => {
          const tile = tileAt.get(tileIdx);
          if (!tile) return null;
          return positions.map((p, i) => (
            <div
              key={p.team_id}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2 transition-all duration-700"
              style={{
                left: `calc(${tile.x * 100}% + ${(i - (positions.length - 1) / 2) * 14}px)`,
                top: `calc(${tile.y * 100}% - 16px)`,
              }}
              title={`${p.team_name} — ${t("tile {tile}", { tile: p.tile_idx })}`}
            >
              {p.piece_item_id ? (
                <ItemDbIcon itemId={p.piece_item_id} size={26} />
              ) : (
                <span
                  className="block size-4 rounded-full border border-black/60 shadow"
                  style={{ backgroundColor: p.color ?? colors.get(p.team_id) ?? "#c8a25a" }}
                />
              )}
            </div>
          ));
        })}

        {/* Live standings banner — parchment scroll styled to match the
            server-side title scroll baked into the Discord board export.
            Hidden on the smallest screens; the standings grid below covers
            those. The board's settings pick the corner, or hide it where
            it would cover the art. */}
        {standings.length > 0 && standingsPosition !== "hidden" && (
          <div
            className={`absolute ${STANDINGS_CORNER[standingsPosition]} z-30 hidden w-[200px] max-w-[45%] overflow-hidden rounded-sm sm:block`}
            style={{
              background: "linear-gradient(180deg, #efe0bd 0%, #d8c194 100%)",
              border: "1px solid #7c6132",
              boxShadow: "0 2px 10px rgba(0,0,0,0.45)",
              fontFamily: "Georgia, 'Palatino Linotype', 'Times New Roman', serif",
              color: "#3a2c14",
              opacity: 0.96,
            }}
          >
            {/* Roller bars */}
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0"
              style={{ width: 6, background: "#b8965a", borderRight: "1px solid #7c6132" }}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0"
              style={{ width: 6, background: "#b8965a", borderLeft: "1px solid #7c6132" }}
            />
            <div className="px-3 py-1.5">
              <div
                className="text-center text-xs font-bold uppercase"
                style={{ letterSpacing: "0.09em" }}
              >
                {t("Standings")}
              </div>
              <ol className="mt-1 space-y-0.5 overflow-y-auto pr-0.5" style={{ maxHeight: 168 }}>
                {standings.map((p, i) => (
                  <li
                    key={p.team_id}
                    className="flex items-center gap-1.5 text-[11px] leading-tight"
                    title={`${p.team_name} — ${
                      p.status === "finished" ? t("finished") : t("tile {tile}", { tile: p.tile_idx })
                    }`}
                  >
                    <span className="w-3.5 shrink-0 text-right font-bold tabular-nums">
                      {i + 1}
                    </span>
                    {p.piece_item_id ? (
                      <ItemDbIcon itemId={p.piece_item_id} size={14} />
                    ) : p.piece_icon_url ? (
                      <img
                        src={p.piece_icon_url}
                        alt=""
                        width={14}
                        height={14}
                        className="inline-block shrink-0 object-contain"
                      />
                    ) : (
                      <span
                        className="inline-block size-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: p.color ?? colors.get(p.team_id) ?? "#c8a25a",
                        }}
                      />
                    )}
                    <span className="flex-1 truncate">{p.team_name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {p.status === "finished"
                        ? "🏁"
                        : `#${p.tile_idx}${board.finish_idx != null ? `/${board.finish_idx}` : ""}`}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>

      {lastDice && (
        <p className="text-osrs-gold text-sm">
          🎲{" "}
          {lastDice.length > 1
            ? t("Rolled {dice} = {total}!", {
                dice: lastDice.join(" + "),
                total: lastDice.reduce((a, b) => a + b, 0),
              })
            : t("Rolled {dice}!", { dice: lastDice.join(" + ") })}
          {rollNote && <span className="text-osrs-parchment-dark/80 ml-2">{rollNote}</span>}
        </p>
      )}

      {/* Team panel */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[...board.positions]
          .sort((a, b) => b.tile_idx - a.tile_idx || b.coins - a.coins)
          .map((p) => {
            const mine = viewerTeamId === p.team_id;
            // The roll button's slot: everything but the leadership gate.
            const couldRoll =
              event.status === "active" &&
              manual &&
              p.status === "awaiting_roll" &&
              mine &&
              (rollerRule === "team" || rollerRule === "either");
            const canRoll = couldRoll && !leaderGated;
            return (
              <div
                key={p.team_id}
                className={`border-osrs-bronze/25 rounded border p-3 ${
                  mine ? "bg-osrs-brown-dark/50" : "bg-osrs-brown-dark/25"
                }`}
              >
                <div className="flex items-center gap-2">
                  {p.piece_item_id ? (
                    <ItemDbIcon itemId={p.piece_item_id} size={20} />
                  ) : (
                    <span
                      className="size-2.5 rounded-full"
                      style={{ backgroundColor: p.color ?? colors.get(p.team_id) ?? "#c8a25a" }}
                    />
                  )}
                  <span className="text-osrs-parchment truncate text-sm font-medium">
                    {p.team_name}
                  </span>
                  <span className="text-osrs-parchment-dark/60 ml-auto text-xs">
                    {t("Tile {tile}", { tile: p.tile_idx })}
                    {board.finish_idx != null ? ` / ${board.finish_idx}` : ""} · 🪙 {p.coins}
                  </span>
                </div>

                {p.status === "finished" ? (
                  <p className="text-osrs-gold mt-2 text-sm font-semibold">
                    🏆 {t("Crossed the finish line!")}
                  </p>
                ) : p.current_task ? (
                  <div className="mt-2">
                    <p className="text-osrs-parchment-dark/80 flex items-center gap-1.5 text-xs">
                      {p.current_task.difficulty && (
                        <ItemDbIcon
                          itemId={
                            RUNE_ITEM_IDS[
                              p.current_task.difficulty as keyof typeof RUNE_ITEM_IDS
                            ] ?? null
                          }
                          size={13}
                        />
                      )}
                      {p.current_task.label}
                    </p>
                    <div className="bg-osrs-brown-dark/60 mt-1 h-1.5 w-full overflow-hidden rounded">
                      <div
                        className="h-full rounded transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            (p.current_task.progress / Math.max(1, p.current_task.target)) * 100,
                          )}%`,
                          backgroundColor: p.color ?? colors.get(p.team_id) ?? "#c8a25a",
                        }}
                      />
                    </div>
                    <p className="text-osrs-parchment-dark/50 mt-0.5 text-[11px]">
                      {p.current_task.progress} / {p.current_task.target} ·{" "}
                      {t("turn {turn}", { turn: p.turns_completed })}
                    </p>
                    {board.finish_idx != null && p.tile_idx >= board.finish_idx ? (
                      <p className="text-osrs-gold mt-1 text-[11px]">
                        🏁 {t("Final task — complete it to win.")}
                      </p>
                    ) : tileAt.get(p.tile_idx)?.tile_kind === "required" ? (
                      <p className="text-osrs-parchment-dark/70 mt-1 text-[11px]">
                        ⛔ {t("Required tile — complete it before moving on.")}
                      </p>
                    ) : null}
                  </div>
                ) : p.status === "awaiting_roll" ? (
                  <p className="text-osrs-parchment-dark/70 mt-2 text-xs">
                    {t("Task complete — waiting for the dice roll.")}
                    {mine && manual && rollerRule === "group_admin" && (
                      <span className="text-osrs-parchment-dark/50 mt-0.5 block">
                        {t("An event admin rolls for your team.")}
                      </span>
                    )}
                  </p>
                ) : p.status === "blocked" ? (
                  <p className="text-osrs-parchment-dark/70 mt-2 text-xs">
                    🚧 {t("Stalled by a roadblock — roll to serve the stall.")}
                  </p>
                ) : (
                  <p className="text-osrs-parchment-dark/60 mt-2 text-xs">{t("No active task.")}</p>
                )}

                {p.active_effects && p.active_effects.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {p.active_effects.map((e, i) => (
                      <span
                        key={`${e.effect_type}-${i}`}
                        title={e.detail ? `${e.label} — ${e.detail}` : e.label}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                          e.kind === "debuff"
                            ? "bg-red-900/40 text-red-200"
                            : "bg-emerald-900/40 text-emerald-200"
                        }`}
                      >
                        <span>{e.icon}</span>
                        <span>
                          {e.label}
                          {e.detail ? ` (${e.detail})` : ""}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {couldRoll && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={rolling || !canRoll}
                      onClick={() => doRoll(p.team_id)}
                      className="mt-2 w-full"
                    >
                      {rolling ? t("Rolling…") : `🎲 ${t("Roll the dice")}`}
                    </Button>
                    {!canRoll && (
                      <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">
                        {coLeaders
                          ? t("Your team's leader or co-leader rolls for you")
                          : t("Your team's leader rolls for you")}
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })}
      </div>

      {/* Pending task choice (web50a — choose_task items): the team must pick
          one of the drawn candidates before it can proceed. */}
      {viewerTeamId != null &&
        event.status === "active" &&
        myPosition?.pending_choice &&
        myPosition.pending_choice.length > 0 && (
          <BoardChoicePanel
            eventId={event.id}
            teamName={myPosition.team_name}
            choices={myPosition.pending_choice}
            onResolved={refetch}
            leaderGated={leaderGated}
            resolveChoice={actions.resolveChoice}
          />
        )}

      {/* Shop + inventory (web45a). Rendered for anyone who can see the board,
          not just members with a team: the shop is a large part of how a dice
          board is played, and hiding it entirely from spectators, from people
          deciding whether to join, and from every viewer before the event goes
          active left the power-ups undocumented anywhere on the site. Without
          a team it is a read-only catalogue — buy/use need one. */}
      {board.settings.shop.enabled && (
        <BoardShopPanel
          eventId={event.id}
          teamId={viewerTeamId}
          otherTeams={board.positions
            .filter((p) => p.team_id !== viewerTeamId && p.status !== "finished")
            .map((p) => ({ id: p.team_id, name: p.team_name }))}
          maxTile={board.finish_idx ?? 0}
          diceMin={diceMin}
          diceMax={diceMax}
          onChanged={refetch}
          leaderGated={leaderGated}
          tradingOpen={event.status === "active"}
          actions={actions}
        />
      )}

      {/* Touch: the tapped tile's detail card in a bottom sheet. */}
      {coarse && (
        <TaskDetailSheet open={sheetTileIdx != null} onClose={() => setSheetTileIdx(null)}>
          {sheetTileIdx != null &&
            tileAt.get(sheetTileIdx) &&
            (() => {
              const sheetTile = tileAt.get(sheetTileIdx)!;
              return (
                <TileCard
                  tile={sheetTile}
                  teamsHere={byTile.get(sheetTile.idx) ?? []}
                  effectsHere={effectsByTile.get(sheetTile.idx) ?? []}
                  finishIdx={board.finish_idx ?? null}
                  colors={colors}
                  linkUse={linkUse(sheetTile)}
                />
              );
            })()}
        </TaskDetailSheet>
      )}
    </div>
  );
}

/** Tile detail card (hover on desktop / bottom sheet on touch): the tile's rune
 * tier explained as its task difficulty, plus every team currently parked on
 * it with their assigned task, live progress, and status. */
function TileCard({
  tile,
  teamsHere,
  effectsHere,
  finishIdx,
  colors,
  linkUse,
}: {
  tile: BoardTile;
  teamsHere: BoardPosition[];
  effectsHere: NonNullable<BoardDetail["effects"]>;
  finishIdx: number | null;
  colors: Map<number, string>;
  /** Teams a once-per-team link here no longer moves; null = no such rule. */
  linkUse: string[] | null;
}) {
  const t = useT();
  const title =
    tile.label ??
    (tile.tile_kind === "start"
      ? t("Start")
      : tile.tile_kind === "finish"
        ? t("Finish")
        : tile.tile_kind === "required"
          ? t("Tile {tile} · required stop", { tile: tile.idx })
          : t("Tile {tile}", { tile: tile.idx }));
  const diff = tile.difficulty ?? null;
  const link = tile.jump_to != null ? tile.jump_to : null;
  const ladder = link != null && link > tile.idx;

  return (
    <div className="p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="text-osrs-gold font-medium">{title}</span>
        <span className="text-osrs-parchment-dark/50 text-xs tabular-nums">
          #{tile.idx}
          {finishIdx != null ? ` / ${finishIdx}` : ""}
        </span>
      </div>

      {/* Chute / ladder + checkpoint rules (2026-09) */}
      {link != null && (
        <p
          className={`mt-2 text-xs ${ladder ? "text-emerald-300/90" : "text-red-300/90"}`}
        >
          {ladder
            ? `🪜 ${t("Ladder to tile {tile}", { tile: link })}`
            : `🕳️ ${t("Chute to tile {tile}", { tile: link })}`}
          <span className="text-osrs-parchment-dark/55 block text-[11px]">
            {ladder && tile.jump_when === "complete"
              ? t("Climbs once this tile's task is completed.")
              : ladder
                ? t("Lifts a team the moment it lands here.")
                : t("Drops a team the moment it lands here.")}
            {linkUse && ` ${t("Works once per team.")}`}
            {linkUse && linkUse.length > 0 && (
              <span className="block">{t("Already used by: {teams}", { teams: linkUse.join(", ") })}</span>
            )}
          </span>
        </p>
      )}
      {tile.tile_kind === "required" && (
        <p className="mt-2 text-xs text-red-300/90">
          ⛔ {t("Required stop")}
          <span className="text-osrs-parchment-dark/55 block text-[11px]">
            {t(
              "A move that would pass this tile stops here — the task must be completed before moving on. Teams that already cleared it pass freely.",
            )}
          </span>
        </p>
      )}
      {tile.tile_kind === "finish" && (diff || tile.task_id != null) && (
        <p className="text-osrs-gold mt-2 text-xs">
          🏁 {t("Reaching the finish assigns this task — complete it to win.")}
        </p>
      )}

      {/* Rune / difficulty tier */}
      {diff ? (
        <div className="border-osrs-bronze/25 mt-2 flex items-center gap-2 border-t pt-2">
          <ItemDbIcon itemId={RUNE_ITEM_IDS[diff]} size={20} />
          <span className="min-w-0">
            <span className="text-osrs-parchment block text-xs font-medium">
              {t("{element} rune · {tier} difficulty", {
                element: RUNE_ELEMENT[diff] ?? diff,
                tier: RUNE_TIER[diff] ? t(RUNE_TIER[diff]!) : "",
              })}
            </span>
            <span className="text-osrs-parchment-dark/55 block text-[11px]">
              {t("Landing here draws a random {tier} task.", {
                tier: RUNE_TIER[diff] ? t(RUNE_TIER[diff]!) : diff,
              })}
            </span>
          </span>
        </div>
      ) : tile.task_id != null ? (
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">
          {tile.task_label
            ? t("Pinned task: {task}.", { task: tile.task_label })
            : t("Pinned task.")}
        </p>
      ) : tile.tile_kind === "normal" ? (
        <p className="text-osrs-parchment-dark/50 mt-2 text-xs">{t("Rest tile — no task.")}</p>
      ) : null}

      {/* Placed obstacles on this tile */}
      {effectsHere.length > 0 && (
        <ul className="border-osrs-bronze/25 mt-2 space-y-1 border-t pt-2">
          {effectsHere.map((eff) => (
            <li key={eff.id} className="flex items-center gap-1.5 text-[11px] text-red-300/90">
              {eff.icon_item_id ? (
                <ItemDbIcon itemId={eff.icon_item_id} size={14} />
              ) : (
                <span aria-hidden>⛔</span>
              )}
              <span>{eff.name ?? t("Roadblock")}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Teams parked on this tile */}
      <div className="border-osrs-bronze/25 mt-2 border-t pt-2">
        <p className="text-osrs-parchment-dark/50 mb-1.5 text-[10px] font-semibold tracking-wider uppercase">
          {teamsHere.length > 0
            ? teamsHere.length === 1
              ? t("Team here")
              : t("Teams here")
            : t("No teams here")}
        </p>
        {teamsHere.length === 0 ? (
          <p className="text-osrs-parchment-dark/50 text-[11px]">
            {t("No pieces are on this tile right now.")}
          </p>
        ) : (
          <ul className="space-y-2">
            {teamsHere.map((p) => (
              <TileTeamRow key={p.team_id} p={p} color={colors.get(p.team_id)} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** One team's line inside a tile card: color, name, status, and the task it's
 * working on with a live progress bar (or the reason it's idle). */
function TileTeamRow({ p, color }: { p: BoardPosition; color?: string }) {
  const t = useT();
  const dot = p.color ?? color ?? "#c8a25a";
  const choosing = (p.pending_choice?.length ?? 0) > 0;
  const status = choosing
    ? `🔮 ${t("Choosing a task")}`
    : p.status === "finished"
      ? `🏁 ${t("Finished")}`
      : p.status === "awaiting_roll"
        ? `🎲 ${t("Awaiting roll")}`
        : p.status === "blocked"
          ? `🚧 ${t("Blocked")}`
          : null;

  return (
    <li>
      <div className="flex items-center gap-1.5">
        {p.piece_item_id ? (
          <ItemDbIcon itemId={p.piece_item_id} size={16} />
        ) : (
          <span
            className="inline-block size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: dot }}
            aria-hidden
          />
        )}
        <span className="text-osrs-parchment min-w-0 flex-1 truncate text-xs font-medium">
          {p.team_name}
        </span>
        {status && (
          <span className="text-osrs-parchment-dark/60 shrink-0 text-[10px]">{status}</span>
        )}
      </div>

      {p.current_task ? (
        <div className="mt-1 pl-[22px]">
          <p className="text-osrs-parchment-dark/80 flex items-center gap-1.5 text-[11px]">
            {p.current_task.difficulty &&
              RUNE_ITEM_IDS[p.current_task.difficulty as keyof typeof RUNE_ITEM_IDS] != null && (
                <ItemDbIcon
                  itemId={RUNE_ITEM_IDS[p.current_task.difficulty as keyof typeof RUNE_ITEM_IDS]}
                  size={12}
                />
              )}
            <span className="min-w-0 truncate">{p.current_task.label}</span>
          </p>
          <div className="bg-osrs-brown-dark/60 mt-1 h-1.5 w-full overflow-hidden rounded">
            <div
              className="h-full rounded transition-all"
              style={{
                width: `${Math.min(
                  100,
                  (p.current_task.progress / Math.max(1, p.current_task.target)) * 100,
                )}%`,
                backgroundColor: dot,
              }}
            />
          </div>
          <p className="text-osrs-parchment-dark/50 mt-0.5 text-[10px] tabular-nums">
            {p.current_task.progress} / {p.current_task.target}
          </p>
        </div>
      ) : !status ? (
        <p className="text-osrs-parchment-dark/50 mt-0.5 pl-[22px] text-[10px]">{t("No active task.")}</p>
      ) : null}
    </li>
  );
}

/** The drawn-candidate picker for a choose_task item (Cache of Runes / Binding
 * Necklace): the team chooses which task to attempt; the pick is committed
 * server-side and the board refetched. */
function BoardChoicePanel({
  eventId,
  teamName,
  choices,
  onResolved,
  leaderGated = false,
  resolveChoice,
}: {
  eventId: number;
  teamName: string;
  choices: NonNullable<BoardPosition["pending_choice"]>;
  onResolved: () => void;
  leaderGated?: boolean;
  resolveChoice: BoardActions["resolveChoice"];
}) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();

  const choose = (choiceIndex: number) => {
    setError(null);
    startBusy(async () => {
      try {
        await resolveChoice(eventId, choiceIndex);
        onResolved();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't lock in that choice.")));
      }
    });
  };

  return (
    <div className="border-osrs-gold/40 bg-osrs-brown-dark/40 rounded border p-3">
      <h3 className="text-osrs-gold text-sm font-semibold">🔮 {t("Choose your next task")}</h3>
      <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
        {t.plural(
          choices.length,
          "{team} drew {count} candidate task — pick the one to attempt.",
          "{team} drew {count} candidate tasks — pick the one to attempt.",
          { team: teamName },
        )}
      </p>
      {leaderGated && (
        <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">
          {t("Leaders only — your team's leader makes the pick.")}
        </p>
      )}
      {error && (
        <div className="mt-2">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      <ul className="mt-2 space-y-2">
        {choices.map((c) => (
          <li
            key={c.index}
            className="border-osrs-bronze/25 flex items-center gap-2 rounded border p-2"
          >
            {c.difficulty && RUNE_ITEM_IDS[c.difficulty as keyof typeof RUNE_ITEM_IDS] != null && (
              <ItemDbIcon
                itemId={RUNE_ITEM_IDS[c.difficulty as keyof typeof RUNE_ITEM_IDS]}
                size={16}
              />
            )}
            <span className="text-osrs-parchment flex-1 text-sm">{c.label}</span>
            <button
              type="button"
              disabled={busy || leaderGated}
              onClick={() => choose(c.index)}
              className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1 text-xs font-medium disabled:opacity-40"
              title={leaderGated ? t("Leaders only") : undefined}
            >
              {t("Choose")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BoardShopPanel({
  eventId,
  teamId,
  otherTeams,
  maxTile,
  diceMin,
  diceMax,
  onChanged,
  leaderGated = false,
  tradingOpen = true,
  actions,
}: {
  eventId: number;
  /** null = the viewer has no team: a read-only catalogue, no wallet or bag. */
  teamId: number | null;
  otherTeams: { id: number; name: string }[];
  maxTile: number;
  /** Lowest total a choose_roll may pick (one die each, or the fixed step). */
  diceMin: number;
  /** Highest total a choose_roll may pick (dice_count × dice_sides, or the
   * fixed step — a deterministic board leaves diceMin === diceMax). */
  diceMax: number;
  onChanged: () => void;
  /** web48a: team leadership is on and the viewer holds no role — buy/use
   * stay visible but disabled. */
  leaderGated?: boolean;
  /** The event is running, so buying/using is possible at all. Off before
   * activation and after the end, where the shop is reference material. */
  tradingOpen?: boolean;
  /** Data transport (site server actions or Activity BFF fetchers). */
  actions: BoardActions;
}) {
  const t = useT();
  const [shop, setShop] = useState<BoardShopState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  // Inline targeting state for interference items (offensive → a team,
  // roadblock → a tile, choose_roll → a number). Keyed by inventory_id. The
  // two numeric fields hold 0 for a blank box (`emptyAs` below) — a roadblock
  // left blank (or 0) lands on the team's current tile; a blank move is
  // refused.
  const [targetTeam, setTargetTeam] = useState<Record<number, number>>({});
  const [targetTile, setTargetTile] = useState<Record<number, number>>({});
  const [targetValue, setTargetValue] = useState<Record<number, number>>({});

  const load = useCallback(() => {
    actions
      .fetchShop(eventId, teamId ?? undefined)
      .then(setShop)
      .catch(() => {});
  }, [actions, eventId, teamId]);
  useEffect(load, [load]);

  const buy = (shopItemId: number) => {
    if (teamId == null) return;
    setError(null);
    setNotice(null);
    startBusy(async () => {
      try {
        await actions.buy(eventId, shopItemId, teamId);
        load();
        onChanged();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't buy that.")));
      }
    });
  };

  const use = (inventoryId: number, effect: string) => {
    if (teamId == null) return;
    setError(null);
    setNotice(null);
    const opts: {
      teamId: number;
      targetTeamId?: number;
      targetTileIdx?: number;
      value?: number;
    } = { teamId };
    if (TEAM_TARGET_EFFECTS.has(effect)) {
      const target = targetTeam[inventoryId] ?? otherTeams[0]?.id;
      if (target == null) {
        setError(t("No other team to target."));
        return;
      }
      opts.targetTeamId = target;
    }
    if (effect === "roadblock") {
      // Optional now — blank (0) omits it, defaulting to the team's current
      // tile server-side.
      const tile = targetTile[inventoryId] ?? 0;
      if (tile !== 0) {
        if (!Number.isInteger(tile) || tile <= 0 || tile >= maxTile) {
          setError(t("Pick a tile between 1 and {max}.", { max: Math.max(1, maxTile - 1) }));
          return;
        }
        opts.targetTileIdx = tile;
      }
    }
    if (VALUE_EFFECTS.has(effect)) {
      // Required — blank (0) is refused like any out-of-range pick.
      const v = targetValue[inventoryId] ?? 0;
      if (v === 0 || !Number.isInteger(v) || v < diceMin || v > diceMax) {
        setError(
          diceMin === diceMax
            ? t("This board always moves {count}, so {count} is the only pick.", { count: diceMax })
            : t("Pick a number between {min} and {max}.", { min: diceMin, max: diceMax }),
        );
        return;
      }
      opts.value = v;
    }
    startBusy(async () => {
      try {
        const res = await actions.use(eventId, inventoryId, opts);
        if (res && (res as { blocked_by_shield?: boolean }).blocked_by_shield) {
          setNotice(t("Their shield absorbed it!"));
        }
        load();
        onChanged();
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't use that.")));
      }
    });
  };

  if (!shop) return null;
  const owned = (shop.team?.inventory ?? []).filter((i) => i.status === "owned");
  // Anyone can READ the shop; only a member of a team in a running event can
  // spend in it. Reasons are stated rather than the panel vanishing, which is
  // how the power-ups came to be undocumented anywhere on the site.
  const browsing = teamId == null || !tradingOpen;

  return (
    <div className="border-osrs-bronze/25 bg-osrs-brown-dark/30 rounded border p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-osrs-gold text-sm font-semibold">🛒 {t("Power-up shop")}</h3>
        {shop.team ? (
          <span className="text-osrs-parchment-dark/70 text-xs">
            🪙{" "}
            {t("{coins} coins · turn {turn}", {
              coins: shop.team.coins,
              turn: shop.team.turns_completed,
            })}
          </span>
        ) : (
          <span className="text-osrs-parchment-dark/50 text-xs">{t("Browsing")}</span>
        )}
      </div>
      <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">
        {t(
          "Teams earn coins by completing tasks and spend them here. Each power-up family has its own cooldown, so a team can only use one item of a family every few turns.",
        )}
      </p>
      {browsing && (
        <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">
          {teamId == null
            ? t(
                "You're not on a team in this event — this is the catalogue of power-ups teams can buy.",
              )
            : t("The event isn't running, so nothing can be bought or used yet.")}
        </p>
      )}
      {leaderGated && !browsing && (
        <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">
          {t("Leaders only — your team's leader buys and uses power-ups.")}
        </p>
      )}
      {error && (
        <div className="mt-2">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
      {notice && <p className="text-osrs-gold mt-2 text-xs">{notice}</p>}

      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {shop.items.map((item) => {
          const affordable = (shop.team?.coins ?? 0) >= item.cost_coins;
          const cap = item.per_team_cap ?? null;
          const bought = item.bought_by_team ?? 0;
          const capReached = cap != null && bought >= cap;
          const soldOut = item.stock === 0;
          const canBuy =
            !browsing && affordable && item.usable_now && !capReached && !soldOut;
          const desc = effectText(item, t);
          const aim = item.targeting ? TARGETING_LABELS[item.targeting] : undefined;
          const itemType = ITEM_TYPE_LABELS[item.item_type]
            ? t(ITEM_TYPE_LABELS[item.item_type]!)
            : item.item_type;
          return (
            <div key={item.id} className="border-osrs-bronze/20 rounded border p-2">
              <div className="flex items-center gap-1.5">
                <ItemDbIcon itemId={item.icon_item_id} size={18} />
                <span className="text-osrs-parchment truncate text-xs font-medium">
                  {item.name}
                </span>
              </div>
              {desc && (
                <p className="text-osrs-parchment-dark/60 mt-1 text-[11px]">{desc}</p>
              )}
              <p className="text-osrs-parchment-dark/50 mt-1 text-[10px] tracking-wide uppercase">
                {itemType}
                {aim ? ` · ${t(aim)}` : ""}
                {/* The cooldown is per item TYPE, not per item — buying two
                    offensive items doesn't let you fire both this turn. */}
                {item.type_cooldown_turns > 0 && (
                  <span
                    title={t.plural(
                      item.type_cooldown_turns,
                      "After using any {type} item, your team waits {count} turn before using another {type} item",
                      "After using any {type} item, your team waits {count} turns before using another {type} item",
                      { type: itemType },
                    )}
                  >
                    {" "}
                    ·{" "}
                    {t.plural(item.type_cooldown_turns, "1 per {count} turn", "1 per {count} turns")}
                  </span>
                )}
              </p>
              {(item.stock != null || cap != null) && (
                <p className="text-osrs-parchment-dark/50 mt-0.5 text-[10px]">
                  {item.stock != null && (
                    <span>{t("{count} in stock", { count: item.stock })}</span>
                  )}
                  {item.stock != null && cap != null && " · "}
                  {cap != null && (
                    <span>{t("{bought}/{cap} per team", { bought, cap })}</span>
                  )}
                </p>
              )}
              <button
                type="button"
                disabled={busy || leaderGated || !canBuy}
                onClick={() => buy(item.id)}
                className="bg-osrs-bronze/80 text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark mt-1.5 w-full rounded px-2 py-1 text-xs font-medium disabled:opacity-40"
                title={
                  browsing
                    ? t("Join a team in an active event to buy power-ups")
                    : leaderGated
                    ? t("Leaders only")
                    : soldOut
                      ? t("Sold out")
                      : capReached
                        ? t("Your team's limit is reached")
                        : !affordable
                          ? t("Not enough coins")
                          : undefined
                }
              >
                {browsing
                  ? `🪙 ${item.cost_coins}`
                  : soldOut
                    ? t("Sold out")
                    : capReached
                      ? t("Limit reached ({bought}/{cap})", { bought, cap })
                      : t("Buy · 🪙 {cost}", { cost: item.cost_coins })}
              </button>
            </div>
          );
        })}
        {shop.items.length === 0 && (
          <p className="text-osrs-parchment-dark/60 text-xs sm:col-span-3">
            {t("The shop is empty right now.")}
          </p>
        )}
      </div>

      {owned.length > 0 && (
        <div className="mt-3">
          <h4 className="text-osrs-parchment text-xs font-semibold">{t("Your bag")}</h4>
          <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {owned.map((i) => (
              <li
                key={i.inventory_id}
                className="border-osrs-bronze/25 flex flex-wrap items-center gap-1.5 rounded border px-2 py-1.5"
              >
                <ItemDbIcon itemId={i.icon_item_id} size={16} />
                <span className="text-osrs-parchment text-xs">{i.name}</span>
                {/* Spelled out, not hidden in a title attribute: this is the
                    moment the item is spent, and a wrong guess is irreversible. */}
                {effectText(i, t) && (
                  <span className="text-osrs-parchment-dark/55 order-last w-full text-[11px] leading-snug">
                    {effectText(i, t)}
                    {!i.cooldown_ready && i.cooldown_ready_turn != null && (
                      <span className="text-amber-400/80">
                        {" "}
                        {t("Ready from turn {turn}.", { turn: i.cooldown_ready_turn })}
                      </span>
                    )}
                  </span>
                )}
                {TEAM_TARGET_EFFECTS.has(i.effect) && otherTeams.length > 0 && (
                  <select
                    value={targetTeam[i.inventory_id] ?? otherTeams[0]?.id}
                    onChange={(e) =>
                      setTargetTeam((prev) => ({
                        ...prev,
                        [i.inventory_id]: Number(e.target.value),
                      }))
                    }
                    className="border-osrs-bronze/40 bg-osrs-brown-dark/60 rounded border px-1 py-0.5 text-[11px]"
                    aria-label={t("Target team")}
                  >
                    {otherTeams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                )}
                {/* Both fields are unbounded on purpose: an out-of-range entry
                    has to reach use()'s range check and be refused with the
                    valid range. A bounded field quietly reverts it on blur —
                    and tapping Use blurs first, so the item would be spent on
                    the previous value (for a roadblock, the blank "current
                    tile"). Spending an item can't be undone. 0 is the blank. */}
                {i.effect === "roadblock" && (
                  <QuantityInput
                    min={null}
                    max={null}
                    emptyAs={0}
                    placeholder={t("current tile")}
                    title={t("Leave blank to block your team's current tile")}
                    value={targetTile[i.inventory_id] ?? 0}
                    onChange={(tile) =>
                      setTargetTile((prev) => ({ ...prev, [i.inventory_id]: tile }))
                    }
                    className="border-osrs-bronze/40 bg-osrs-brown-dark/60 w-24 rounded border px-1 py-0.5 text-[11px]"
                    aria-label={t("Roadblock tile (blank = current tile)")}
                  />
                )}
                {VALUE_EFFECTS.has(i.effect) && (
                  <QuantityInput
                    min={null}
                    max={null}
                    emptyAs={0}
                    placeholder={diceMin === diceMax ? `${diceMax}` : `${diceMin}–${diceMax}`}
                    title={t("Move exactly this many tiles ({min}–{max})", { min: diceMin, max: diceMax })}
                    value={targetValue[i.inventory_id] ?? 0}
                    onChange={(steps) =>
                      setTargetValue((prev) => ({ ...prev, [i.inventory_id]: steps }))
                    }
                    className="border-osrs-bronze/40 bg-osrs-brown-dark/60 w-16 rounded border px-1 py-0.5 text-[11px]"
                    aria-label={t("Tiles to advance")}
                  />
                )}
                <button
                  type="button"
                  disabled={busy || browsing || leaderGated || !i.cooldown_ready || !i.usable_now}
                  onClick={() => use(i.inventory_id, i.effect)}
                  className="text-osrs-gold hover:text-osrs-gold-bright ml-1 text-xs font-medium disabled:opacity-40"
                  title={
                    leaderGated
                      ? t("Leaders only")
                      : !i.cooldown_ready && i.cooldown_ready_turn != null
                        ? t("{type} items ready from turn {turn}", {
                            type: ITEM_TYPE_LABELS[i.item_type]
                              ? t(ITEM_TYPE_LABELS[i.item_type]!)
                              : i.item_type,
                            turn: i.cooldown_ready_turn,
                          })
                        : undefined
                  }
                >
                  {t("Use")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
