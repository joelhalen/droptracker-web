import type { Route } from "next";
import Link from "next/link";
import { ChatWidget } from "@/components/chat-widget/chat-widget";
import { LiveDropTicker } from "@/components/live-drop-ticker";
import { SiteHeader } from "@/components/site-header";
import { SiteNotices } from "@/components/site-notices/site-notices";
import { FeedbackPrompt } from "@/components/feedback/feedback-prompt";
import { AnalyticsBeacon } from "@/components/analytics/analytics-beacon";
import type { NavTab } from "@/components/tab-nav";
import { LocaleProvider } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { msg, type Translator } from "@/lib/i18n";

// "Events" owns a nested /events/[id] detail route — stay highlighted there too.
const HEADER_TABS: NavTab[] = [
  {
    href: "/leaderboards",
    label: msg("Leaderboards"),
    children: [
      {
        href: "/leaderboards?tab=players",
        label: msg("Players"),
        description: msg("Top individual looters by period"),
      },
      {
        href: "/leaderboards?tab=groups",
        label: msg("Groups"),
        description: msg("Clans ranked by monthly loot"),
      },
      {
        href: "/personal-bests",
        label: msg("Personal bests"),
        description: msg("Fastest kill times per boss and team size"),
      },
    ],
  },
  { href: "/events", label: msg("Events"), matchPrefix: true },
  // hide news for now - { href: "/announcements", label: msg("News"), matchPrefix: true },
  { href: "/docs", label: msg("Docs"), matchPrefix: true },
  { href: "/suggestions", label: msg("Suggestions") },
  {
    href: "/premium",
    label: msg("Premium"),
    children: [
      {
        href: "/premium",
        label: msg("Group upgrades"),
        description: msg("Unlock features for your whole clan"),
      },
      {
        href: "/premium#supporter",
        label: msg("Become a supporter"),
        description: msg("Personal perks + submission DMs"),
      },
    ],
  },
];

function translateTabs(tabs: NavTab[], t: Translator): NavTab[] {
  return tabs.map((tab) => ({
    ...tab,
    label: t(tab.label),
    description: tab.description ? t(tab.description) : tab.description,
    children: tab.children ? translateTabs(tab.children, t) : tab.children,
  }));
}

/**
 * Ticker + header + page gutter + footer — the site's visual frame.
 *
 * Lives here rather than inline in `app/(site)/layout.tsx` because the root
 * interrupt boundaries need it too. A fully-unmatched URL matches no segment,
 * so Next renders `app/not-found.tsx` against the ROOT layout only — the
 * `(site)` layout never runs, and the 404 used to arrive with no header or
 * footer. Same for interrupts thrown from `(site)/layout.tsx` itself, which
 * bubble past the `(site)` boundaries to the root copies. Those files wrap
 * themselves in this component to get the chrome back; every page under
 * `(site)` gets it from the layout, so nothing renders it twice.
 *
 * Chromeless surfaces (`app/activity`, `app/board-image`) still sit outside
 * `(site)` and never render this. The one leak is a fully-unmatched path on the
 * activity host, which lands on the root 404 and therefore shows site chrome —
 * a nested `not-found.tsx` cannot catch unmatched URLs, only `notFound()` calls
 * from inside its own segment, so there is no way to opt that case out.
 */
export async function SiteChrome({ children }: { children: React.ReactNode }) {
  // The cookie on per-request pages; the URL's locale on the static copies
  // under app/l/[locale] (lib/i18n/server.ts).
  const t = await getT();
  return (
    <LocaleProvider locale={t.locale}>
      {/* Ticker + header stick together as one unit — avoids a fragile
          hardcoded pixel offset between two separately-sticky elements. */}
      <div className="sticky top-0 z-40">
        <LiveDropTicker />
        <SiteHeader tabs={translateTabs(HEADER_TABS, t)} />
      </div>
      <main className="mx-auto max-w-6xl px-4 py-10">{children}</main>
      <footer className="border-osrs-bronze/30 bg-osrs-surface-1/60 text-osrs-parchment-dark/70 mt-20 border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-xs">
          <span>{t("DropTracker — not affiliated with Jagex. Built on Next.js.")}</span>
          <nav className="flex gap-4">
            <Link href="/docs" className="hover:text-osrs-gold-bright">
              {t("Docs")}
            </Link>
            <Link href={"/item-values" as Route} className="hover:text-osrs-gold-bright">
              {t("Item values")}
            </Link>
            <Link href="/premium" className="hover:text-osrs-gold-bright">
              {t("Premium")}
            </Link>
            <Link href="/announcements" className="hover:text-osrs-gold-bright">
              {t("News")}
            </Link>
            <Link href="/suggestions" className="hover:text-osrs-gold-bright">
              {t("Suggestions")}
            </Link>
            <Link href={"/privacy" as Route} className="hover:text-osrs-gold-bright">
              {t("Privacy")}
            </Link>
          </nav>
        </div>
      </footer>
      {/* Support widget (web102a): a client island that renders nothing while
          signed out. Chromeless surfaces never render SiteChrome, so the
          widget is automatically absent from /activity and /board-image. */}
      <ChatWidget />
      {/* Targeted pop-ups staff send from /admin/notices (web118a). Also a
          signed-out no-op, and also absent from the chromeless surfaces. */}
      <SiteNotices />
      {/* Feedback card for people staff asked at /admin/feedback (web155a). */}
      <FeedbackPrompt />
      <AnalyticsBeacon />
    </LocaleProvider>
  );
}
