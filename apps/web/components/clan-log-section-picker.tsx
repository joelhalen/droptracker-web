"use client";

/**
 * Config-editor input for `clan_log_sections`: which collection log pages a
 * clan's board counts. Grouped like the board, one collapsed row per category
 * so a hundred-odd sections stay scannable. The value is only what differs
 * from the default (see `formatSectionChoices`).
 */

import { useEffect, useMemo, useState } from "react";
import type { ClanLogSectionOption } from "@droptracker/api-types";
import { fetchClanLogSections } from "@/app/(site)/(admin)/groups/[id]/settings/actions";
import { Button, Checkbox } from "@/components/ui";
import {
  categoryLabel,
  formatSectionChoices,
  groupSectionOptions,
  shownSections,
} from "@/lib/clan-log";
import { useT } from "@/lib/i18n/areas/groups";

export function ClanLogSectionPicker({
  groupId,
  value,
  onChange,
  disabled = false,
}: {
  groupId: number;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [options, setOptions] = useState<ClanLogSectionOption[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchClanLogSections(groupId)
      .then((rows) => !cancelled && setOptions(rows))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  const groups = useMemo(() => groupSectionOptions(options ?? []), [options]);
  const shown = useMemo(() => shownSections(options ?? [], value), [options, value]);

  // Never editable without the list: saving would drop choices it can't show.
  if (failed || !options) {
    return (
      <p className="text-osrs-parchment-dark mt-1 text-sm">
        {failed ? t("The section list didn't load. Refresh the page to try again.") : t("Loading…")}
      </p>
    );
  }

  const set = (slugs: string[], on: boolean) => {
    const next = new Set(shown);
    for (const slug of slugs) {
      if (on) next.add(slug);
      else next.delete(slug);
    }
    onChange(formatSectionChoices(options, next));
  };
  const slots = options.reduce((n, o) => n + (shown.has(o.slug) ? o.total : 0), 0);

  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-osrs-parchment-dark">
          {t("{sections} of {total} sections on, {slots} slots", {
            sections: shown.size,
            total: options.length,
            slots,
          })}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onChange("")} disabled={disabled || value === ""}>
          {t("Back to the default sections")}
        </Button>
      </div>
      {groups.map((group) => {
        const slugs = group.options.map((o) => o.slug);
        const on = slugs.filter((s) => shown.has(s)).length;
        return (
          <details key={group.key} className="border-osrs-bronze/30 rounded-lg border">
            <summary className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="text-osrs-parchment font-medium">{categoryLabel(group.key, t)}</span>
              <span className="text-osrs-parchment-dark text-xs">
                {t("{on} of {total} on", { on, total: slugs.length })}
              </span>
            </summary>
            <div className="border-osrs-bronze/20 border-t px-3 py-2">
              <div className="mb-2 flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => set(slugs, true)}
                  disabled={disabled || on === slugs.length}
                >
                  {t("Turn all on")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => set(slugs, false)} disabled={disabled || on === 0}>
                  {t("Turn all off")}
                </Button>
              </div>
              <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {group.options.map((option) => (
                  <label key={option.slug} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox
                      checked={shown.has(option.slug)}
                      onChange={(e) => set([option.slug], e.target.checked)}
                      disabled={disabled}
                    />
                    <span className="min-w-0 truncate">{option.label}</span>
                    <span className="text-osrs-parchment-dark/60 text-xs">{option.total}</span>
                  </label>
                ))}
              </div>
            </div>
          </details>
        );
      })}
      <p className="text-osrs-parchment-dark/70 text-xs">
        {t("Sections you add can take up to an hour to fill in with your clan's past drops.")}
      </p>
    </div>
  );
}
