/**
 * BFF: per-clan manual-policy notices for one of the caller's accounts, shown
 * before submitting (bearer twin of the site's `manualPreflight`).
 */
import { NextResponse, type NextRequest } from "next/server";
import { bearerFrom, upstreamGet, UpstreamError } from "../../../_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const bearer = bearerFrom(req);
  if (!bearer) return NextResponse.json({ notices: [] });
  const playerId = Number(req.nextUrl.searchParams.get("player_id"));
  if (!Number.isInteger(playerId) || playerId <= 0) {
    return NextResponse.json({ notices: [] });
  }
  try {
    return NextResponse.json(
      await upstreamGet(`/submissions/manual/preflight?player_id=${playerId}`, { bearer }),
    );
  } catch (err) {
    if (!(err instanceof UpstreamError)) console.error("[activity/submissions/preflight]", err);
    return NextResponse.json({ notices: [] });
  }
}
