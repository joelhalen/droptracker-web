/** Pure helpers behind the "Discord server" forms (tested without a browser). */
import type { DiscordServerChannel, DiscordServerField } from "@droptracker/api-types";

const TEXT = new Set([0, 5]);
const VOICE = new Set([2, 13]);
const CATEGORY = 4;

export const DURATION_UNITS = [
  { seconds: 86400, label: "days" },
  { seconds: 3600, label: "hours" },
  { seconds: 60, label: "minutes" },
  { seconds: 1, label: "seconds" },
] as const;

/** The largest unit that shows this many seconds as a whole number. */
export function durationUnit(seconds: number): number {
  if (!seconds) return 60;
  return DURATION_UNITS.find((u) => seconds % u.seconds === 0)?.seconds ?? 1;
}

/** Channels a field may use, in the order Discord lists them, with their
 * category's name. Text channels unless the field says otherwise. */
export function channelsFor(
  channels: DiscordServerChannel[],
  kind: string | undefined,
  { any = false }: { any?: boolean } = {},
): { id: string; label: string; category: string | null }[] {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const fits = (type: number | null) => {
    if (type === null) return false;
    if (any || kind === "any") return type !== CATEGORY;
    if (kind === "category") return type === CATEGORY;
    if (kind === "voice") return VOICE.has(type);
    if (kind === "voice_or_category") return VOICE.has(type) || type === CATEGORY;
    return TEXT.has(type);
  };
  const parentPos = (c: DiscordServerChannel) =>
    c.parent_id ? (byId.get(c.parent_id)?.position ?? 0) + 1 : 0;
  return channels
    .filter((c) => fits(c.type))
    .sort((a, b) => parentPos(a) - parentPos(b) || (a.position ?? 0) - (b.position ?? 0))
    .map((c) => ({
      id: c.id,
      label: `${VOICE.has(c.type ?? -1) ? "🔊 " : c.type === CATEGORY ? "" : "#"}${c.name ?? c.id}`,
      category: (c.parent_id ? byId.get(c.parent_id)?.name : null) ?? null,
    }));
}

/** What gets sent for a field: an emptied number box means its default. */
export function cleanValue(field: DiscordServerField, value: unknown): unknown {
  if (["int", "float", "duration", "color"].includes(field.type))
    return value === "" || value === null || Number.isNaN(Number(value))
      ? (field.default ?? 0)
      : Number(value);
  if (field.type === "group" && value && typeof value === "object")
    return cleanObject(field.fields ?? [], value as Record<string, unknown>);
  if (field.type === "list" && Array.isArray(value))
    return value.map((row) => cleanObject(field.fields ?? [], row as Record<string, unknown>));
  return value;
}

function cleanObject(fields: DiscordServerField[], value: Record<string, unknown>) {
  const out = { ...value };
  for (const f of fields) if (f.key in out) out[f.key] = cleanValue(f, out[f.key]);
  return out;
}

/** JSON with sorted keys: the server doesn't promise their order. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );

/** Only the top-level settings that differ from what was loaded, so saving
 * one never writes over another that somebody changed elsewhere. */
export function changedSettings(
  fields: DiscordServerField[],
  before: Record<string, unknown>,
  now: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const next = cleanValue(f, now[f.key]);
    if (canonical(next) !== canonical(before[f.key])) out[f.key] = next;
  }
  return out;
}

/** A new row for a list setting. */
export function blankRow(fields: DiscordServerField[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((f) => [f.key, f.default ?? null]));
}

/** "welcome.message: too long" -> "Welcome message, Message: too long". */
export function friendlyError(fields: DiscordServerField[], message: string): string {
  const m = /^([a-z_]+(?:\[\d+\])?(?:\.[a-z_]+(?:\[\d+\])?)*): ([\s\S]+)$/.exec(message);
  if (!m) return message;
  const labels: string[] = [];
  let level: DiscordServerField[] | undefined = fields;
  for (const part of m[1]!.split(".")) {
    const [, key, row] = /^([a-z_]+)(?:\[(\d+)\])?$/.exec(part) ?? [];
    const f: DiscordServerField | undefined = level?.find((x) => x.key === key);
    if (!f) return message;
    labels.push(row === undefined ? f.label : `${f.label} ${Number(row) + 1}`);
    level = f.fields;
  }
  return `${labels.join(", ")}: ${m[2]}`;
}
