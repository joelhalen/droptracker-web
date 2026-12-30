/**
 * BFF: player loot tracker period switching. The profile page server-renders
 * the current month; the LootTracker client component fetches other months, the
 * all-time view (`?partition=all`) and custom ranges (`?start=…&end=…`) through
 * this route (browser never talks to the Web API directly).
 */
import { NextResponse } from "next/server";
import { api, ApiError } from "@/lib/api";
import { parseLootPeriod } from "@/lib/loot-period";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playerId = Number(id);
  if (!Number.isFinite(playerId)) {
    return NextResponse.json({ error: "bad player id" }, { status: 400 });
  }
  const parsed = parseLootPeriod(new URL(request.url).searchParams);
  if (!parsed) {
    return NextResponse.json({ error: "bad period" }, { status: 400 });
  }

  try {
    return NextResponse.json(await api.playerLoot(playerId, parsed.period));
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 502;
    return NextResponse.json({ error: (err as Error).message }, { status });
  }
}
