/**
 * Where a hover card opens and how tall it may grow (bug #262).
 *
 * The card used to cap itself at a flat 80vh wherever it opened, so a card
 * opened halfway down the page ran off the bottom of the window. Page scroll
 * closes the card, so the part below the fold could not be reached at all.
 * The cap is now the room actually left on the side the card opens on, and the
 * body scrolls inside that.
 */

export type HoverCardRect = { top: number; bottom: number; left: number };
export type HoverCardViewport = { width: number; height: number };
export type HoverCardPlacement = {
  left: number;
  /** Set when the card opens below the trigger. */
  top?: number;
  /** Set when the card opens above the trigger (distance from the viewport bottom). */
  bottom?: number;
  /** Tallest the card body may be before it scrolls. */
  maxHeight: number;
};

/** Below this much room under the trigger, the card opens on whichever side has more. */
export const MIN_SPACE_BELOW = 280;
/** Never squeeze a card shorter than this, even in a tiny window. */
export const MIN_CARD_HEIGHT = 160;

export function placeHoverCard(
  rect: HoverCardRect,
  viewport: HoverCardViewport,
  width: number,
  edgeGap: number,
  anchorGap: number,
): HoverCardPlacement {
  const left = Math.min(
    Math.max(rect.left, edgeGap),
    Math.max(edgeGap, viewport.width - width - edgeGap),
  );
  const roomBelow = viewport.height - rect.bottom - anchorGap - edgeGap;
  const roomAbove = rect.top - anchorGap - edgeGap;
  const below = roomBelow >= MIN_SPACE_BELOW || roomBelow >= roomAbove;
  const room = below ? roomBelow : roomAbove;
  const maxHeight = Math.max(MIN_CARD_HEIGHT, Math.floor(room));
  // Flush against the trigger: the wrapper's padding draws the gap.
  return below
    ? { left, top: rect.bottom, maxHeight }
    : { left, bottom: viewport.height - rect.top, maxHeight };
}
