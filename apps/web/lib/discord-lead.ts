/** How long before its start a Discord event appears: stored in minutes, set in
 * minutes, hours or days. Limits: 5 minutes to 7 days, as on the backend. */
export const DEFAULT_DISCORD_LEAD = 10;

export const LEAD_UNITS = {
  minutes: { minutes: 1, min: 5, max: 10_080 },
  hours: { minutes: 60, min: 1, max: 168 },
  days: { minutes: 1440, min: 1, max: 7 },
} as const;
export type LeadUnit = keyof typeof LEAD_UNITS;

export function leadUnit(minutes: number): LeadUnit {
  if (minutes % 1440 === 0) return "days";
  return minutes % 60 === 0 ? "hours" : "minutes";
}

/** A number in some unit → minutes, kept inside the limits. */
export function toLeadMinutes(amount: number, unit: LeadUnit): number {
  const { minutes, min, max } = LEAD_UNITS[unit];
  return Math.min(Math.max(Math.round(amount) || min, min), max) * minutes;
}
