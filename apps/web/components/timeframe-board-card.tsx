"use client";

import { useMemo, useState, useTransition } from "react";
import { generateTimeframeBoard } from "@/app/(site)/(admin)/groups/[id]/settings/actions";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Button, Input } from "@/components/ui";
import { SettingsSubheading } from "@/components/settings-section";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/players";

/** Earliest day any loot data exists (rollup epoch, backend-enforced too). */
const MIN_DATE = "2024-10-01";

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Custom-timeframe lootboard generator. Rendered at the bottom of the
 * "Lootboard" section of the settings page, as a block of that section.
 *
 * Leaders pick an inclusive start/end date and get a shareable PNG rendered
 * from the same pipeline as the scheduled boards. Recent ranges come from the
 * Redis daily cache; older ranges from the hourly rollup — months whose
 * historical backfill hasn't landed yet are refused with a friendly message
 * from the backend, which is surfaced verbatim here.
 */
export function TimeframeBoardPanel({ groupId }: { groupId: number }) {
  const t = useT();
  const today = useMemo(isoToday, []);
  const [startDate, setStartDate] = useState(isoDaysAgo(7));
  const [endDate, setEndDate] = useState(today);
  const [result, setResult] = useState<{ url: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const invalidReason = useMemo(() => {
    if (!startDate || !endDate) return t("Pick both dates.");
    if (startDate > endDate) return t("Start date must be on or before the end date.");
    if (endDate > today) return t("End date cannot be in the future.");
    if (startDate < MIN_DATE) return t("No loot data exists before {date}.", { date: MIN_DATE });
    return null;
  }, [startDate, endDate, today, t]);

  const onGenerate = () => {
    if (invalidReason) {
      setError(invalidReason);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await generateTimeframeBoard(groupId, startDate, endDate);
        setResult({ url: res.url, label: `${res.start_date} → ${res.end_date}` });
      } catch (err) {
        setResult(null);
        setError(getErrorMessage(err, t("Couldn't generate the board. Please try again.")));
      }
    });
  };

  return (
    <div>
      <SettingsSubheading hint={t("Generate a shareable lootboard image covering any date range — for events, competitions, or a look back. Uses your group's configured board style.")}>
        {t("Custom timeframe lootboard")}
      </SettingsSubheading>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="block text-sm font-medium">{t("Start date")}</span>
          <Input
            type="date"
            value={startDate}
            min={MIN_DATE}
            max={endDate || today}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1"
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium">{t("End date")}</span>
          <Input
            type="date"
            value={endDate}
            min={startDate || MIN_DATE}
            max={today}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1"
          />
        </label>
        <Button
          variant="secondary"
          onClick={onGenerate}
          disabled={pending || Boolean(invalidReason)}
          className="rounded-lg"
        >
          {pending ? t("Generating…") : t("Generate board")}
        </Button>
      </div>

      {invalidReason && !pending && (
        <p className="text-osrs-parchment-dark/60 mt-2 text-xs">{invalidReason}</p>
      )}
      {error && (
        <div className="mt-3">
          <Alert variant="error">{error}</Alert>
        </div>
      )}

      {result && (
        <div className="mt-4">
          <p className="text-osrs-parchment-dark/70 mb-2 text-xs">
            {rich(
              t,
              "Board for <b>{range}</b> — <a>open full size ↗</a>",
              {
                b: (c) => <span className="font-medium">{c}</span>,
                a: (c) => (
                  <a
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-osrs-gold-bright hover:underline"
                  >
                    {c}
                  </a>
                ),
              },
              { range: result.label },
            )}
          </p>
          {/* Plain <img>: the PNG lives on the external image host. */}
          <img
            src={result.url}
            alt={t("Lootboard {range}", { range: result.label })}
            className="border-osrs-bronze/30 w-full max-w-2xl rounded-lg border"
          />
        </div>
      )}
    </div>
  );
}
