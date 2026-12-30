"use client";

/**
 * Date range picker for the loot tracker: a month of days to click a start and
 * an end on. It opens in the page flow, under the toolbar, because the profile
 * window it sits in clips anything that floats out of it.
 */
import { useEffect, useState } from "react";
import type { LootRange } from "@droptracker/api-types";
import { Button } from "@/components/ui";
import { intlLocale } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/players";
import {
  addDays,
  lootToday,
  monthGrid,
  partitionOf,
  pickLootDay,
  shiftPartition,
  type LootDraft,
} from "@/lib/loot-period";

const NAV_CLASS =
  "hover:bg-osrs-bronze/30 rounded px-2.5 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-30";

export function LootCalendar({
  id,
  month,
  earliest,
  range,
  busy,
  onPickMonth,
  onPickRange,
  onClose,
}: {
  id: string;
  /** YYYYMM the calendar opens on. */
  month: number;
  /** YYYYMM of the player's first tracked drop. */
  earliest: number;
  /** The range on screen, if any. */
  range: LootRange | null;
  busy: boolean;
  onPickMonth: (partition: number) => void;
  onPickRange: (range: LootRange) => void;
  onClose: () => void;
}) {
  const t = useT();
  const locale = t.locale === "nl" ? intlLocale(t.locale) : "en-GB";
  const today = lootToday();
  const newest = partitionOf(today);
  const [view, setView] = useState(month);
  const [draft, setDraft] = useState<LootDraft | null>(range);

  // On the document: focus is still on the button that opened this.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const label = (day: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
  const longLabel = (day: string) => label(day, { day: "numeric", month: "long", year: "numeric" });
  const firstOfView = `${Math.floor(view / 100)}-${String(view % 100).padStart(2, "0")}-01`;
  const lastDay = draft ? (draft.end ?? draft.start) : null;
  // 2024-01-01 was a Monday.
  const weekdays = Array.from({ length: 7 }, (_, i) => label(addDays("2024-01-01", i), { weekday: "short" }));

  return (
    <div
      id={id}
      role="group"
      aria-label={t("Choose dates")}
      className="border-osrs-bronze/40 bg-osrs-surface-2/70 mb-3 w-full max-w-xs rounded-lg border p-3"
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          className={NAV_CLASS}
          aria-label={t("Previous month")}
          disabled={view <= earliest}
          onClick={() => setView(shiftPartition(view, -1))}
        >
          ‹
        </button>
        <button
          type="button"
          className="hover:text-osrs-gold-bright text-sm font-medium underline decoration-dotted underline-offset-4 disabled:opacity-50"
          title={t("Show the whole month")}
          disabled={busy}
          onClick={() => onPickMonth(view)}
        >
          {label(firstOfView, { month: "long", year: "numeric" })}
        </button>
        <button
          type="button"
          className={NAV_CLASS}
          aria-label={t("Next month")}
          disabled={view >= newest}
          onClick={() => setView(shiftPartition(view, 1))}
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 text-center">
        {weekdays.map((name) => (
          <span key={name} aria-hidden className="text-osrs-parchment-dark/50 pb-1 text-[10px]">
            {name}
          </span>
        ))}
        {monthGrid(view).map((day, i) => {
          if (!day) return <span key={`pad-${i}`} />;
          const edge = draft != null && (day === draft.start || day === draft.end);
          const inside = draft != null && lastDay != null && day >= draft.start && day <= lastDay;
          return (
            <button
              key={day}
              type="button"
              disabled={day > today}
              aria-label={longLabel(day)}
              aria-pressed={inside}
              aria-current={day === today ? "date" : undefined}
              onClick={() => setDraft(pickLootDay(draft, day))}
              className={`h-9 text-sm tabular-nums disabled:cursor-not-allowed disabled:opacity-30 ${
                edge
                  ? "bg-osrs-gold text-osrs-brown-dark rounded font-bold"
                  : inside
                    ? "bg-osrs-bronze/40"
                    : "enabled:hover:bg-osrs-bronze/30 rounded"
              } ${day === today && !edge ? "text-osrs-gold-bright font-semibold" : ""}`}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
        {[
          { days: 7, text: t("Last 7 days") },
          { days: 30, text: t("Last 30 days") },
        ].map(({ days, text }) => (
          <button
            key={days}
            type="button"
            disabled={busy}
            onClick={() => onPickRange({ start: addDays(today, 1 - days), end: today })}
            className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 rounded-full border px-2.5 py-1 disabled:opacity-50"
          >
            {text}
          </button>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-osrs-parchment-dark/70 text-xs" role="status">
          {!draft
            ? t("Pick a start day")
            : draft.end == null
              ? t("Now pick an end day")
              : t("Days run on UTC time")}
        </span>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" type="button" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            size="sm"
            type="button"
            disabled={busy || draft?.end == null}
            onClick={() => {
              if (draft?.end != null) onPickRange({ start: draft.start, end: draft.end });
            }}
          >
            {t("Apply")}
          </Button>
        </div>
      </div>
    </div>
  );
}
