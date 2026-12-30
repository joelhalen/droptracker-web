"use client";

/** "+1 week" beside an end date: a week after the start when there is no end
 * yet, otherwise a week later than it is. */
import { addWeek } from "@/lib/local-datetime";
import { useT } from "@/lib/i18n/areas/events";

export function AddWeekButton({
  startsAt,
  endsAt,
  onChange,
}: {
  startsAt: string;
  endsAt: string;
  onChange: (endsAt: string) => void;
}) {
  const t = useT();
  const from = endsAt || startsAt;
  return (
    <button
      type="button"
      disabled={!from}
      onClick={() => onChange(addWeek(from))}
      title={endsAt ? t("Move the end a week later") : t("End a week after the start")}
      className="text-osrs-gold-bright mt-1 text-xs hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-40"
    >
      {t("+1 week")}
    </button>
  );
}
