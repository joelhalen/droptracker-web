/**
 * Pure helpers for the Data API usage dashboard (/admin/api-keys). Kept out of
 * the components so they can be tested without React.
 */

/** Windows the dashboard offers. The backend clamps to 1..168 anyway. */
export const USAGE_HOURS = [1, 24, 72, 168] as const;
export type UsageHours = (typeof USAGE_HOURS)[number];

/** `?hours=` as one of the offered windows; anything else falls back to 24. */
export function parseUsageHours(raw: string | string[] | undefined): UsageHours {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return (USAGE_HOURS as readonly number[]).includes(value) ? (value as UsageHours) : 24;
}

export function hoursLabel(hours: number): string {
  if (hours < 24) return `${hours}h`;
  return hours % 24 === 0 ? `${hours / 24}d` : `${hours}h`;
}

/** 1,284 / 12.9K / 4.2M — the stat-tile style. Under 10,000 stays in full. */
export function compact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs < 10_000) return Math.round(value).toLocaleString("en-US");
  const units: [number, string][] = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [size, suffix] of units) {
    if (abs >= size) {
      const scaled = value / size;
      return `${scaled >= 100 ? Math.round(scaled) : scaled.toFixed(1).replace(/\.0$/, "")}${suffix}`;
    }
  }
  return String(value);
}

/** A 0..1 share as a percentage, keeping small non-zero shares visible. */
export function pct(share: number | null | undefined): string {
  if (share == null || !Number.isFinite(share) || share <= 0) return "0%";
  const value = share * 100;
  if (value < 0.1) return "<0.1%";
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`;
}

/** Milliseconds as a short duration: 840ms / 3.2s / 4.5m / 2.1h. */
export function duration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = s / 60;
  if (m < 60) return `${m.toFixed(1)}m`;
  return `${(m / 60).toFixed(1)}h`;
}

/** Error share of a count; "—" when there were no requests. */
export function errorRate(errors: number, requests: number): string {
  if (!requests) return "—";
  return pct(errors / requests);
}

/** Tone for an HTTP status: 5xx is ours, 429 is a budget, other 4xx the caller's. */
export function statusTone(status: number | string): "ok" | "limited" | "client" | "server" {
  const code = Number(status);
  if (code >= 500) return "server";
  if (code === 429) return "limited";
  if (code >= 400) return "client";
  return "ok";
}

/** Where an owner's name links: the group page, or the admin user lookup. */
export function ownerHref(
  ownerType: string | null | undefined,
  ownerId: number | null | undefined,
): string | null {
  // ownerId 0 is a real user id (the owner's own account) — never truthiness-test it.
  if (ownerId == null) return null;
  if (ownerType === "group") return `/groups/${ownerId}`;
  if (ownerType === "user") return `/admin/users?userId=${ownerId}`;
  return null;
}

export function ownerLabel(
  ownerType: string | null | undefined,
  ownerId: number | null | undefined,
  ownerName: string | null | undefined,
): string {
  if (ownerType === "global") return "Global key";
  const kind = ownerType === "user" ? "user" : "group";
  if (ownerName) return ownerName;
  return ownerId == null ? `unknown ${kind}` : `${kind} ${ownerId}`;
}

/** "GET /v2/groups/379/players?include=quests" — what the caller sent. */
export function requestLine(f: { method?: string; path?: string; query?: string | null }): string {
  const query = f.query ? `?${f.query}` : "";
  return `${f.method ?? "GET"} ${f.path ?? ""}${query}`;
}

/** Unix seconds as "Dec 10, 14:02 UTC" — admin views are read in UTC. */
export function utcStamp(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  if (Number.isNaN(d.getTime())) return "—";
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${month} ${d.getUTCDate()}, ${hh}:${mm} UTC`;
}

/** Sorted [name, count] pairs from a count map, largest first. */
export function rankCounts(counts: Record<string, number> | undefined, limit?: number) {
  const rows = Object.entries(counts ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return limit == null ? rows : rows.slice(0, limit);
}

/** Clean y-axis ticks for a column chart: 0, then up to 4 round steps. */
export function niceTicks(max: number): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0];
  const rough = max / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough;
  const ticks: number[] = [];
  for (let v = 0; v <= max + step * 0.0001; v += step) ticks.push(Math.round(v * 1000) / 1000);
  const last = ticks[ticks.length - 1] ?? 0;
  if (last < max) ticks.push(last + step);
  return ticks;
}
