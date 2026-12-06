"use client";

/**
 * Conquest map canvas (web120a): the shared renderer behind the live event
 * view, the designer and the Discord board image.
 *
 * Layers, bottom to top:
 *  - the backdrop: the organisers' uploaded art, or a drawn "sea" when there
 *    is none (the Gielinor preset ships no Jagex art);
 *  - an SVG layer in canvas units (1600×1000, or the art's own size): each
 *    region as soft blobs of its colour around its tiles, border lines
 *    between tiles, and the region labels with their controller;
 *  - the tiles as absolutely positioned HTML, so they can carry the site's
 *    hover cards (desktop) or open a sheet (touch), and be dragged in the
 *    designer. Positions are fractions of the canvas, so everything scales.
 *
 * Presentational only: callers pass tiles/regions in a neutral shape (the
 * view maps the API payload, the designer its draft), plus callbacks.
 *
 * A map whose tiles carry territory shapes (the drawn Gielinor preset,
 * web121a) is drawn by ConquestTerritoryMap instead: real territories over
 * the terrain art rather than soft blobs around badges.
 */
import { useRef, type CSSProperties, type ReactNode } from "react";
import type { ConquestMap } from "@droptracker/api-types";
import { ConquestTerritoryMap } from "@/components/conquest-territory-map";
import { HoverCard } from "@/components/hover-card";
import { CONQUEST_CANVAS, NEUTRAL_COLOR, REGION_COLORS, regionLabelPoint } from "@/lib/conquest";
import { useT } from "@/lib/i18n/areas/events";

export type CanvasTile = {
  key: string;
  label: string;
  x: number;
  y: number;
  kind: string;
  icon_npc_id: number | null;
  icon_item_id: number | null;
  owner_team_id: number | null;
  defense: number;
  region_key: string | null;
  /** Territory outline in the map's shape space (drawn maps only). */
  shape?: string | null;
};

export type CanvasRegion = {
  key: string;
  name: string;
  color: string | null;
  bonus: number;
  label_x: number | null;
  label_y: number | null;
  owner_team_id: number | null;
  shape?: string | null;
};

/** The API payload in the canvas's neutral shape (tile/region keys are the
 * row ids as strings, unless a prefix is asked for). */
export function canvasFromMap(map: ConquestMap, prefix = { tile: "", region: "" }) {
  return {
    tiles: map.tiles.map(
      (t): CanvasTile => ({
        key: `${prefix.tile}${t.id}`,
        label: t.label,
        x: t.x,
        y: t.y,
        kind: t.kind,
        icon_npc_id: t.icon_npc_id,
        icon_item_id: t.icon_item_id,
        owner_team_id: t.owner_team_id,
        defense: t.defense,
        region_key: t.region_id != null ? `${prefix.region}${t.region_id}` : null,
        shape: t.shape ?? null,
      }),
    ),
    regions: map.regions.map(
      (r): CanvasRegion => ({
        key: `${prefix.region}${r.id}`,
        name: r.name,
        color: r.color,
        bonus: r.bonus,
        label_x: r.label_x,
        label_y: r.label_y,
        owner_team_id: r.owner_team_id,
        shape: r.shape ?? null,
      }),
    ),
    edges: map.edges.map(
      ([a, b]) => [`${prefix.tile}${a}`, `${prefix.tile}${b}`] as [string, string],
    ),
    background: map.background_url
      ? { url: map.background_url, width: map.bg_width ?? 1600, height: map.bg_height ?? 1000 }
      : null,
    space: shapeSpace(map),
  };
}

/** The drawn map's coordinate space, when it has one. */
export function shapeSpace(
  map: Pick<ConquestMap, "shape_width" | "shape_height">,
): { width: number; height: number } | null {
  return map.shape_width && map.shape_height
    ? { width: map.shape_width, height: map.shape_height }
    : null;
}

/** Tile diameter as a share of the canvas width (the preset packs tiles
 * 108 canvas units apart, so a ~62-unit tile leaves room for its name). */
const TILE_WIDTH_PCT = 3.9;
/** Region blob radius in canvas units (1600-wide canvas). */
const BLOB_RADIUS = 66;

