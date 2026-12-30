"use client";

/** "Shortly before it starts" for a Discord event: how long before. Stored in
 * minutes; shown in the biggest unit that fits. Shared by guided setup and the
 * Discord tab. Bounds match the backend's services/event_scheduled_events.py. */
import { useState } from "react";
import { QuantityInput } from "@/components/quantity-input";
import { LEAD_UNITS, leadUnit, toLeadMinutes, type LeadUnit } from "@/lib/discord-lead";
import { useT } from "@/lib/i18n/areas/events";

export { DEFAULT_DISCORD_LEAD } from "@/lib/discord-lead";

const box =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1 text-sm outline-none";

export function DiscordEventLead({
  minutes,
  onChange,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<LeadUnit | null>(null);
  // A unit picked by hand stays while it still divides evenly.
  const unit = picked && minutes % LEAD_UNITS[picked].minutes === 0 ? picked : leadUnit(minutes);
  const { minutes: size, min, max } = LEAD_UNITS[unit];
  return (
    <div className="ml-5 flex flex-wrap items-center gap-2 text-xs">
      <QuantityInput
        value={minutes / size}
        min={min}
        max={max}
        commitOn="blur"
        onChange={(n) => onChange(toLeadMinutes(n, unit))}
        aria-label={t("How long before the start")}
        className={`${box} w-20`}
      />
      <select
        value={unit}
        aria-label={t("Unit")}
        onChange={(e) => {
          const next = e.target.value as LeadUnit;
          setPicked(next);
          onChange(toLeadMinutes(minutes / size, next));
        }}
        className={box}
      >
        <option value="minutes">{t("minutes")}</option>
        <option value="hours">{t("hours")}</option>
        <option value="days">{t("days")}</option>
      </select>
      <span className="text-osrs-parchment-dark/70">{t("before the start")}</span>
    </div>
  );
}
