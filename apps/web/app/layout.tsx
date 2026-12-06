import type { Metadata } from "next";
import { env } from "@/lib/env";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/providers";
import { THEME_INIT_SCRIPT } from "@/components/theme";
import { AVATAR_TILE_SCRIPT } from "@/components/avatar-tile";
import { MOTION_INIT_SCRIPT } from "@/components/motion";

/*
 * Committed variable fonts (UI refresh): Figtree for body/UI text, Cinzel as
 * the RuneScape-flavored display face for the brand and headings. Local files
 * (app/fonts/) so builds never depend on a fonts CDN; globals.css maps them
 * into the `--font-sans` / `--font-display` theme tokens.
 */
const figtree = localFont({
  src: "./fonts/figtree-latin.woff2",
  weight: "300 900",
  display: "swap",
  variable: "--font-figtree",
});

const cinzel = localFont({
  src: "./fonts/cinzel-latin.woff2",
  weight: "400 900",
  display: "swap",
  variable: "--font-cinzel",
});

// The actual OSRS UI face: the native lootboard (matches the PIL-generated
// board 1:1 — disc/lootboard/generator.py renders with this ttf), GP amounts
// (components/gp-amount.tsx) and the live ticker, via the `font-osrs` utility.
const runescape = localFont({
  src: "./fonts/runescape_uf.ttf",
  display: "swap",
  variable: "--font-runescape",
});

const ICON_VERSION = "2";

// metadataBase lets every page use relative OG/twitter image paths; dynamic
// pages (groups, players, events) override `images` in their generateMetadata.
export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: {
    default: "DropTracker — OSRS Loot Tracking & Leaderboards",
    template: "%s · DropTracker",
  },
  description:
    "Live Old School RuneScape loot leaderboards, player and clan profiles, and drop feeds.",
  applicationName: "DropTracker",
  // Icons are declared here (files in public/) instead of the app/ file
  // convention so the URLs carry a version: browsers cache favicons in a
  // separate store that outlives normal cache clears, and the convention's
  // bare /favicon.ico kept showing visitors the retired "DT" mark for months.
  // Bump ICON_VERSION whenever the icon files change.
  icons: {
    icon: [
      { url: `/favicon.ico?v=${ICON_VERSION}`, sizes: "48x48", type: "image/x-icon" },
      { url: `/icon.png?v=${ICON_VERSION}`, sizes: "192x192", type: "image/png" },
    ],
    shortcut: `/favicon.ico?v=${ICON_VERSION}`,
    apple: [{ url: `/apple-icon.png?v=${ICON_VERSION}`, sizes: "180x180", type: "image/png" }],
  },
  keywords: [
    "OSRS",
    "Old School RuneScape",
    "loot tracker",
    "drop tracker",
    "clan leaderboards",
    "RuneLite plugin",
  ],
  openGraph: {
    siteName: "DropTracker",
    type: "website",
    locale: "en_US",
    images: [
      {
        url: "/og-default.png",
        width: 1200,
        height: 630,
        alt: "DropTracker — Old School RuneScape loot tracking",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
  },
};

/*
 * Bare shell only — html/body, fonts, theme, providers. Site chrome (header,
 * ticker, footer, page gutter) lives in app/(site)/layout.tsx so chromeless
 * surfaces like the Discord Activity (/activity) don't inherit it.
 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: the theme/motion init scripts may set
    // data-theme / data-motion on <html> before React hydrates — expected.
    <html
      lang="en"
      className={`${figtree.variable} ${cinzel.variable} ${runescape.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased">
        {/* Apply the stored theme before first paint (components/theme.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        {/* Same for the "animations off" switch (components/motion.tsx). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_INIT_SCRIPT }} />
        {/* Drop the tile fill behind character avatars that load
            (components/avatar-tile.ts). Registered here rather than per tile:
            the listener must exist before the first avatar finishes loading,
            and one document listener serves a whole leaderboard. */}
        <script dangerouslySetInnerHTML={{ __html: AVATAR_TILE_SCRIPT }} />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
