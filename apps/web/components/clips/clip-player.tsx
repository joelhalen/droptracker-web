"use client";

/** The 3D viewer (/clips/{id}/viewer) in a frame as tall as its page, so it
 *  never gets a scrollbar of its own. The viewer reports its height. */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/areas/account";

export function ClipPlayer({ clipId }: { clipId: string }) {
  const t = useT();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const said = e.data as { clipViewer?: unknown; height?: unknown } | null;
      if (said?.clipViewer === clipId && typeof said.height === "number") setHeight(said.height);
    };
    window.addEventListener("message", onMessage);
    // The frame starts loading before this runs, so its first word may be missed.
    const body = frame.current?.contentDocument?.body;
    if (body?.querySelector("#stage")) setHeight(Math.ceil(body.getBoundingClientRect().height));
    return () => window.removeEventListener("message", onMessage);
  }, [clipId]);

  return (
    <iframe
      ref={frame}
      src={`/clips/${clipId}/viewer`}
      title={t("Clip player")}
      allow="autoplay; fullscreen"
      className="border-osrs-bronze/30 block min-h-80 w-full rounded-xl border bg-[#12100d]"
      style={{ height: height ?? "80vh", colorScheme: "dark" }}
    />
  );
}