function tileIcon(tile: CanvasTile): string | null {
  if (tile.icon_item_id) return `/img/itemdb/${tile.icon_item_id}.png`;
  if (tile.icon_npc_id) return `/img/npcdb/${tile.icon_npc_id}.png`;
  return null;
}

function DefensePips({ defense, max }: { defense: number; max: number }) {
  if (max <= 0) return null;
  if (max > 6) {
    // No emoji anywhere on the map: the Discord image is rendered by a
    // server-side Chromium without an emoji font.
    return (
      <span className="rounded bg-black/70 px-1 text-[9px] font-semibold leading-tight text-white">
        {defense}/{max}
      </span>
    );
  }
  return (
    <span className="flex gap-[2px] rounded-full bg-black/60 px-[3px] py-[2px]">
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={`block size-[5px] rounded-full ${
            i < defense ? "bg-osrs-parchment" : "bg-osrs-parchment/20"
          }`}
        />
      ))}
    </span>
  );
}

export function ConquestMapCanvas({
  tiles,
  regions,
  edges = [],
  background,
  colors,
  maxDefense,
  viewerTeamId = null,
  selectedKey = null,
  flashKeys,
  onSelect,
  renderCard,
  editable = false,
  onMove,
  coarse = false,
  space = null,
  highlightRegionKey = null,
  onHoverRegion,
  controls = true,
  showEdges = false,
  dimKeys,
  className = "",
}: {
  tiles: CanvasTile[];
  regions: CanvasRegion[];
  edges?: [string, string][];
  /** Drawn maps: draw the connections as lines (the designer's connect mode).
   * The schematic canvas always draws them. */
  showEdges?: boolean;
  /** Tiles to fade: out of the viewing team's reach (fronts). */
  dimKeys?: Set<string>;
  background: { url: string; width: number; height: number } | null;
  /** Drawn maps: the territory shapes' coordinate space. */
  space?: { width: number; height: number } | null;
  highlightRegionKey?: string | null;
  onHoverRegion?: (key: string | null) => void;
  /** Zoom buttons on a drawn map (off for the Discord image). */
  controls?: boolean;
  colors: Map<number, string>;
  maxDefense: number;
  viewerTeamId?: number | null;
  selectedKey?: string | null;
  /** Tiles that just changed hands — they pulse for a moment. */
  flashKeys?: Set<string>;
  onSelect?: (key: string) => void;
  /** Hover-card body for a tile (pointer devices, view mode). */
  renderCard?: (key: string) => ReactNode;
  editable?: boolean;
  /** Designer drag: the tile's new fractional position. */
  onMove?: (key: string, x: number, y: number) => void;
  /** Touch device: tiles are plain buttons (the caller opens a sheet). */
  coarse?: boolean;
  className?: string;
}) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: string; moved: boolean } | null>(null);
  if (space && tiles.some((t) => t.shape)) {
    return (
      <ConquestTerritoryMap
        tiles={tiles}
        regions={regions}
        space={space}
        background={background}
        colors={colors}
        viewerTeamId={viewerTeamId}
        selectedKey={selectedKey}
        flashKeys={flashKeys}
        highlightRegionKey={highlightRegionKey}
        onHoverRegion={onHoverRegion}
        onSelect={onSelect}
        renderCard={renderCard}
        editable={editable}
        onMove={onMove}
        coarse={coarse}
        controls={controls}
        edges={edges}
        showEdges={showEdges}
        dimKeys={dimKeys}
        className={className}
      />
    );
  }
  const width = background?.width || CONQUEST_CANVAS.width;
  const height = background?.height || CONQUEST_CANVAS.height;

  const regionByKey = new Map(regions.map((r) => [r.key, r]));
  const regionColor = (key: string | null): string => {
    if (!key) return NEUTRAL_COLOR;
    const idx = regions.findIndex((r) => r.key === key);
    return regionByKey.get(key)?.color ?? REGION_COLORS[Math.max(idx, 0) % REGION_COLORS.length]!;
  };
  const tileByKey = new Map(tiles.map((t) => [t.key, t]));

  const positionFor = (clientX: number, clientY: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.min(Math.max((clientX - rect.left) / rect.width, 0.01), 0.99),
      y: Math.min(Math.max((clientY - rect.top) / rect.height, 0.01), 0.99),
    };
  };

  return (
    // Phones scroll the map sideways rather than shrinking 45 tiles to specks.
    <div className="w-full overflow-x-auto">
      <div
        ref={boxRef}
        className={`border-osrs-bronze/30 relative w-full min-w-[720px] touch-manipulation select-none overflow-hidden rounded border ${className}`}
        style={{
          aspectRatio: `${width} / ${height}`,
          background: background
            ? "#000"
            : "radial-gradient(ellipse at 50% 45%, #1d3a4a 0%, #142733 55%, #0d1a22 100%)",
        }}
      >
        {background && (
          <img
            src={background.url}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full object-fill"
            draggable={false}
          />
        )}

        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <filter id="conquest-soft" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
          </defs>
          {/* Region blobs: one group per region, opacity on the GROUP so the
            overlapping circles don't darken where they meet. */}
          {regions.map((r) => {
            const members = tiles.filter((t) => t.region_key === r.key);
            if (!members.length) return null;
            const tint = regionColor(r.key);
            const owner = r.owner_team_id != null ? colors.get(r.owner_team_id) : undefined;
            return (
              <g key={r.key}>
                <g opacity={background ? 0.28 : 0.42} filter="url(#conquest-soft)">
                  {members.map((t) => (
                    <circle
                      key={t.key}
                      cx={t.x * width}
                      cy={t.y * height}
                      r={BLOB_RADIUS * (width / CONQUEST_CANVAS.width)}
                      fill={tint}
                    />
                  ))}
                </g>
                {owner && (
                  <g opacity={0.35}>
                    {members.map((t) => (
                      <circle
                        key={t.key}
                        cx={t.x * width}
                        cy={t.y * height}
                        r={(BLOB_RADIUS - 8) * (width / CONQUEST_CANVAS.width)}
                        fill="none"
                        stroke={owner}
                        strokeWidth={4}
                        strokeDasharray="10 8"
                      />
                    ))}
                  </g>
                )}
              </g>
            );
          })}
          {edges.map(([a, b]) => {
            const ta = tileByKey.get(a);
            const tb = tileByKey.get(b);
            if (!ta || !tb) return null;
            return (
              <line
                key={`${a}-${b}`}
                x1={ta.x * width}
                y1={ta.y * height}
                x2={tb.x * width}
                y2={tb.y * height}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth={3}
                strokeDasharray="8 8"
              />
            );
          })}
          {regions.map((r) => {
            const members = tiles.filter((t) => t.region_key === r.key);
            if (!members.length) return null;
            const at = regionLabelPoint(r, members);
            const owner = r.owner_team_id != null ? colors.get(r.owner_team_id) : undefined;
            const scale = width / CONQUEST_CANVAS.width;
            return (
              <g key={`label-${r.key}`}>
                {owner && (
                  // A drawn crown, not an emoji (see DefensePips).
                  <path
                    transform={`translate(${at.x * width - 14 * scale}, ${
                      at.y * height - 50 * scale
                    }) scale(${scale})`}
                    d="M0 18 L2 4 L8 11 L14 0 L20 11 L26 4 L28 18 Z"
                    fill={owner}
                    stroke="rgba(0,0,0,0.8)"
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                )}
                <text
                  x={at.x * width}
                  y={at.y * height}
                  textAnchor="middle"
                  fontSize={26 * scale}
                  fontWeight={700}
                  fill="#f3e6c4"
                  stroke="rgba(0,0,0,0.75)"
                  strokeWidth={5 * scale}
                  paintOrder="stroke"
                  style={{ letterSpacing: "0.04em" }}
                >
                  {r.name}
                </text>
                {owner && (
                  <rect
                    x={at.x * width - 40 * scale}
                    y={at.y * height + 8 * scale}
                    width={80 * scale}
                    height={6 * scale}
                    rx={3 * scale}
                    fill={owner}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {tiles.map((tile) => {
          const respawn = tile.kind === "respawn";
          const owner = tile.owner_team_id != null ? colors.get(tile.owner_team_id) : undefined;
          const ring = respawn ? "rgba(255,255,255,0.7)" : (owner ?? NEUTRAL_COLOR);
          const mine = viewerTeamId != null && tile.owner_team_id === viewerTeamId;
          const icon = tileIcon(tile);
          const anchor: CSSProperties = {
            position: "absolute",
            left: `${tile.x * 100}%`,
            top: `${tile.y * 100}%`,
            width: `${TILE_WIDTH_PCT}%`,
            zIndex: selectedKey === tile.key ? 30 : 10,
            opacity: dimKeys?.has(tile.key) && selectedKey !== tile.key ? 0.45 : 1,
          };
          const body = (
            <span className="relative flex flex-col items-center">
              <span
                className={`relative flex aspect-square w-full items-center justify-center rounded-full ${
                  editable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
                }`}
                style={{
                  border: `3px ${respawn ? "dashed" : "solid"} ${ring}`,
                  background: owner ? `${owner}55` : "rgba(10,12,14,0.72)",
                  boxShadow: [
                    mine ? "0 0 0 3px rgba(255,215,0,0.75)" : "",
                    selectedKey === tile.key ? "0 0 0 3px #fff" : "",
                    "0 2px 6px rgba(0,0,0,0.6)",
                  ]
                    .filter(Boolean)
                    .join(", "),
                }}
              >
                {flashKeys?.has(tile.key) && (
                  <span
                    className="absolute inset-[-6px] animate-ping rounded-full border-2"
                    style={{ borderColor: ring }}
                  />
                )}
                {icon ? (
                  <img
                    src={icon}
                    alt=""
                    className="pointer-events-none h-[72%] w-[72%] object-contain"
                    draggable={false}
                    loading="lazy"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.visibility = "hidden";
                    }}
                  />
                ) : (
                  <span className="text-osrs-parchment text-[10px] font-bold">
                    {respawn ? "R" : tile.label.slice(0, 2)}
                  </span>
                )}
              </span>
              {!respawn && (
                <span className="-mt-1.5">
                  <DefensePips defense={tile.defense} max={maxDefense} />
                </span>
              )}
              {/* The name hangs under the tile, capped to the gap to the next
                tile over so a dense cluster truncates instead of overlapping. */}
              <span
                className="pointer-events-none absolute left-1/2 top-full block -translate-x-1/2 truncate rounded bg-black/55 px-1 text-center leading-tight text-white/90"
                style={{ width: "165%", fontSize: "clamp(7px, 0.62vw, 11px)" }}
              >
                {tile.label}
              </span>
            </span>
          );

          if (editable) {
            return (
              <button
                key={tile.key}
                type="button"
                className="-translate-x-1/2 -translate-y-[36%] touch-none"
                style={anchor}
                aria-label={t("{tile}: drag to move, click to edit", { tile: tile.label })}
                onPointerDown={(e) => {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                  drag.current = { key: tile.key, moved: false };
                }}
                onPointerMove={(e) => {
                  if (!drag.current || drag.current.key !== tile.key) return;
                  const at = positionFor(e.clientX, e.clientY);
                  if (!at) return;
                  drag.current.moved = true;
                  onMove?.(tile.key, at.x, at.y);
                }}
                onPointerUp={() => {
                  const d = drag.current;
                  drag.current = null;
                  if (d && !d.moved) onSelect?.(tile.key);
                }}
              >
                {body}
              </button>
            );
          }
          if (coarse || !renderCard) {
            return (
              <button
                key={tile.key}
                type="button"
                className="-translate-x-1/2 -translate-y-[36%]"
                style={anchor}
                onClick={() => onSelect?.(tile.key)}
                aria-label={tile.label}
              >
                {body}
              </button>
            );
          }
          return (
            <HoverCard
              key={tile.key}
              className="-translate-x-1/2 -translate-y-[36%]"
              style={anchor}
              width={300}
              content={renderCard(tile.key)}
            >
              <span
                role="button"
                tabIndex={0}
                onClick={() => onSelect?.(tile.key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onSelect?.(tile.key);
                }}
                aria-label={tile.label}
              >
                {body}
              </span>
            </HoverCard>
          );
        })}
      </div>
    </div>
  );
}
