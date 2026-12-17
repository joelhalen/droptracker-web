/**
 * Who may open the Wrapped capture page (app/wrapped-image). Server-only.
 *
 * `?k=` is the board-image token itself, for renderers on the prod box. The
 * video renderer runs on another machine, so it gets `?exp=&sig=` instead: an
 * expiring HMAC of one story, keyed by that token, minted by the API when it
 * hands out a render job. The token never leaves the box.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Must match disc services/wrapped_media.capture_signature. */
/** `subject` is a player id, or `g{groupId}` for a clan story. */
export function captureSignature(token: string, subject: number | string, year: number, exp: number): string {
  return createHmac("sha256", token).update(`wrapped-image:${subject}:${year}:${exp}`).digest("hex");
}

function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function captureAllowed(
  token: string | undefined,
  q: { k?: string; exp?: string; sig?: string },
  subject: number | string,
  year: number,
  nowSeconds: number,
): boolean {
  if (!token) return false;
  if (q.k) return sameHex(q.k, token);
  const exp = Number(q.exp);
  if (!q.sig || !Number.isInteger(exp) || exp < nowSeconds) return false;
  return sameHex(q.sig, captureSignature(token, subject, year, exp));
}
