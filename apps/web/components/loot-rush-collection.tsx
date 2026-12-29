"use client";

import { useEffect, useState } from "react";
import type { LootRushBoard, LootRushItem } from "@droptracker/api-types";
import { loadLootRushCollection } from "@/app/(site)/(public)/events/[id]/actions";
import { ItemDbIcon } from "@/components/item-db-icon";
import { useT } from "@/lib/i18n/areas/events";
import { displayGp } from "@/lib/loot-rush";

type Props = { board: LootRushBoard; row: LootRushBoard["standings"][number] };
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function CollectionRow({ board, row }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const preview = row.items ?? [];
  const more = (row.item_count ?? preview.length) - preview.length;
  return (
    <>
      <tr
        className={
          "border-osrs-bronze/25 border-t " + (row.rank === 1 ? "text-osrs-gold font-semibold" : "")
        }
      >
        <td className="py-3 align-top">{row.rank ?? "—"}</td>
        <th scope="row" className="py-3 pr-2 font-medium [overflow-wrap:anywhere]">
          {row.name}
          {preview.length > 0 && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={t("View qualifying loot") + " · " + row.name}
              onClick={() => setOpen(!open)}
              className="group mt-1 flex cursor-pointer flex-wrap items-center gap-1 rounded text-xs text-osrs-parchment-dark hover:text-osrs-gold"
            >
              {preview.map((item) => (
                <span
                  key={item.item_id}
                  title={item.name + " × " + item.quantity + " · " + displayGp(item.gp)}
                  className="relative grid size-8 place-items-center rounded border border-osrs-bronze/40 bg-black/30 group-hover:border-osrs-gold"
                >
                  <ItemDbIcon itemId={item.item_id} size={28} />
                  {item.quantity !== "1" && (
                    <span className="absolute -top-1 left-0 rounded bg-black/80 px-0.5 text-[10px] leading-tight text-osrs-gold">
                      {compact.format(BigInt(item.quantity))}
                    </span>
                  )}
                </span>
              ))}
              {more > 0 && <span>+{more}</span>}
              <span aria-hidden>{open ? "▴" : "▾"}</span>
            </button>
          )}
        </th>
        <td className="py-3 text-right align-top [overflow-wrap:anywhere]">{displayGp(row.gp)}</td>
      </tr>
      {open && preview.length > 0 && (
        <tr>
          <td colSpan={3} className="pb-3">
            <Collection key={board.revision} board={board} row={row} />
          </td>
        </tr>
      )}
    </>
  );
}

function Collection({ board, row }: Props) {
  const t = useT();
  const [limit, setLimit] = useState(24);
  const [attempt, setAttempt] = useState(0);
  const [details, setDetails] = useState<LootRushItem[] | null>();
  const { event_id, revision, rules } = board;
  const { competitor_id, item_count } = row;
  const remote = (item_count ?? 0) > (row.items?.length ?? 0);
  const items = remote ? details : row.items;
  useEffect(() => {
    if (!remote) return;
    let cancelled = false;
    loadLootRushCollection(event_id, competitor_id)
      .then((result) => {
        if (!cancelled)
          setDetails(
            result?.revision === revision && result.items.length === item_count
              ? result.items
              : null,
          );
      })
      .catch(() => {
        if (!cancelled) setDetails(null);
      });
    return () => {
      cancelled = true;
    };
  }, [remote, event_id, competitor_id, revision, item_count, attempt]);
  const jackpot = rules.ranking === "largest_drop";
  return (
    <div className="space-y-2 rounded-lg border border-osrs-bronze/30 bg-black/20 p-3">
      <h3 className="font-semibold text-osrs-gold">
        {t("Qualifying loot")} · {row.name}
      </h3>
      {rules.credit === "recorded_shares" && (
        <p className="text-xs">{t("Quantities show whole drops. GP shows your credited share.")}</p>
      )}
      {jackpot && (
        <p className="text-xs">{t("Only the most valuable single drop determines the score.")}</p>
      )}
      {items === undefined ? (
        <p role="status">{t("Loading loot…")}</p>
      ) : items === null ? (
        <p role="alert">
          {t("Unable to load loot. Refresh the standings and try again.")}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setDetails(undefined);
              setAttempt((n) => n + 1);
            }}
          >
            {t("Retry")}
          </button>
        </p>
      ) : (
        <ul className="grid gap-1 sm:grid-cols-2">
          {items.slice(0, limit).map((item) => (
            <li
              key={item.item_id}
              className="flex items-center gap-2 rounded bg-osrs-surface-2 p-2"
            >
              <ItemDbIcon itemId={item.item_id} size={32} className="shrink-0" />
              <div className="min-w-0 [overflow-wrap:anywhere]">
                {item.name} × {BigInt(item.quantity).toLocaleString("en-US")}
                <div className="text-xs text-osrs-parchment-dark">{displayGp(item.gp)}</div>
                {jackpot && item.best_gp === row.gp && row.rank !== null && (
                  <div className="text-xs text-osrs-gold">
                    {t("Best drop")} · {displayGp(item.best_gp)}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > limit && (
        <button type="button" className="underline" onClick={() => setLimit((n) => n + 24)}>
          {t("Show more")}
        </button>
      )}
    </div>
  );
}
