"use client";

/**
 * Hover card for one Loot Sweep item × team cell — the same rich-popover
 * treatment players/groups get elsewhere on the site (entity-hover-card).
 *
 * Reads top-to-bottom like a sentence: item header → a status panel with the
 * one number that matters ("3 of 5 received · 24 pts banked · next is worth
 * 6") → the per-receipt point schedule → the ledger of who pulled each one,
 * how long ago, with the screenshot proof when a row carries one.
 *
 * The ledger is fetched lazily the FIRST time any of the item's cells opens
 * a card — one request returns every team's receipts for that item, cached
 * per (event, set, item) until the board refetches (a scoring frame clears
 * the cache via {@link clearLootSweepReceiptsCache}).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import type { LootSweepConfigItem, LootSweepReceipts, LootSweepSet } from "@droptracker/api-types";
import { fetchLootSweepReceipts } from "@/app/(site)/(public)/events/[id]/actions";
import { CARD_SECTION_CLASS } from "@/components/hover-card";
import { IconCluster, metricSource } from "@/components/loot-sweep-info-cards";
import { useT } from "@/lib/i18n/areas/events";
import { decaySequence } from "@/lib/loot-sweep";
import {
  fmtPoints,
  iconIdsOf,
  isMetricItem,
  maxAwardsOf,
  metricProgressLabel,
  metricStepLabel,
  timeAgo,
} from "@/lib/loot-sweep-matrix";

/** The board's transport for the receipt ledger — the website passes its
 * cookie server action, the Discord activity its bearer BFF twin. */
export type ReceiptsFetcher = (
  eventId: number,
  taskId: number,
  item: string,
  /** The group's index in the set: picks the entry when the item repeats
   * across groups (Dragon 2h under two wilderness bosses). */
  group?: number,
) => Promise<LootSweepReceipts>;

const cache = new Map<string, LootSweepReceipts>();
const inflight = new Map<string, Promise<LootSweepReceipts>>();

/** Board refetch = the ledger may have moved; next hover refetches. */
export function clearLootSweepReceiptsCache(): void {
  cache.clear();
  inflight.clear();
}

