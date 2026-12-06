"use client";

/**
 * The gear and inventory a personal best was set with, drawn the way the game
 * draws them: a 4x7 inventory grid and the equipment silhouette — and, when
 * the player's character model for that outfit is known, the character
 * itself beside them.
 *
 * Fetched on expand rather than with the page — most PB entries are never
 * opened, and pre-fetching every loadout on a profile with 90 personal bests
 * would be dozens of reads nobody looks at. The same panel serves the profile
 * grid and the leaderboards, so a time reads identically wherever it appears.
 */
import { useEffect, useState } from "react";
import { useImgUrl } from "@/lib/embed-host";
import type {
  LoadoutEntry,
  PersonalBestLoadout,
  PersonalBestModel,
} from "@droptracker/api-types";
import { CHARACTER_ASPECT, CharacterViewer } from "@/components/character-viewer";
import { ItemDbIcon } from "@/components/item-db-icon";
import { HoverCard } from "@/components/hover-card";
import { EmptyState, Skeleton } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/players";
import {
  EQUIPMENT_LAYOUT,
  SLOT,
  TILE_PX,
  slotTileUrl,
  type SlotName,
} from "@/lib/equipment";

/** Inventory is 28 slots as a 4-wide grid, exactly as in game. */
const INVENTORY_SLOTS = 28;
const INVENTORY_COLUMNS = 4;

// The silhouette itself lives in lib/ and is unit-tested — it is pure data, and
// getting it subtly wrong is invisible on screen. See lib/equipment.ts.


function formatQuantity(quantity: number): string {
  // The game's stack colouring: k above 100,000 and M above 10,000,000.
  if (quantity >= 10_000_000) return `${Math.floor(quantity / 1_000_000)}M`;
  if (quantity >= 100_000) return `${Math.floor(quantity / 1_000)}K`;
  return String(quantity);
}

function quantityTone(quantity: number): string {
  if (quantity >= 10_000_000) return "text-emerald-400";
  if (quantity >= 100_000) return "text-white";
  return "text-osrs-gold-bright";
}

/** The stack size, drawn over the sprite's top-left the way the game does. */
function Quantity({ quantity }: { quantity: number }) {
  if (quantity <= 1) return null;
  return (
    <span
      className={`pointer-events-none absolute top-0 left-0.5 font-mono text-[10px] leading-none ${quantityTone(quantity)}`}
      style={{ textShadow: "1px 1px 0 #000" }}
    >
      {formatQuantity(quantity)}
    </span>
  );
}

function itemTitle(entry: LoadoutEntry): string {
  return `${entry.name}${entry.quantity > 1 ? ` x${entry.quantity.toLocaleString()}` : ""}`;
}

/**
 * The sprite to draw for an entry.
 *
 * A stack of coins is not drawn with the one-coin sprite: the game swaps to a
 * larger pile as the stack grows, and each pile is a separate item id. The
 * backend resolves which one from the game cache's own thresholds (and only
 * swaps when that sprite actually exists), so this just prefers its answer and
 * falls back for responses that predate the field.
 */
function spriteId(entry: LoadoutEntry): number {
  return entry.display_item_id ?? entry.item_id;
}

/** Tooltip body: the item's name, and its stack size when it has one. */
function ItemTooltip({ entry }: { entry: LoadoutEntry }) {
  return (
    <div className="text-xs">
      <div className="text-osrs-parchment font-semibold">{entry.name}</div>
      {entry.quantity > 1 && (
        <div className="text-osrs-parchment-dark/70 mt-0.5">
          {entry.quantity.toLocaleString()}
        </div>
      )}
    </div>
  );
}

