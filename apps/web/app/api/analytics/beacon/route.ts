/**
 * BFF pass-through for the product analytics beacon (components/analytics).
 * Forwards the visitor's session so the backend can gate on the
 * product_analytics_beacon flag, and passes back its "X-Analytics: off" so the
 * browser stops sending for the rest of the visit. Never errors to the page.
 */
import { NextResponse, type NextRequest } from "next/server";
import { env, SESSION_COOKIE } from "@/lib/env";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8_000;

export async function POST(req: NextRequest) {
  const body = await req.text().catch(() => "");
  if (!body || body.length > MAX_BYTES) return new NextResponse(null, { status: 204 });
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  try {
    const res = await fetch(`${env.webApiInternalUrl}/api/v1/analytics/beacon`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { cookie: `${SESSION_COOKIE}=${token}` } : {}),
      },
      body,
    });
    const off = res.headers.get("x-analytics");
    return new NextResponse(null, {
      status: 204,
      headers: off ? { "x-analytics": off } : undefined,
    });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
