"use client";

/**
 * The strip that tells an early viewer which homepage they are on, and lets
 * them switch.
 *
 * The homepage is static, so this cannot be rendered by the server for some
 * visitors and not others: it is an island that reads the `dt_home` cookie
 * (lib/home-preview.ts) after hydration and shows itself only when it applies.
 *
 *   on the new homepage  cookie `new`      "you are seeing it early" + feedback
 *                                          + switch to classic
 *   on the old homepage  cookie `classic`  the way back
 *
 * Nothing renders for anyone else, including every visitor once the new
 * homepage is public for all.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { HOME_COOKIE, HOME_COOKIE_MAX_AGE } from "@/lib/home-preview";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

function readCookie(): string | undefined {
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${HOME_COOKIE}=`));
  return hit?.slice(HOME_COOKIE.length + 1);
}

function choose(value: "new" | "classic") {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${HOME_COOKIE}=${value}; Path=/; Max-Age=${HOME_COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  // A full load, not a client navigation: the swap happens in the middleware.
  window.location.assign("/");
}

export function HomePreviewNote({ on }: { on: "new" | "classic" }) {
  const t = useT();
  const [show, setShow] = useState(false);

  useEffect(() => {
    // The new page is also reachable directly at its own path; the note is
    // about what `/` is serving, so it only speaks there.
    setShow(window.location.pathname === "/" && readCookie() === on);
  }, [on]);

  if (!show) return null;

  return (
    <aside
      className="border-osrs-bronze/40 bg-osrs-surface-1 text-osrs-parchment-dark relative z-10 mt-4 mb-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-md border px-4 py-2 text-center text-sm"
      aria-label={t("Homepage preview")}
    >
      {on === "new" ? (
        <>
          <span>
            {rich(
              t,
              "<b>You are seeing the new homepage early</b>, as a thank-you for supporting the DropTracker.",
              { b: (c) => <b className="text-osrs-gold-bright font-semibold">{c}</b> },
            )}
          </span>
          <span className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            <Link href="/feedback" className="text-osrs-gold-bright font-semibold hover:underline">
              {t("Tell us what you think")}
            </Link>
            <button type="button" onClick={() => choose("classic")} className="hover:text-osrs-gold-bright underline">
              {t("Use the classic homepage")}
            </button>
          </span>
        </>
      ) : (
        <>
          <span>{t("You are on the classic homepage.")}</span>
          <button
            type="button"
            onClick={() => choose("new")}
            className="text-osrs-gold-bright font-semibold hover:underline"
          >
            {t("Switch back to the new one")}
          </button>
        </>
      )}
    </aside>
  );
}
