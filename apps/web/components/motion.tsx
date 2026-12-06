"use client";

/**
 * Site-wide "turn animations off" switch (suggestion #270).
 *
 * Same shape as the theme switch (components/theme.tsx): the choice is stored
 * on this device, an inline script in app/layout.tsx puts `data-motion="reduce"`
 * on <html> before first paint, and globals.css stops every CSS animation and
 * transition under that attribute. Script-driven motion (the homepage loot
 * rain, the 3D boss stages, count-ups, scroll reveals) asks
 * `prefersReducedMotion()` / `useReducedMotion()`, which honour both this switch
 * and the operating system's own reduced-motion setting.
 *
 * Nothing here reads cookies, so static (ISR) pages stay static.
 */
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n/areas/common";

export const MOTION_STORAGE_KEY = "dt-motion";
/** Fired on window whenever the switch flips, so live islands can react. */
const MOTION_EVENT = "dt-motion-change";
const OS_QUERY = "(prefers-reduced-motion: reduce)";

/** Inline `<script>` body that applies the stored choice pre-paint (no flash). */
export const MOTION_INIT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(
  MOTION_STORAGE_KEY,
)})==="off")document.documentElement.dataset.motion="reduce"}catch(e){}`;

/** True when the visitor turned animations off here. Client-only. */
function switchedOff(): boolean {
  return document.documentElement.dataset.motion === "reduce";
}

/** True when motion should be skipped: this site's switch OR the OS setting. Client-only. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return switchedOff() || window.matchMedia(OS_QUERY).matches;
}

/** `prefersReducedMotion()` as state, re-evaluated when either source changes. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const update = () => setReduced(prefersReducedMotion());
    update();
    const mq = window.matchMedia(OS_QUERY);
    mq.addEventListener("change", update);
    window.addEventListener(MOTION_EVENT, update);
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener(MOTION_EVENT, update);
    };
  }, []);
  return reduced;
}

/** The switch itself: `off` is this site's stored choice (not the OS setting). */
export function useMotionSwitch() {
  const [off, setOffState] = useState(false);

  useEffect(() => {
    const sync = () => setOffState(switchedOff());
    sync();
    window.addEventListener(MOTION_EVENT, sync);
    return () => window.removeEventListener(MOTION_EVENT, sync);
  }, []);

  const setOff = useCallback((next: boolean) => {
    if (next) document.documentElement.dataset.motion = "reduce";
    else delete document.documentElement.dataset.motion;
    try {
      if (next) localStorage.setItem(MOTION_STORAGE_KEY, "off");
      else localStorage.removeItem(MOTION_STORAGE_KEY);
    } catch {
      /* private browsing: still applies for this page view */
    }
    setOffState(next);
    window.dispatchEvent(new Event(MOTION_EVENT));
  }, []);

  return { off, setOff };
}

/**
 * Sparkles glyph; crossed out while animations are off. The sparkles read as
 * "effects/animation", and the slash is the universal "turned off" mark.
 */
function MotionGlyph({ off, className }: { off: boolean; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M10 3.5 11.6 8.4 16.5 10 11.6 11.6 10 16.5 8.4 11.6 3.5 10 8.4 8.4Z" />
      <path d="M18 14.5 18.8 16.7 21 17.5 18.8 18.3 18 20.5 17.2 18.3 15 17.5 17.2 16.7Z" />
      <path d="M18 3v3M16.5 4.5h3" />
      {off && <path d="M3 3l18 18" strokeWidth="2.2" />}
    </svg>
  );
}

/** Header icon button: one click turns every animation on the site off (or back on). */
export function MotionToggle() {
  const t = useT();
  const { off, setOff } = useMotionSwitch();
  const label = off ? t("Turn animations back on") : t("Turn off animations");
  return (
    <button
      type="button"
      aria-pressed={off}
      aria-label={label}
      title={label}
      onClick={() => setOff(!off)}
      className={`hover:bg-osrs-bronze/30 hover:text-osrs-gold-bright flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
        off ? "text-osrs-gold-bright bg-osrs-bronze/20" : "text-osrs-parchment-dark/80"
      }`}
    >
      <MotionGlyph off={off} className="size-4.5" />
    </button>
  );
}

/** Settings-page version: a labelled switch with the same state. */
export function MotionSetting() {
  const t = useT();
  const { off, setOff } = useMotionSwitch();
  return (
    <label className="border-osrs-bronze/30 bg-osrs-surface-1 flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4">
      <span className="flex items-center gap-3">
        <MotionGlyph off={off} className="text-osrs-gold size-5 shrink-0" />
        <span>
          <span className="block font-medium">{t("Turn off animations")}</span>
          <span className="text-osrs-parchment-dark/70 block text-xs">
            {t(
              "Stops the moving bosses, falling loot and every other animation on the site. Stored on this device. Also available from the sparkles icon in the header.",
            )}
          </span>
        </span>
      </span>
      <input
        type="checkbox"
        className="accent-osrs-gold size-5 shrink-0 cursor-pointer"
        checked={off}
        onChange={(e) => setOff(e.target.checked)}
      />
    </label>
  );
}