/**
 * One worn-equipment slot, drawn as the game draws it: the stone tile, with the
 * slot's own faint glyph when empty and the item sprite over a plain tile when
 * filled. The tile is a background image rather than a CSS box so it is the
 * actual interface sprite, not an approximation of it.
 *
 * A filled slot is wrapped in the site's shared HoverCard, which already solves
 * the parts that are easy to get wrong: hover on desktop, tap-to-toggle on
 * touch, close on Escape/scroll/resize, and a portal so the card is not clipped
 * by the panel. An empty slot is not interactive — there is nothing to name.
 */
function EquipmentSlot({ name, entry }: { name: SlotName; entry?: LoadoutEntry }) {
  const tile = (
    <span
      className="relative block"
      style={{
        width: TILE_PX,
        height: TILE_PX,
        backgroundImage: `url(${slotTileUrl(name, Boolean(entry))})`,
        backgroundSize: "100% 100%",
        // The tiles are 36px pixel art; never let the browser smooth them.
        imageRendering: "pixelated",
      }}
    >
      {entry && (
        <span className="absolute inset-0 flex items-center justify-center">
          <ItemDbIcon itemId={spriteId(entry)} size={32} />
        </span>
      )}
      {entry && <Quantity quantity={entry.quantity} />}
    </span>
  );

  if (!entry) {
    return (
      <div style={{ width: TILE_PX, height: TILE_PX }} aria-hidden>
        {tile}
      </div>
    );
  }

  return (
    <HoverCard width={200} content={<ItemTooltip entry={entry} />}>
      {/* Focusable so the name is reachable by keyboard, and labelled so a
       * screen reader announces the item rather than an unlabelled image. The
       * title stays as the no-JS fallback. */}
      <span
        tabIndex={0}
        role="img"
        aria-label={itemTitle(entry)}
        title={itemTitle(entry)}
        className="focus-visible:ring-osrs-gold inline-block cursor-help rounded-[2px] focus-visible:ring-2 focus-visible:outline-none"
      >
        {tile}
      </span>
    </HoverCard>
  );
}

/** An inventory cell — a plain recessed square, since the game draws no tile here. */
function InventorySlot({ entry }: { entry?: LoadoutEntry }) {
  if (!entry) {
    return (
      <div
        className="border-osrs-bronze/15 rounded-sm border bg-black/20"
        style={{ width: TILE_PX, height: TILE_PX }}
        aria-hidden
      />
    );
  }
  return (
    <HoverCard width={200} content={<ItemTooltip entry={entry} />}>
      <span
        tabIndex={0}
        role="img"
        aria-label={itemTitle(entry)}
        title={itemTitle(entry)}
        className="border-osrs-bronze/25 focus-visible:ring-osrs-gold relative flex cursor-help items-center justify-center rounded-sm border bg-black/30 focus-visible:ring-2 focus-visible:outline-none"
        style={{ width: TILE_PX, height: TILE_PX }}
      >
        <ItemDbIcon itemId={spriteId(entry)} size={32} />
        <Quantity quantity={entry.quantity} />
      </span>
    </HoverCard>
  );
}

/** Width of the character column; a portrait at this size sits level with the worn-gear panel. */
const CHARACTER_WIDTH_PX = 150;

/**
 * The character as it looked for this time: the interactive model while its
 * file is still stored, else the still the notification path rendered (models
 * are pruned as outfits churn; renders are not). Captioned by provenance — a
 * client that sent its outfit with the kill is exact, an older one leaves the
 * server's most recent outfit standing in, and the two must not read the same.
 */
