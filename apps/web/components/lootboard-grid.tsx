"use client";

/**
 * Native (React-rendered) lootboard (FRONTEND_PLAN.md §12). Renders live loot as
 * an interactive grid — hover a tile for name/qty/value, tiles colored by GP
 * value — instead of a generated PNG. The PNG generator stays available as a
 * "Download image" share affordance.
 */
import { useState, useTransition } from "react";
import type { Lootboard } from "@droptracker/api-types";
import { lootValueClass } from "@/lib/format";
import { generateLootboardImage } from "@/app/(site)/(public)/groups/[id]/lootboard/actions";
import { ItemContributors } from "@/components/lootboard-item-tooltip";
import { Button, EmptyState } from "@/components/ui";
import { useEmbedHost } from "@/lib/embed-host";
import { useT } from "@/lib/i18n/areas/players";

export function LootboardGrid({ board }: { board: Lootboard }) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const host = useEmbedHost();

  const onDownload = () =>
    startTransition(async () => {
      setNotice(null);
      const { url } = await generateLootboardImage(board.group_id, board.period);
      // window.open is inert inside the Discord Activity's iframe.
      if (url) {
        if (host) host.openExternal(url);
        else window.open(url, "_blank");
      }
      else setNotice(t("The lootboard image isn't available right now. Please try again later."));
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-osrs-parchment-dark/70 text-sm">{t("Total loot")}</span>
          <span className="text-osrs-gold-bright ml-2 text-xl font-bold tabular-nums">
            {board.total.value_formatted}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={onDownload} disabled={pending}>
          {pending ? t("Generating…") : t("Download image")}
        </Button>
      </div>

      {notice && <p className="text-osrs-parchment-dark/70 text-sm">{notice}</p>}

      {board.items.length === 0 ? (
        <EmptyState title={t("No loot tracked for this period yet")} />
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {board.items.map((it) => (
            <li
              key={it.item_id}
              className={`group relative flex aspect-square flex-col items-center justify-center rounded border p-2 text-center ${lootValueClass(
                it.value.value,
              )}`}
            >
              {it.icon_url ? (
                <img src={it.icon_url} alt={it.name} className="h-10 w-10 object-contain" />
              ) : (
                <span className="text-osrs-parchment/90 line-clamp-2 text-xs font-medium">
                  {it.name}
                </span>
              )}
              {it.quantity > 1 && (
                <span className="text-osrs-gold-bright absolute right-1 top-1 text-[10px] font-bold tabular-nums">
                  {it.quantity > 999 ? `${Math.floor(it.quantity / 1000)}k` : it.quantity}
                </span>
              )}
              <span className="text-osrs-parchment-dark/70 mt-1 text-[10px] tabular-nums">
                {it.value.value_formatted}
              </span>

              {/* Hover tooltip */}
              <div className="bg-osrs-brown-dark border-osrs-bronze/50 pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max max-w-[18rem] -translate-x-1/2 rounded border px-2 py-1.5 text-left text-xs shadow-lg group-hover:block">
                <div className="text-osrs-gold-bright font-medium">{it.name}</div>
                <div className="text-osrs-parchment-dark/80">
                  {it.quantity}× · {it.value.value_formatted}
                </div>
                <ItemContributors item={it} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
