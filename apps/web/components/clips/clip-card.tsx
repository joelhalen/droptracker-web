"use client";

/** One clip as its preview picture, with what it shows underneath. */
import { useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import type { LibraryClip } from "@droptracker/api-types";
import { ClipGlyph } from "@/components/clips/clip-glyph";
import { LocalTime } from "@/components/local-time";
import { useT } from "@/lib/i18n/areas/account";
import { clipLength, clipTitle, clipUnix } from "@/lib/player-clips";

function Preview({ clip }: { clip: LibraryClip }) {
  const t = useT();
  const [broken, setBroken] = useState(false);
  return (
    <span className="border-osrs-bronze/30 group-hover:border-osrs-gold/70 group-focus-visible:border-osrs-gold relative block aspect-video overflow-hidden rounded-lg border bg-black transition-colors">
      {clip.poster === "ready" && !broken ? (
        <img
          src={`/clips/${clip.id}/poster`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      ) : (
        <span className="bg-osrs-surface-1 text-osrs-parchment-dark/60 flex size-full flex-col items-center justify-center gap-1.5 text-xs">
          <ClipGlyph className="size-8" />
          {clip.poster === "waiting" ? t("Preview on its way") : t("No preview")}
        </span>
      )}
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <svg viewBox="0 0 24 24" className="size-12 text-white drop-shadow" fill="currentColor">
          <path d="M8 5.5v13l11-6.5z" />
        </svg>
      </span>
      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums">
        {clipLength(clip.seconds)}
      </span>
    </span>
  );
}

export function ClipCard({
  clip,
  account,
  children,
}: {
  clip: LibraryClip;
  /** Whose clip it is; left out where every clip is the same account's. */
  account?: string;
  children?: React.ReactNode;
}) {
  const t = useT();
  const title = clipTitle(clip) ?? t("Recorded clip");
  return (
    <li className="min-w-0">
      <Link
        href={`/clips/${clip.id}` as Route}
        // Each would load the whole list again; there can be hundreds.
        prefetch={false}
        className="group block rounded-lg focus-visible:outline-none"
      >
        <Preview clip={clip} />
        <span
          className="text-osrs-parchment group-hover:text-osrs-gold-bright mt-2 line-clamp-2 text-sm font-medium break-words"
          title={title}
        >
          {title}
        </span>
      </Link>
      <div className="text-osrs-parchment-dark/70 mt-0.5 flex items-start justify-between gap-2 text-xs">
        <span className="min-w-0 pt-1">
          {account && <span className="block truncate">{account}</span>}
          <LocalTime unix={clipUnix(clip)} className="tabular-nums" />
        </span>
        {children}
      </div>
    </li>
  );
}
