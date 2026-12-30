"use client";

/** "Shortly before it starts" for a Discord event: how many minutes before.
 * Shared by guided setup and the Discord tab. Bounds match the backend's
 * services/event_scheduled_events.py. */
import { QuantityInput } from "@/components/quantity-input";
import { useT } from "@/lib/i18n/areas/events";

export const DEFAULT_DISCORD_LEAD = 10;

export function DiscordEventLead({
  minutes,
  onChange,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
}) {
  const t = useT();
  return (
    <label className="ml-5 flex flex-wrap items-center gap-2 text-xs">
      <QuantityInput
        value={minutes}
        min={5}
        max={1440}
        commitOn="blur"
        onChange={onChange}
        className="border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-20 rounded border px-2 py-1 text-sm outline-none"
      />
      <span className="text-osrs-parchment-dark/70">{t("minutes before the start")}</span>
    </label>
  );
}
