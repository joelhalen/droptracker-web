/**
 * BFF: item / NPC autocomplete for the Activity's submit form (the site form's
 * `searchItems` / `searchNpcs`). Icon URLs are rewritten for the discordsays
 * CSP like every other Activity read.
 */
import { NextResponse, type NextRequest } from "next/server";
import { bearerFrom, rewriteImgUrls, upstreamGet } from "../../_lib";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const bearer = bearerFrom(req);
  const kind = req.nextUrl.searchParams.get("kind");
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!bearer || (kind !== "items" && kind !== "npcs") || q.length < 2) {
    return NextResponse.json([]);
  }
  try {
    const rows = await upstreamGet(`/events/meta/${kind}?q=${encodeURIComponent(q)}`, { bearer });
    return NextResponse.json(rewriteImgUrls(rows));
  } catch (err) {
    console.error("[activity/submissions/search]", err);
    return NextResponse.json([]);
  }
}
