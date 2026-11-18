import { NextResponse, type NextRequest } from "next/server";
import { api } from "@/lib/api";

/**
 * `GET /fable5/data?npc=<id>&item=<id>` — the figures behind the item card on
 * the boss stage: the item's drop chance from that boss and who last received
 * it (the boss's wiki drop table), plus its price and this month's tracked
 * drops (the item's own page data).
 *
 * Public and unauthenticated, like the pages those figures already appear on.
 * Both reads are optional: whatever is missing comes back null and the card
 * shows less.
 */
function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

const id = (raw: string | null) => (raw && /^\d{1,9}$/.test(raw) ? Number(raw) : null);

export async function GET(request: NextRequest) {
  const npcId = id(request.nextUrl.searchParams.get("npc"));
  const itemId = id(request.nextUrl.searchParams.get("item"));
  if (npcId === null || itemId === null) {
    return NextResponse.json({ error: "npc and item are required" }, { status: 400 });
  }

  const [table, item] = await Promise.all([
    within(api.npcDropTable(npcId), 4_000),
    within(api.itemDetail(itemId), 4_000),
  ]);

  const row = table?.items.find((i) => i.item_id === itemId) ?? null;
  // A drop table row is the better "last received": it is for THIS boss.
  const recent = item?.recent_drops[0] ?? null;

  return NextResponse.json(
    {
      rarity: row && row.rarity > 0 ? row.rarity : null,
      ge: item?.ge_value?.value_formatted ?? null,
      monthDrops: item?.month?.drop_count ?? null,
      monthLoot: item?.month?.loot.value_formatted ?? null,
      last: row?.last_drop
        ? { player: row.last_drop.player_name, ts: row.last_drop.ts, value: row.last_drop.value.value_formatted }
        : recent
          ? { player: recent.player_name, ts: recent.ts, value: recent.value.value_formatted }
          : null,
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