function load(
  fetcher: ReceiptsFetcher,
  eventId: number,
  taskId: number,
  item: string,
  group?: number,
): Promise<LootSweepReceipts> {
  const key = `${eventId}:${taskId}:${group ?? ""}:${item.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const pending = inflight.get(key);
  if (pending) return pending;
  const promise = fetcher(eventId, taskId, item, group)
    .then((data) => {
      cache.set(key, data);
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

const SCHEDULE_CHIPS = 12;
const RECEIPT_ROWS = 8;

const fmt = fmtPoints;

function Caption({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-osrs-parchment-dark/50 mb-1.5 text-[10px] font-medium uppercase tracking-wider">
      {children}
    </p>
  );
}

export function LootSweepReceiptCard({
  eventId,
  set,
  item,
  groupIdx,
  team,
  count,
  banked,
  fetchReceipts = fetchLootSweepReceipts,
  onOpenPlayer,
  openLink,
}: {
  eventId: number;
  set: Pick<LootSweepSet, "task_id" | "label" | "decay_percent" | "decay_mode">;
  item: LootSweepConfigItem;
  /** The item's group in the set (the same name can sit in two groups). */
  groupIdx?: number;
  team: { id: number; name: string; color: string };
  /** The cell's receipt count — renders the status instantly, pre-fetch. */
  count: number;
  /** Points this team has banked on the item so far (the cell's total). */
  banked: number;
  /** Ledger transport; defaults to the website cookie action. */
  fetchReceipts?: ReceiptsFetcher;
  /** Discord Activity: an in-app view push instead of the site's player link,
   * which would navigate the iframe out of the Activity. */
  onOpenPlayer?: (playerId: number) => void;
  /** Discord Activity: opens a screenshot through the SDK — a
   * `target="_blank"` link does nothing inside the iframe. */
  openLink?: (url: string) => void;
}) {
  const t = useT();
  const [data, setData] = useState<LootSweepReceipts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    load(fetchReceipts, eventId, set.task_id, item.item_name, groupIdx).then(
      (d) => alive && setData(d),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [fetchReceipts, eventId, set.task_id, item.item_name, groupIdx]);

  const max = maxAwardsOf(item);
  const apt = item.awards_per_tier ?? 1;
  const seq = decaySequence(item.points, max, set.decay_percent, apt, set.decay_mode);
  const scored = Math.min(count, max);
  const capped = scored >= max;
  const receipts = data?.teams.find((row) => row.team_id === team.id)?.receipts;
  const isPet = item.source === "pet";
  const bonus = item.counts_for_group === false;
  const ids = iconIdsOf(item);
  const shot = (url: string) => (
    <img
      src={url}
      alt={t("Screenshot of {item}", { item: item.item_name })}
      loading="lazy"
      className="border-osrs-bronze/25 hover:border-osrs-gold/50 h-20 w-full rounded-md border object-cover"
      onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = "none")}
    />
  );

  return (
    <div className="p-3 text-sm">
      <div className="flex items-center gap-2.5">
        <IconCluster ids={ids} size={30} max={6} metric={metricSource(item)} />
        <div className="min-w-0 flex-1">
          <p className="text-osrs-parchment truncate font-semibold leading-tight">
            {item.item_name}
            {(isPet || bonus) && (
              <span className="text-osrs-gold/70 ring-osrs-gold/30 ml-1.5 rounded px-1 align-middle text-[9px] font-medium uppercase tracking-wider ring-1">
                {isPet ? t("pet") : t("bonus")}
              </span>
            )}
          </p>
          <p className="text-osrs-parchment-dark/60 truncate text-xs">
            {set.label}
            {isMetricItem(item) && ` · ${metricStepLabel(item, t)}`}
          </p>
          {(item.match_names?.length ?? 0) > 0 && (
            <p className="text-osrs-parchment-dark/50 truncate text-[11px]">
              {t("Also counts: {pieces}", { pieces: item.match_names!.join(", ") })}
            </p>
          )}
        </div>
      </div>

      {/* Status panel: the summary a passing hover should answer instantly. */}
      <div className="bg-osrs-surface-1 border-osrs-bronze/20 mt-2.5 rounded-md border px-2.5 py-2">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: team.color }} />
          <span className="min-w-0 truncate font-medium" style={{ color: team.color }}>
            {team.name}
          </span>
          <span className="text-osrs-parchment ml-auto shrink-0 font-semibold">
            {count === 0
              ? t("not received yet")
              : t("{count} of {max} received", { count: fmt(count), max })}
          </span>
        </div>
        <p className="text-osrs-gold-bright mt-1 text-xs font-medium">
          {count === 0
            ? t("First one is worth {points} pts", { points: fmt(seq[0] ?? item.points) })
            : capped
              ? t("{points} pts banked · cap reached — extras score 0", { points: fmt(banked) })
              : t("{points} pts banked · next is worth {next} pts", {
                  points: fmt(banked),
                  next: fmt(seq[scored] ?? 0),
                })}
        </p>
        {isMetricItem(item) && data && (
          <p className="text-osrs-parchment-dark/70 mt-0.5 text-[11px]">
            {metricProgressLabel(
              item,
              data.teams.find((row) => row.team_id === team.id)?.progress ?? 0,
              t,
            )}
          </p>
        )}
        {(item.required ?? 1) > 1 && (
          <p className="text-osrs-parchment-dark/60 mt-0.5 text-[11px]">
            {t(
              "Counts for the set once {count} have been received (any of the listed names).",
              { count: item.required ?? 1 },
            )}
          </p>
        )}
      </div>

      <div className="mt-2.5">
        <Caption>{t("Points per receipt")}</Caption>
        <div className="flex flex-wrap items-center gap-1" aria-label={t("points per receipt")}>
          {seq.slice(0, SCHEDULE_CHIPS).map((pts, i) => (
            <span
              key={i}
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums ${
                i < scored
                  ? "bg-osrs-gold/20 text-osrs-gold-bright"
                  : i === scored && !capped
                    ? "ring-osrs-gold/60 text-osrs-parchment ring-1"
                    : "text-osrs-parchment-dark/45"
              }`}
              title={
                i < scored
                  ? t("Receipt {n}: earned", { n: i + 1 })
                  : i === scored && !capped
                    ? t("Next receipt")
                    : t("Receipt {n}", { n: i + 1 })
              }
            >
              {fmt(pts)}
            </span>
          ))}
          {seq.length > SCHEDULE_CHIPS && (
            <span className="text-osrs-parchment-dark/45 text-[10px]">
              {t("+{count} more", { count: seq.length - SCHEDULE_CHIPS })}
            </span>
          )}
          {apt > 1 && (
            <span className="text-osrs-parchment-dark/50 text-[10px]">
              {t("×{count} per step", { count: apt })}
            </span>
          )}
        </div>
      </div>

      {count > 0 && (
        <div className={CARD_SECTION_CLASS}>
          <Caption>{t("Received by")}</Caption>
          {failed ? (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("Couldn't load the ledger — try again in a moment.")}
            </p>
          ) : !receipts ? (
            <div className="space-y-2" aria-hidden>
              <div className="bg-osrs-bronze/20 h-3 w-3/4 animate-pulse rounded" />
              <div className="bg-osrs-bronze/20 h-3 w-1/2 animate-pulse rounded" />
            </div>
          ) : receipts.length === 0 ? (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t("Received {count}× — ledger details unavailable.", { count: fmt(count) })}
            </p>
          ) : (
            <ul className="divide-osrs-bronze/15 -my-1 divide-y">
              {receipts.slice(0, RECEIPT_ROWS).map((r) => (
                <li key={r.n} className="py-1.5 text-xs">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-osrs-parchment-dark/40 w-6 shrink-0 text-right tabular-nums">
                      #{r.n}
                    </span>
                    {r.player_id != null ? (
                      onOpenPlayer ? (
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(r.player_id!)}
                          className="text-osrs-parchment hover:text-osrs-gold-bright min-w-0 truncate text-left font-medium"
                        >
                          {r.player_name ?? t("Player {id}", { id: r.player_id })}
                        </button>
                      ) : (
                        <Link
                          href={`/players/${r.player_id}`}
                          className="text-osrs-parchment hover:text-osrs-gold-bright min-w-0 truncate font-medium"
                        >
                          {r.player_name ?? t("Player {id}", { id: r.player_id })}
                        </Link>
                      )
                    ) : (
                      <span className="text-osrs-parchment min-w-0 truncate font-medium">
                        {r.player_name ?? t("Unknown")}
                      </span>
                    )}
                    {r.matched_name && r.matched_name.toLowerCase() !== item.item_name.toLowerCase() && (
                      <span className="text-osrs-parchment-dark/50 min-w-0 truncate text-[11px]">
                        ({r.matched_name})
                      </span>
                    )}
                    {r.quantity > 1 && (
                      <span className="text-osrs-parchment-dark/50 shrink-0">×{r.quantity}</span>
                    )}
                    <span className="text-osrs-gold-bright ml-auto shrink-0 tabular-nums">
                      +{fmt(r.points)}
                    </span>
                  </div>
                  <div className="text-osrs-parchment-dark/50 mt-0.5 pl-[1.875rem] text-[11px]">
                    {timeAgo(r.received_at, undefined, t)}
                  </div>
                  {r.proof_url &&
                    (openLink ? (
                      <button
                        type="button"
                        onClick={() => openLink(r.proof_url!)}
                        className="mt-1.5 block w-full pl-[1.875rem]"
                        title={t("Open screenshot")}
                      >
                        {shot(r.proof_url)}
                      </button>
                    ) : (
                      <a
                        href={r.proof_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 block pl-[1.875rem]"
                        title={t("Open screenshot")}
                      >
                        {shot(r.proof_url)}
                      </a>
                    ))}
                </li>
              ))}
              {receipts.length > RECEIPT_ROWS && (
                <li className="text-osrs-parchment-dark/50 py-1.5 text-[11px]">
                  {t("…and {count} more", { count: fmt(receipts.length - RECEIPT_ROWS) })}
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
