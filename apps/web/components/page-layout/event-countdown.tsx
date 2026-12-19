"use client";
/**
 * Countdown on an event site's header (web186a): "Starts in 2d 4h" before the
 * event, "Ends in 5h 12m" while it runs, nothing once it is over. Ticks every
 * 30 s; renders nothing on the server so the static HTML never shows a stale
 * time.
 */
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/areas/events";

function span(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(m, 1)}m`;
}

export function EventCountdown({ startsAt, endsAt }: { startsAt: number | null; endsAt: number | null }) {
  const t = useT();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const id = window.setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => window.clearInterval(id);
  }, []);
  if (now == null) return null;
  let text: string | null = null;
  if (startsAt && now < startsAt) text = t("Starts in {time}", { time: span(startsAt - now) });
  else if (endsAt && now < endsAt) text = t("Ends in {time}", { time: span(endsAt - now) });
  if (!text) return null;
  return (
    <span className="border-osrs-gold/50 text-osrs-gold-bright inline-flex rounded-full border px-3 py-1 text-sm font-semibold tabular-nums">
      {text}
    </span>
  );
}
