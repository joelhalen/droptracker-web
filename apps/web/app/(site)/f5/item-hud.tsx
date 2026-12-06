"use client";

/**
 * The card shown beside a hovered item: what it is, how rare it is from the
 * boss on stage, what it is worth, and who last received one.
 *
 * The figures come from `./data` (a route handler in front of the site's own
 * drop-table and item endpoints) and are fetched on first hover, then kept for
 * the session. The card paints immediately with what the page already knows
 * (name, icon, pet) and fills in when the figures arrive.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { formatRarity, formatRelativeTime } from "@/lib/format";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/home";
import type { ItemRef } from "./content";

export type HudTarget = {
  item: ItemRef;
  href: string;
  /** Anchor point in the stage's coordinates: the card sits above it. */
  x: number;
  y: number;
  /** Anchored to an orbiting item (true) or to an icon in the panel. */
  pinned: boolean;
  fromGrid?: boolean;
};

export type ItemFacts = {
  /** Drop chance from this boss in [0,1], when the wiki table has one. */
  rarity: number | null;
  ge: string | null;
  monthDrops: number | null;
  monthLoot: string | null;
  last: { player: string; ts: number; value: string } | null;
};

const cache = new Map<string, Promise<ItemFacts | null>>();

function loadFacts(npcId: number, itemId: number): Promise<ItemFacts | null> {
  const key = `${npcId}:${itemId}`;
  let hit = cache.get(key);
  if (!hit) {
    hit = fetch(`/f5/data?npc=${npcId}&item=${itemId}`)
      .then((res) => (res.ok ? (res.json() as Promise<ItemFacts>) : null))
      .catch(() => null);
    cache.set(key, hit);
  }
  return hit;
}

export function ItemHud({
  target,
  npc,
  bossName,
  onClose,
}: {
  target: HudTarget;
  npc: { id: number; name: string };
  bossName: string;
  onClose: () => void;
}) {
  const t = useT();
  const { item } = target;
  const [facts, setFacts] = useState<ItemFacts | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    setFacts(undefined);
    void loadFacts(npc.id, item.itemId).then((f) => {
      if (live) setFacts(f);
    });
    return () => {
      live = false;
    };
  }, [npc.id, item.itemId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pending = facts === undefined;
  const rows: { label: string; value: string }[] = [];
  if (facts) {
    if (facts.rarity && facts.rarity > 0 && facts.rarity < 1) {
      rows.push({ label: t("Drop rate from {boss}", { boss: bossName }), value: formatRarity(facts.rarity, t) });
    }
    if (facts.ge) rows.push({ label: "Grand Exchange", value: `${facts.ge} gp` });
    if (facts.monthDrops !== null && facts.monthDrops > 0) {
      rows.push({
        label: t("Tracked this month"),
        value: `${facts.monthDrops.toLocaleString("en-US")}${facts.monthLoot ? ` · ${facts.monthLoot} gp` : ""}`,
      });
    }
  }

  return (
    <div
      className="f5-hud"
      role="status"
      data-below={target.y < 250 || undefined}
      data-grid={target.fromGrid || undefined}
      style={{ left: target.x, top: target.y }}
    >
      <header>
        <img src={`/img/itemdb/${item.itemId}.png`} alt="" width={36} height={32} />
        <div>
          <b>{item.name}</b>
          <span>{item.pet ? t("Pet · {boss}", { boss: bossName }) : t("Unique · {boss}", { boss: bossName })}</span>
        </div>
      </header>

      {pending ? (
        <p className="f5-hud-wait" aria-hidden>
          <i />
          <i />
        </p>
      ) : rows.length > 0 ? (
        <dl>
          {rows.map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="f5-hud-none">{t("No tracked figures for this one yet.")}</p>
      )}

      {facts?.last && (
        <p className="f5-hud-last">
          {rich(
            t,
            "Last to <b>{player}</b> · {when}",
            { b: (c) => <b>{c}</b> },
            { player: facts.last.player, when: formatRelativeTime(facts.last.ts, t) },
          )}
        </p>
      )}

      {/* Reachable by touch, where the card is the only way to the item page. */}
      <Link href={target.href as Route} className="f5-hud-more">
        {t("Item page →")}
      </Link>
    </div>
  );
}
