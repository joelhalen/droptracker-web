"use client";

/**
 * Header display-settings menu: theme, animations and language behind one cog,
 * replacing the three separate icon buttons that crowded the header.
 *
 * Opening and closing is deliberately forgiving, because the old hover menus
 * snapped shut the moment the pointer slipped off them on the way to an option:
 *
 *  - Hover (mouse only) opens it after a short intent delay, so sweeping the
 *    pointer across the header does not flash it open.
 *  - Leaving starts a grace timer instead of closing at once. Coming back to the
 *    button or the panel within it cancels the close. The panel also sits in a
 *    padded wrapper flush with the button, so there is no gap to fall through.
 *  - Clicking the cog pins it open. A pinned menu only closes on a click outside,
 *    Escape, or a second click on the cog, so changing several settings in a row
 *    never fights the menu.
 *  - Picking a theme or flipping animations keeps it open (you see the result
 *    and can change your mind). Keyboard focus inside keeps it open too.
 *
 * Touch taps go through `click` (pin), never the hover path, so a tap opens it
 * and it stays put until the visitor taps elsewhere.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { THEMES, useTheme } from "@/components/theme";
import { useMotionSwitch } from "@/components/motion";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/core";
import { useLocale, useSetLocale } from "@/lib/i18n/client";
import { useT } from "@/lib/i18n/areas/common";

const OPEN_DELAY_MS = 120;
const CLOSE_GRACE_MS = 450;

function CogGlyph({ className }: { className: string }) {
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
      <path d="M10.3 3.2a1.7 1.7 0 0 1 3.4 0l.2 1.1a7.6 7.6 0 0 1 1.9 1.1l1-.4a1.7 1.7 0 0 1 2.1.8l.2.3a1.7 1.7 0 0 1-.4 2.2l-.9.7a7.7 7.7 0 0 1 0 2.2l.9.7a1.7 1.7 0 0 1 .4 2.2l-.2.3a1.7 1.7 0 0 1-2.1.8l-1-.4a7.6 7.6 0 0 1-1.9 1.1l-.2 1.1a1.7 1.7 0 0 1-3.4 0l-.2-1.1a7.6 7.6 0 0 1-1.9-1.1l-1 .4a1.7 1.7 0 0 1-2.1-.8l-.2-.3a1.7 1.7 0 0 1 .4-2.2l.9-.7a7.7 7.7 0 0 1 0-2.2l-.9-.7a1.7 1.7 0 0 1-.4-2.2l.2-.3a1.7 1.7 0 0 1 2.1-.8l1 .4a7.6 7.6 0 0 1 1.9-1.1Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-osrs-parchment-dark/60 px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider">
      {children}
    </div>
  );
}

function ThemeOptions() {
  const t = useT();
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label={t("Theme")} className="space-y-0.5">
      {THEMES.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(opt.id)}
            className={`hover:bg-osrs-bronze/25 flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
              active ? "text-osrs-gold-bright" : ""
            }`}
          >
            <span className="flex items-center gap-2.5">
              <span className="flex items-center gap-1" aria-hidden>
                {opt.swatch.map((c) => (
                  <span
                    key={c}
                    className="border-osrs-bronze/40 size-3 rounded-full border"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </span>
              {t(opt.label)}
            </span>
            {active && <span aria-hidden>✓</span>}
          </button>
        );
      })}
    </div>
  );
}

function MotionRow() {
  const t = useT();
  const { off, setOff } = useMotionSwitch();
  const on = !off;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => setOff(on)}
      className="hover:bg-osrs-bronze/25 flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors"
    >
      <span>{t("Animations")}</span>
      <span
        aria-hidden
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
          on ? "border-osrs-gold/70 bg-osrs-gold/35" : "border-osrs-bronze/50 bg-osrs-surface-1"
        }`}
      >
        <span
          className={`bg-osrs-parchment absolute size-3.5 rounded-full shadow transition-[left] ${
            on ? "left-[1.1rem]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

function LanguageOptions() {
  const t = useT();
  const locale = useLocale();
  const setLocale = useSetLocale();
  return (
    <div role="radiogroup" aria-label={t("Language")} className="flex gap-1 px-2.5 pb-1.5">
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === locale}
          lang={l}
          onClick={() => l !== locale && setLocale(l)}
          className={`flex-1 cursor-pointer rounded-lg border px-2 py-1 text-sm transition-colors ${
            l === locale
              ? "border-osrs-gold/70 bg-osrs-gold/15 text-osrs-gold-bright"
              : "border-osrs-bronze/40 hover:border-osrs-gold/60"
          }`}
        >
          {LOCALE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}

export function SiteSettingsMenu() {
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const close = useCallback(() => {
    clearTimer();
    setOpen(false);
    setPinned(false);
  }, []);

  useEffect(() => close(), [pathname, close]);
  useEffect(() => clearTimer, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const onPointerEnter = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    if (!open) timer.current = setTimeout(() => setOpen(true), OPEN_DELAY_MS);
  };
  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    if (pinned) return;
    // Keyboard focus still inside: keep it open for the keyboard user.
    if (rootRef.current?.contains(document.activeElement) && document.activeElement !== document.body) {
      const btn = rootRef.current.querySelector("button");
      if (document.activeElement !== btn) return;
    }
    timer.current = setTimeout(() => setOpen(false), CLOSE_GRACE_MS);
  };

  return (
    <div ref={rootRef} className="relative" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t("Display settings")}
        title={t("Display settings")}
        onClick={() => {
          clearTimer();
          // Hover already opened it: the click pins it. Otherwise toggle.
          if (open && !pinned) setPinned(true);
          else if (open) close();
          else {
            setOpen(true);
            setPinned(true);
          }
        }}
        className={`hover:bg-osrs-bronze/30 hover:text-osrs-gold-bright flex size-8 cursor-pointer items-center justify-center rounded-lg transition-colors ${
          open ? "bg-osrs-bronze/25 text-osrs-gold-bright" : "text-osrs-parchment-dark/80"
        }`}
      >
        <CogGlyph className={`size-[18px] transition-transform duration-300 ${open ? "rotate-45" : ""}`} />
      </button>

      {open && (
        // pt-2 wrapper: the panel's hover area starts flush with the button.
        <div className="absolute right-0 top-full z-50 w-64 pt-2">
          <div className="card-pop menu-in p-1.5" role="group" aria-label={t("Display settings")}>
            <SectionLabel>{t("Theme")}</SectionLabel>
            <ThemeOptions />
            <div className="border-osrs-bronze/25 mx-2 my-1.5 border-t" />
            <MotionRow />
            <div className="border-osrs-bronze/25 mx-2 my-1.5 border-t" />
            <SectionLabel>{t("Language")}</SectionLabel>
            <LanguageOptions />
          </div>
        </div>
      )}
    </div>
  );
}
