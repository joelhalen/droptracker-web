"use client";

import { useEffect, useState, useTransition } from "react";
import {
  requestWrappedMedia,
  refreshWrappedMedia,
} from "@/app/wrapped/[year]/[playerId]/actions";
import { mediaPending, type WrappedMedia, type WrappedMediaKind } from "@/lib/wrapped";

/**
 * The closing slide's controls: watch or download the video, grab the GIF,
 * or ask for them. Paid groups' members get theirs made in a batch; everyone
 * else asks here (disc services/wrapped_media.py). While anything is on its
 * way this checks back every 20 seconds.
 *
 * Sized in cqw like the rest of the story: it lives inside the 9:16 frame.
 */
const POLL_MS = 20_000;
const cq = (n: number) => `${n}cqw`;

const LABELS: Record<WrappedMediaKind, { make: string; ready: string; waiting: string }> = {
  video: { make: "Make my video", ready: "Watch my video", waiting: "Your video is being made" },
  gif: { make: "Make a GIF", ready: "Get my GIF", waiting: "Your GIF is being made" },
};

export function WrappedMediaControls({
  year,
  playerId,
  initial,
}: {
  year: number;
  playerId: number;
  initial: WrappedMedia;
}) {
  const [media, setMedia] = useState(initial.media);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const pending = mediaPending(media);

  useEffect(() => {
    if (!pending) return;
    const id = window.setInterval(async () => {
      const out = await refreshWrappedMedia(year, playerId);
      if (out.ok) setMedia(out.media);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [pending, year, playerId]);

  const ask = (kind: WrappedMediaKind) =>
    startTransition(async () => {
      setError(null);
      const out = await requestWrappedMedia(year, playerId, kind);
      if (out.ok) setMedia(out.media);
      else setError(out.message);
    });

  const rows = (["video", "gif"] as const).map((kind) => {
    const m = media[kind];
    const label = LABELS[kind];
    if (m?.status === "done" && m.url) {
      return (
        <a key={kind} href={m.url} target="_blank" rel="noreferrer" style={button(true)}>
          {label.ready}
        </a>
      );
    }
    if (m?.status === "queued" || m?.status === "rendering") {
      return (
        <div key={kind} style={{ ...button(false), opacity: 0.8, cursor: "default" }}>
          {label.waiting}…
        </div>
      );
    }
    if (!initial.can_request) return null;
    return (
      <button key={kind} type="button" disabled={busy} onClick={() => ask(kind)} style={button(kind === "video")}>
        {m?.status === "failed" ? `${label.make} (try again)` : label.make}
      </button>
    );
  });

  if (rows.every((r) => r == null)) return null;
  return (
    <div style={{ display: "grid", gap: cq(2.4), fontSize: cq(3.8) }}>
      {rows}
      {pending ? (
        <div style={{ fontSize: cq(3.2), color: "rgba(255,255,255,0.7)" }}>
          This can take a while. You can close this page and come back later.
        </div>
      ) : null}
      {error ? <div style={{ fontSize: cq(3.2), color: "#ff9b8a" }}>{error}</div> : null}
    </div>
  );
}

function button(primary: boolean): React.CSSProperties {
  return {
    display: "block",
    width: "100%",
    padding: `${cq(2.6)} ${cq(4)}`,
    borderRadius: cq(2.4),
    fontWeight: 700,
    textAlign: "center",
    textDecoration: "none",
    cursor: "pointer",
    color: primary ? "#1a1408" : "#fff",
    background: primary ? "#f0c75e" : "rgba(255,255,255,0.12)",
    border: primary ? "0" : `${cq(0.3)} solid rgba(240,199,94,0.5)`,
  };
}
