import type { Metadata } from "next";

/*
 * Chrome-less shell for DropTracker Wrapped (/wrapped/{year}, the story at
 * /wrapped/{year}/{playerId}). The story is a fullscreen experience, so the
 * site header and footer (app/(site)/layout.tsx) stay out of it.
 *
 * Not indexed while Wrapped is in preview. Revisit at launch: a public story
 * is a shareable page and could be indexed then.
 */
export const metadata: Metadata = {
  title: "DropTracker Wrapped",
  robots: { index: false, follow: false },
};

export default function WrappedLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100dvh", background: "#07090a", display: "flex", alignItems: "center", justifyContent: "center" }}>
      {children}
    </div>
  );
}