function CharacterPanel({ model }: { model: PersonalBestModel }) {
  // The still is a stored render; under the Activity it must be proxied.
  const t = useT();
  const imgUrl = useImgUrl();
  const exact = model.source === "kill";
  const caption = exact ? t("As worn for this kill") : t("Most recent outfit at the time");
  const hint = exact
    ? t("The plugin recorded this outfit at the moment of the kill.")
    : t("This client did not send its outfit with the kill, so this is the last outfit the server had received for the player before it.");
  return (
    <div className="flex flex-col items-center" style={{ width: CHARACTER_WIDTH_PX }}>
      {model.has_model ? (
        <CharacterViewer
          playerId={model.player_id}
          fingerprint={model.fingerprint}
          hasPet={model.has_pet}
          maxWidth={CHARACTER_WIDTH_PX}
        />
      ) : model.image_url ? (
        <img
          src={imgUrl(model.image_url)}
          alt={t("Character as worn for this time")}
          className="w-full object-contain"
          style={{ aspectRatio: String(CHARACTER_ASPECT) }}
          loading="lazy"
        />
      ) : null}
      <span
        className="text-osrs-parchment-dark/50 mt-1 cursor-help text-center text-[11px] leading-tight"
        title={hint}
      >
        {caption}
      </span>
    </div>
  );
}

function bySlot(entries: LoadoutEntry[]): Map<number, LoadoutEntry> {
  return new Map(entries.map((e) => [e.slot, e]));
}

function EquipmentPanel({ entries }: { entries: LoadoutEntry[] }) {
  const slots = bySlot(entries);
  return (
    <div
      className="border-osrs-bronze/20 inline-grid grid-cols-3 gap-1 rounded-sm border bg-black/25 p-2"
      // Fixed columns: the panel is pixel art at a fixed size, so letting the
      // grid stretch would blur the tiles.
      style={{ gridTemplateColumns: `repeat(3, ${TILE_PX}px)` }}
    >
      {EQUIPMENT_LAYOUT.flat().map((name, i) =>
        name === null ? (
          <div key={`gap-${i}`} style={{ width: TILE_PX, height: TILE_PX }} aria-hidden />
        ) : (
          <EquipmentSlot key={name} name={name} entry={slots.get(SLOT[name])} />
        ),
      )}
    </div>
  );
}

function InventoryPanel({ entries }: { entries: LoadoutEntry[] }) {
  const slots = bySlot(entries);
  return (
    <div
      className="border-osrs-bronze/20 inline-grid gap-1 rounded-sm border bg-black/25 p-2"
      style={{ gridTemplateColumns: `repeat(${INVENTORY_COLUMNS}, ${TILE_PX}px)` }}
    >
      {Array.from({ length: INVENTORY_SLOTS }, (_, i) => (
        <InventorySlot key={i} entry={slots.get(i)} />
      ))}
    </div>
  );
}

export function PbLoadout({ pbId }: { pbId: number }) {
  const t = useT();
  const [data, setData] = useState<PersonalBestLoadout | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    fetch(`/api/personal-bests/${pbId}/loadout`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json: PersonalBestLoadout) => {
        if (cancelled) return;
        setData(json);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [pbId]);

  if (state === "loading") {
    return <Skeleton className="h-40 w-full" />;
  }
  if (state === "error") {
    return <EmptyState title={t("Could not load the gear for this time.")} />;
  }
  if (!data?.has_loadout) {
    return (
      <EmptyState
        title={t("No gear recorded")}
        // Worth explaining: most existing personal bests predate the feature,
        // so an empty panel is expected rather than a fault.
        hint={t("Gear is captured when a personal best is set, so times set before this feature — or by players who opted out — have none.")}
      />
    );
  }

  return (
    <div className="flex flex-wrap gap-6">
      {data.model && (
        <div>
          <h4 className="text-osrs-parchment-dark/60 mb-2 text-xs tracking-wide uppercase">
            {t("Character")}
          </h4>
          <CharacterPanel model={data.model} />
        </div>
      )}
      <div>
        <h4 className="text-osrs-parchment-dark/60 mb-2 text-xs tracking-wide uppercase">{t("Worn")}</h4>
        <EquipmentPanel entries={data.equipment} />
      </div>
      <div>
        <h4 className="text-osrs-parchment-dark/60 mb-2 text-xs tracking-wide uppercase">{t("Inventory")}</h4>
        <InventoryPanel entries={data.inventory} />
      </div>
    </div>
  );
}
