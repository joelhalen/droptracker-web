/**
 * BFF: remember the language switch on the account (not only in this
 * browser's cookie), so the Discord bot answers and DMs this user in it
 * (backend utils/i18n.user_locale). Best-effort: signed out is a no-op.
 */
import { NextResponse } from "next/server";
import { apiSend, ApiError } from "@/lib/api/_client";
import { isLocale } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let language: unknown;
  try {
    ({ language } = (await req.json()) as { language?: unknown });
  } catch {
    language = undefined;
  }
  if (!isLocale(language)) return NextResponse.json({ ok: false }, { status: 422 });
  try {
    await apiSend("PATCH", "/me", { language });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 502;
    return NextResponse.json({ ok: false }, { status });
  }
}
