import type { Metadata } from "next";

/*
 * Chrome-less shell for /wrapped-image/{playerId}/{year}, the page the Wrapped
 * media renderers screenshot. Mirrors app/recap-image/layout.tsx.
 */
export const metadata: Metadata = {
  title: "Wrapped image",
  robots: { index: false, follow: false },
};

export default function WrappedImageLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}
