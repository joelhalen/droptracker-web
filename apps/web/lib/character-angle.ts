/**
 * The angle a character is looked at from: how a drag changes it, and how far
 * away the camera has to be for the character to fit at every angle.
 *
 * Pure geometry, no three.js, so it can be tested without a canvas.
 */
import { BASE_FOV, REFERENCE_HEIGHT } from "@/lib/character-framing";

/** In radians. `yaw` turns the character on the spot, `pitch` tips them towards the viewer. */
export type Angle = { yaw: number; pitch: number };

export const FRONT: Angle = { yaw: 0, pitch: 0 };
/** Three-quarter view: straight on hides the weapon, side-on hides the face. */
export const ANGLED: Angle = { yaw: Math.PI * 0.18, pitch: 0 };
export const SIDE: Angle = { yaw: Math.PI / 2, pitch: 0 };
export const BACK: Angle = { yaw: Math.PI, pitch: 0 };

/** Straight down on their head, or straight up from below, and no further. */
const MAX_PITCH = Math.PI / 2;

/** Radians per pixel dragged: about half a turn across the pop-up. */
const DRAG_SPEED = 0.01;

/** Radians per arrow key press. */
const KEY_STEP = Math.PI / 24;

function turned(angle: Angle, yaw: number, pitch: number): Angle {
  return {
    yaw: angle.yaw + yaw,
    pitch: Math.min(MAX_PITCH, Math.max(-MAX_PITCH, angle.pitch + pitch)),
  };
}

/** The angle after dragging by `dx`, `dy` px: the character follows the pointer. */
export function dragged(angle: Angle, dx: number, dy: number): Angle {
  return turned(angle, dx * DRAG_SPEED, dy * DRAG_SPEED);
}

/** The angle after an arrow key, or null for any other key. */
export function nudged(angle: Angle, key: string): Angle | null {
  switch (key) {
    case "ArrowLeft":
      return turned(angle, -KEY_STEP, 0);
    case "ArrowRight":
      return turned(angle, KEY_STEP, 0);
    case "ArrowUp":
      return turned(angle, 0, -KEY_STEP);
    case "ArrowDown":
      return turned(angle, 0, KEY_STEP);
    default:
      return null;
  }
}

/** Room left around the character at their widest. */
const PADDING = 1.04;

/** Where the profile viewer's camera stands (lib/character-framing.ts), so perspective matches. */
const DISTANCE = ((REFERENCE_HEIGHT / 2) / Math.tan((BASE_FOV * Math.PI) / 360)) * 1.9;

/**
 * Camera for a character whose farthest point is `reach` from the point they
 * turn about, in a frame of the given `aspect` (width / height). Whatever the
 * angle, nothing leaves the frame.
 */
export function frameAnyAngle(reach: number, aspect: number): { distance: number; fov: number } {
  const radius = Math.max(reach, 0.01) * PADDING;
  const distance = Math.max(DISTANCE, radius * 2);
  // Half the angle the whole sphere takes up, seen from the camera.
  const half = Math.asin(radius / distance);
  const vertical = aspect >= 1 ? half : Math.atan(Math.tan(half) / aspect);
  return { distance, fov: (vertical * 360) / Math.PI };
}
