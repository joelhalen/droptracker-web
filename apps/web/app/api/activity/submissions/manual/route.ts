/**
 * BFF: manual submission from the Discord Activity — the bearer twin of the
 * site's `submitDrop` Server Action. The Web API's `/submissions/manual` does
 * everything (ownership check, rate limit, proof key, forwarding to intake),
 * so a submission from the Activity is exactly one from the website.
 */
import { NextResponse, type NextRequest } from "next/server";
import { bearerFrom, upstreamForward } from "../../_lib";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const bearer = bearerFrom(req);
  if (!bearer) return NextResponse.json({ detail: "Sign in to submit." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ detail: "Expected a JSON submission." }, { status: 400 });
  }
  try {
    const res = await upstreamForward("POST", "/submissions/manual", bearer, body);
    const out = await res.json().catch(() => ({}));
    return NextResponse.json(out, { status: res.status });
  } catch (err) {
    console.error("[activity/submissions/manual]", err);
    return NextResponse.json({ detail: "Couldn't reach the submission service." }, { status: 502 });
  }
}
