import { msg } from "@/lib/i18n";

/**
 * How a clan's in-game announcement card looks (suggestion #319): its colour
 * and icon, and what the plugin makes of them, for the composer's preview.
 *
 * Mirrors `services/announcement_style.py` in the backend, which decides what
 * is really sent, and the plugin's PopupPaint colours. Both test suites check
 * the same example colours.
 */

/** The plugin's card kinds an announcement can use, in picker order. Every
 * plugin that shows announcements draws these; any other colour needs a newer
 * one, and older ones fall back to the closest of these. */
export const CARD_COLORS = [
  { kind: "STARTED", hex: "#3d9be9", label: msg("Blue") },
  { kind: "COMPLETE", hex: "#5fc86a", label: msg("Green") },
  { kind: "BOARD", hex: "#3fc9b6", label: msg("Teal") },
  { kind: "TILE", hex: "#e8c547", label: msg("Gold") },
  { kind: "LINE", hex: "#ff8c42", label: msg("Orange") },
  { kind: "BLACKOUT", hex: "#e83f6f", label: msg("Crimson") },
  { kind: "LEAD", hex: "#b06af0", label: msg("Purple") },
  { kind: "ENDED", hex: "#d8c9a3", label: msg("Parchment") },
  { kind: "PROGRESS", hex: "#a8a89e", label: msg("Grey") },
] as const;

export type CardColor = (typeof CARD_COLORS)[number];
export type CardKind = CardColor["kind"];

export const DEFAULT_CARD_COLOR: string = CARD_COLORS[0].hex;

/** An item whose sprite the card shows; the player's client draws it. */
export type CardIcon = { id: number; name: string };

export const CARD_ICONS: CardIcon[] = [
  { id: 1004, name: "Coins" },
  { id: 13190, name: "Old school bond" },
  { id: 22711, name: "Collection log" },
  { id: 12073, name: "Clue scroll (elite)" },
  { id: 2528, name: "Lamp" },
  { id: 3853, name: "Games necklace(8)" },
  { id: 8013, name: "Teleport to house" },
  { id: 964, name: "Skull" },
  { id: 4151, name: "Abyssal whip" },
  { id: 20997, name: "Twisted bow" },
  { id: 22325, name: "Scythe of vitur" },
  { id: 11920, name: "Dragon pickaxe" },
  { id: 6570, name: "Fire cape" },
  { id: 21295, name: "Infernal cape" },
  { id: 13342, name: "Max cape" },
  { id: 1042, name: "Blue partyhat" },
  { id: 1050, name: "Santa hat" },
  { id: 1057, name: "Red halloween mask" },
  { id: 1891, name: "Cake" },
  { id: 1917, name: "Beer" },
];

/** Item ids from here up are Leagues copies the backend refuses as icons. */
export const MAX_ICON_ITEM_ID = 40_000;

export const isHexColor = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

type Rgb = [number, number, number];

const INK: Rgb = [0x0b, 0x09, 0x06];
const MIN_LUMINANCE = 0.2;

const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The colour lightened until it reads on the card's dark panel. */
function readable(color: Rgb): Rgb {
  let out = color;
  for (let step = 1; luminance(out) < MIN_LUMINANCE; step++) {
    out = color.map((c) => Math.floor(c + ((255 - c) * step) / 20 + 0.5)) as Rgb;
  }
  return out;
}

const toHex = (color: Rgb) => `#${color.map((c) => c.toString(16).padStart(2, "0")).join("")}`;

/** What the plugin draws for a chosen colour. Half-typed hex = the default. */
export function cardColor(chosen: string): {
  /** The standard colour this is, or the closest one for a custom colour. */
  standard: CardColor;
  accent: string;
  custom: boolean;
} {
  const hex = isHexColor(chosen) ? chosen.toLowerCase() : DEFAULT_CARD_COLOR;
  const own = CARD_COLORS.find((c) => c.hex === hex);
  if (own) return { standard: own, accent: hex, custom: false };
  const color = readable(rgb(hex));
  const distance = (c: CardColor) =>
    rgb(c.hex).reduce((sum, v, i) => sum + (v - color[i]!) ** 2, 0);
  const standard = CARD_COLORS.reduce<CardColor>(
    (best, c) => (distance(c) < distance(best) ? c : best),
    CARD_COLORS[0],
  );
  return { standard, accent: toHex(color), custom: true };
}

/** The banner's shades, blended from the accent like the plugin does. */
export function cardShades(accent: string) {
  const a = rgb(accent);
  const mix = (b: Rgb, t: number) =>
    a.map((c, i) => Math.round(c * (1 - t) + b[i]! * t)) as Rgb;
  return {
    body: `linear-gradient(90deg, rgba(${mix(INK, 0.72).join(",")},0.94), rgba(${INK.join(",")},0.88))`,
    block: toHex(mix(INK, 0.55)),
    emblem: toHex(mix([255, 255, 255], 0.25)),
  };
}
