"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { LadderBoard } from "@droptracker/api-types";
import { useT } from "@/lib/i18n/areas/events";
import { displayGp } from "@/lib/loot-rush";
import { ItemDbIcon } from "@/components/item-db-icon";
import { Button, Card, fieldInputClass } from "@/components/ui";

type Entry = LadderBoard["standings"][number];

function Loot({ items }: { items: Entry["items"] }) {
  const t = useT();
  const [limit, setLimit] = useState(18);
  return (
    <>
      <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
        {items.slice(0, limit).map((i) => (
          <li
            key={i.id}
            className="flex items-center gap-2 rounded border border-osrs-bronze/30 bg-black/20 p-2"
          >
            <ItemDbIcon itemId={i.id} size={32} className="shrink-0" />
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {i.name} × {BigInt(i.quantity).toLocaleString("en-US")}
              <p className="text-osrs-gold text-xs">{displayGp(i.gp)}</p>
            </div>
          </li>
        ))}
      </ul>
      {items.length > limit && (
        <Button type="button" size="sm" variant="secondary" onClick={() => setLimit((n) => n + 18)}>
          {t("Show more")}
        </Button>
      )}
    </>
  );
}

function Entrant({ row, shared }: { row: Entry; shared: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const hit = row.highlight;
  return (
    <article
      className={
        "rounded-lg border " +
        (row.rank === 1 ? "border-osrs-gold/60 bg-osrs-gold/5" : "border-osrs-bronze/30")
      }
    >
      <button
        type="button"
        className="w-full cursor-pointer rounded-lg p-3 text-left hover:bg-osrs-bronze/10"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">
            <span className="mr-2 text-osrs-gold">{row.rank ? `#${row.rank}` : "—"}</span>
            {row.name}
          </span>
          <span className="text-osrs-gold font-semibold">
            {row.done ? displayGp(row.score) : "—"} {open ? "▴" : "▾"}
          </span>
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-2">
          <span className="flex gap-1">
            {row.items.slice(0, 3).map((item) => (
              <span
                key={item.id}
                title={item.name + " × " + item.quantity}
                className="grid size-9 place-items-center rounded border border-osrs-bronze/40 bg-black/30"
              >
                <ItemDbIcon itemId={item.id} size={29} />
              </span>
            ))}
          </span>
          <span className="min-w-20 flex-1">
            <span className="block h-1.5 overflow-hidden rounded-full bg-black/40">
              <span
                className={
                  "block h-full rounded-full " + (row.qualified ? "bg-emerald-400" : "bg-osrs-gold")
                }
                style={{ width: (100 * row.done) / row.target + "%" }}
              />
            </span>
          </span>
          <span className="text-xs text-osrs-parchment-dark">
            {row.done}/{row.target} ·{" "}
            {row.pending ? t("Under review") : row.qualified ? t("Complete") : t("In progress")}
          </span>
        </span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-osrs-bronze/25 p-3">
          {hit && (
            <div className="space-y-2 rounded bg-osrs-surface-2 p-3">
              <p className="text-osrs-gold">
                {t("Scoring attempt")} · {hit.player} · {hit.source} #{hit.kc} ·{" "}
                {displayGp(row.score)}
              </p>
              <Loot items={hit.items} />
            </div>
          )}
          <h4 className="font-semibold">
            {t("All qualifying loot")} · {displayGp(row.gp)}
          </h4>
          <Loot items={row.items} />
          {row.bosses.map((b) => (
            <details key={b.id} className="space-y-2 rounded bg-osrs-surface-2 p-3">
              <summary className="cursor-pointer">
                {b.name} · {b.done}/{b.target} · {displayGp(b.gp)}{" "}
                {b.done === b.target && <span className="text-emerald-300"> · {t("Locked")}</span>}
              </summary>
              {b.members.map((m) => (
                <p key={m.id} className="text-xs">
                  {m.name} · {m.done}
                  {!shared && " / " + b.target / b.members.length} · {displayGp(m.gp)}
                </p>
              ))}
              <Loot items={b.items} />
            </details>
          ))}
        </div>
      )}
    </article>
  );
}

export function LadderStandings({ board, active }: { board: LadderBoard | null; active: boolean }) {
  const router = useRouter();
  const t = useT();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(50);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [active, router]);
  const refresh = (
    <Button type="button" size="sm" variant="secondary" onClick={() => router.refresh()}>
      {t("Refresh")}
    </Button>
  );
  if (!board)
    return (
      <Card>
        <p>{t("Standings are unavailable. Please check again shortly.")}</p>
        {refresh}
      </Card>
    );
  const { config, standings, solo } = board;
  const shared = !solo && config.quota === "shared";
  const labels = {
    richest: t("Richest · highest total GP"),
    driest: t("Driest · lowest total GP"),
    highest: t("Highest single kill or casket"),
    lowest: t("Lowest single kill or casket"),
  };
  const matches = standings.filter((r) =>
    r.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const total = standings.reduce((sum, r) => sum + BigInt(r.gp), BigInt(0));
  return (
    <Card className="min-w-0 space-y-4 text-sm tabular-nums">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-osrs-gold text-xl font-semibold">{t("Luck Ladder")}</h2>
        <span className="text-xs uppercase tracking-wide">
          {active
            ? t("Provisional")
            : standings.some((r) => r.pending)
              ? t("Under review")
              : t("Final")}
        </span>
      </div>
      <p>
        {labels[config.ranking]} ·{" "}
        {solo ? t("Free-for-all") : shared ? t("Shared across the team") : t("Per teammate")}
      </p>
      <div className="flex flex-wrap gap-2">
        {config.bosses.map((b) => (
          <span key={b.id} className="rounded bg-osrs-surface-2 px-2 py-1">
            {b.name} <strong className="text-osrs-gold">× {b.target}</strong>
          </span>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded border border-osrs-bronze/30 p-3">
          {t("Qualified")}{" "}
          <strong className="float-right">
            {standings.filter((r) => r.qualified).length}/{standings.length}
          </strong>
        </div>
        <div className="rounded border border-osrs-bronze/30 p-3">
          {t("Event loot")} <strong className="text-osrs-gold">{displayGp(String(total))}</strong>
        </div>
      </div>
      <p className="text-osrs-parchment-dark">
        {t(
          "Finish every target and clear outstanding reviews to place. Select a row to see loot by source.",
        )}
      </p>
      <div className="flex gap-2">
        <input
          type="search"
          className={fieldInputClass + " min-w-0 flex-1"}
          value={search}
          aria-label={t("Find an entrant")}
          placeholder={t("Find an entrant")}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(50);
          }}
        />
        {refresh}
      </div>
      <div className="space-y-2">
        {matches.slice(0, limit).map((row) => (
          <Entrant key={row.id} row={row} shared={shared} />
        ))}
        {!matches.length && (
          <p>{standings.length ? t("No matching entrants.") : t("No entrants yet.")}</p>
        )}
        {matches.length > limit && (
          <Button type="button" onClick={() => setLimit((n) => n + 50)}>
            {t("Show more")}
          </Button>
        )}
      </div>
    </Card>
  );
}
