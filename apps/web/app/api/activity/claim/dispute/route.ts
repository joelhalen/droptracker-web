/** BFF: "someone else claimed my account" for the Discord Activity. Opens a
 * support ticket; the rules are enforced upstream. */
import { NextResponse, type NextRequest } from "next/server";
import { bearerFrom, upstreamForward } from "../../_lib";

export async function POST(req: NextRequest) {
  const bearer = bearerFrom(req);
  if (!bearer) return NextResponse.json({ detail: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { rsn?: unknown };
  const rsn = typeof body.rsn === "string" ? body.rsn.trim() : "";
  if (!rsn) return NextResponse.json({ detail: "rsn required" }, { status: 400 });
  try {
    const res = await upstreamForward("POST", "/me/players/claim-dispute", bearer, { rsn });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  } catch (err) {
    console.error("[activity/claim/dispute POST]", err);
    return NextResponse.json({ detail: "Couldn't open a ticket." }, { status: 502 });
  }
}
