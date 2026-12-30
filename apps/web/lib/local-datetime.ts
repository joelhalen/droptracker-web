/** `<input type="datetime-local">` arithmetic on the reader's own calendar. */

/** Seven days later at the same clock time, also across a clock change. */
export function addWeek(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(value);
  if (!m) return value;
  const day = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 7));
  return `${day.toISOString().slice(0, 10)}T${m[4]}`;
}
