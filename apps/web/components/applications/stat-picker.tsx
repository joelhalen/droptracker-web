"use client";

/** Find something about the applicant's account to ask for. */
import { useEffect, useState } from "react";
import type { ApplicationStat } from "@droptracker/api-types";
import { Button, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/groups";
import { searchStats } from "@/app/(site)/(admin)/groups/[id]/applications/actions";

export function StatPicker({
  groupId,
  used,
  disabled,
  onPick,
}: {
  groupId: number;
  used: string[];
  disabled: boolean;
  onPick: (stat: ApplicationStat) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; stats: ApplicationStat[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let stale = false;
    const timer = setTimeout(
      async () => {
        const res = await searchStats(groupId, query).catch(() => null);
        if (stale) return;
        if (res?.ok) {
          setFound({ query, stats: res.value });
          setError(null);
        } else setError(res?.message ?? t("That didn't work. Please try again."));
      },
      query ? 250 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, query, groupId, t]);

  if (!open)
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {t("Add an account question")}
      </Button>
    );

  const groups = new Map<string, ApplicationStat[]>();
  for (const s of (found?.stats ?? []).filter((x) => !used.includes(x.key)))
    groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
  return (
    <div className="border-osrs-gold/40 w-full space-y-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-osrs-parchment text-sm font-medium">
          {t("What would you like to know?")}
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          {t("Close")}
        </Button>
      </div>
      <Input
        type="search"
        className="w-full"
        autoFocus
        maxLength={60}
        aria-label={t("Search")}
        placeholder={t("Total level, EHB, Zulrah, Twisted bow…")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && <p className="text-osrs-red text-xs">{error}</p>}
      <div className="max-h-64 space-y-3 overflow-y-auto" aria-live="polite">
        {[...groups].map(([name, stats]) => (
          <div key={name}>
            <p className="text-osrs-parchment-dark/60 text-xs font-semibold">{t(name)}</p>
            <ul>
              {stats.map((s) => (
                <li key={s.key}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onPick(s)}
                    className="hover:bg-osrs-bronze/20 w-full rounded px-2 py-1 text-left text-sm"
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!found && !error && (
          <p className="text-osrs-parchment-dark/60 text-xs">{t("Loading…")}</p>
        )}
        {found && groups.size === 0 && (
          <p className="text-osrs-parchment-dark/60 text-xs">{t("Nothing found.")}</p>
        )}
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("Search for an item to ask whether it's in their collection log.")}
      </p>
    </div>
  );
}
