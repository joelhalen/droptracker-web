/**
 * BFF: the setup wizard's test post (bearer twin of the site's
 * sendWizardTestPost / fetchWizardTestPost). POST queues it, GET asks whether
 * it arrived. Upstream checks the caller administers the group and that the
 * channel is in the group's server.
 */
import { NextResponse, type NextRequest } from "next/server";
import { bearerFrom, upstreamForward } from "../../_lib";

const positive = (raw: string | null) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

async function forward(method: "GET" | "POST", path: string, bearer: string, body?: unknown) {
  try {
    const res = await upstreamForward(method, path, bearer, body);
    const out = await res.json().catch(() => ({}));
    return NextResponse.json(out, { status: res.status });
  } catch (err) {
    console.error("[activity/group-setup/test-post]", err);
    return NextResponse.json({ detail: "Couldn't reach the service." }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const bearer = bearerFrom(req);
  if (!bearer) return NextResponse.json({ detail: "Sign in first." }, { status: 401 });
  const groupId = positive(req.nextUrl.searchParams.get("groupId"));
  if (!groupId) return NextResponse.json({ detail: "groupId required" }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as { channel_id?: unknown };
  if (typeof body.channel_id !== "string" || !/^\d{15,21}$/.test(body.channel_id)) {
    return NextResponse.json({ detail: "Pick a channel." }, { status: 400 });
  }
  return forward("POST", `/groups/${groupId}/test-post`, bearer, { channel_id: body.channel_id });
}

export async function GET(req: NextRequest) {
  const bearer = bearerFrom(req);
  if (!bearer) return NextResponse.json({ detail: "Sign in first." }, { status: 401 });
  const groupId = positive(req.nextUrl.searchParams.get("groupId"));
  const id = positive(req.nextUrl.searchParams.get("id"));
  if (!groupId || !id)
    return NextResponse.json({ detail: "groupId and id required" }, { status: 400 });
  return forward("GET", `/groups/${groupId}/test-post/${id}`, bearer);
}
