import { notFound, redirect } from "next/navigation";
import type { ResolveCandidate } from "@droptracker/api-types";
import { api, ApiError } from "@/lib/api";
import { isNumericId, legacyRefId, type EntityKind } from "@/lib/slug";

/** Singular kind used by the `/resolve` API (vs. the plural URL path segment). */
export type ResolveKind = "group" | "player" | "npc" | "item";

/** Resolution of an id-or-slug URL segment: a concrete entity, or (group/player
 *  name collisions) a set of candidates for the disambiguation page. */
export type EntityRef =
  | { ambiguous: false; id: number; name?: string }
  | { ambiguous: true; candidates: ResolveCandidate[] };

/**
 * Turn an id-or-slug URL segment into an entity reference.
 *
 * - A numeric segment is an id (existing behaviour, no backend round-trip).
 * - A legacy XenForo `{Title}.{id}` ref carries its own id, so it resolves
 *   without a round-trip too. `next.config.ts` already 308s the XF shapes it
 *   knows about to the bare id URL, so this is the net for a shape that map
 *   misses: an unmapped XF link renders the right page instead of 404ing.
 * - A slug is resolved via `api.resolve`: a single match yields its id; several
 *   matches yield `ambiguous` + candidates; no match calls `notFound()`.
 */
export async function resolveRef(kind: ResolveKind, segment: string): Promise<EntityRef> {
  const decoded = decodeURIComponent(segment);
  if (isNumericId(decoded)) return { ambiguous: false, id: Number(decoded) };

  const legacyId = legacyRefId(decoded);
  if (legacyId !== null) return { ambiguous: false, id: legacyId };

  const result = await api.resolve(kind, decoded);
  if (result.match) return { ambiguous: false, id: result.match.id, name: result.match.name };
  if (result.candidates.length > 0) return { ambiguous: true, candidates: result.candidates };
  notFound();
}

/**
 * `resolveRef` for a page whose entity can be NAMED with digits only (players,
 * clans). A numeric segment is still an id first, so every existing id link
 * keeps its meaning; only when no entity has that id is the segment tried as a
 * name, so a hand-typed `/players/222019` reaches the player called "222019".
 * `load` is the page's own by-id fetch (it throws the API's 404).
 */
export async function resolveRefIdThenName(
  kind: "group" | "player",
  segment: string,
  load: (id: number) => Promise<unknown>,
): Promise<EntityRef> {
  const decoded = decodeURIComponent(segment);
  if (!isNumericId(decoded)) return resolveRef(kind, segment);
  const id = Number(decoded);
  try {
    await load(id);
    return { ambiguous: false, id };
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 404)) throw err;
  }
  const result = await api.resolve(kind, decoded);
  if (result.match) return { ambiguous: false, id: result.match.id, name: result.match.name };
  if (result.candidates.length > 0) return { ambiguous: true, candidates: result.candidates };
  notFound();
}

/**
 * For entity SUB-pages (e.g. `/groups/awesome-clan/lootboard`) that have no
 * disambiguation UI of their own: resolve the segment to a concrete id, or —
 * when the slug is ambiguous — redirect to the parent chooser at
 * `/{plural}/{segment}`. Always returns an id (redirect/notFound throw).
 */
export async function resolveIdOrRedirect(
  kind: ResolveKind,
  plural: EntityKind,
  segment: string,
): Promise<number> {
  const ref = await resolveRef(kind, segment);
  if (!ref.ambiguous) return ref.id;
  redirect(`/${plural}/${segment}`);
}

export type { ResolveCandidate };
