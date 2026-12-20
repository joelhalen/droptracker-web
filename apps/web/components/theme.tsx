"use client";

/**
 * User-switchable site themes (UI refresh). The palette lives entirely in CSS
 * (globals.css `[data-theme=…]` blocks); this module just flips the
 * `data-theme` attribute on <html> and persists the choice. A tiny inline
 * script in app/layout.tsx re-applies the stored theme before first paint so
 * there is no flash of the default palette.
 */
import { useCallback, useEffect, useState } from "react";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

export const THEME_STORAGE_KEY = "dt-theme";

export const THEMES = [
  {
    id: "dusk",
    label: msg("Gielinor Dusk"),
    hint: msg("The classic dark bronze & gold"),
    /** Preview swatches: [canvas, accent] of the target theme. */
    swatch: ["#211a12", "#ffb83f"],
  },
  {
    id: "parchment",
    label: msg("Parchment"),
    hint: msg("Bright paper-and-ink light mode"),
    swatch: ["#f6efdd", "#8a5f04"],
  },
  {
    id: "wilderness",
    label: msg("Wilderness"),
    hint: msg("Near-black lit by ember and red"),
    swatch: ["#141316", "#ff5c33"],
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export function isThemeId(value: string | undefined | null): value is ThemeId {
  return THEMES.some((t) => t.id === value);
}

/** Inline `<script>` body that applies the stored theme pre-paint (no flash). */
export const THEME_INIT_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(t==="dusk"||t==="parchment"||t==="wilderness")document.documentElement.dataset.theme=t}catch(e){}`;

export function useTheme() {
  // Render "dusk" on the server/first client pass (matches the SSR markup),
  // then sync to whatever the init script applied.
  const [theme, setThemeState] = useState<ThemeId>("dusk");

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    if (isThemeId(current)) setThemeState(current);
  }, []);

  const setTheme = useCallback((id: ThemeId) => {
    setThemeState(id);
    document.documentElement.dataset.theme = id;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      /* private browsing — theme still applies for this page view */
    }
  }, []);

  return { theme, setTheme };
}

/** Two-dot preview of a theme's canvas + accent colors. */
function Swatch({ colors }: { colors: readonly [string, string] | readonly string[] }) {
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {colors.map((c) => (
        <span
          key={c}
          className="border-osrs-bronze/40 size-3 rounded-full border"
          style={{ backgroundColor: c }}
        />
      ))}
    </span>
  );
}

/**
 * Full-size theme cards for the settings page — same state, bigger preview
 * and description per theme.
 */
export function ThemePicker() {
  const t = useT();
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label={t("Site theme")} className="grid gap-3 sm:grid-cols-3">
      {THEMES.map((opt) => {
        const active = theme === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setTheme(opt.id)}
            className={`cursor-pointer rounded-xl border p-4 text-left transition-colors ${
              active
                ? "border-osrs-gold/70 bg-osrs-surface-2"
                : "border-osrs-bronze/30 hover:border-osrs-gold/40 bg-osrs-surface-1"
            }`}
          >
            <div className="flex items-center justify-between">
              <Swatch colors={opt.swatch} />
              {active && (
                <span className="text-osrs-gold-bright text-xs font-semibold">{t("Active")}</span>
              )}
            </div>
            <div className="mt-2 font-medium">{t(opt.label)}</div>
            <div className="text-osrs-parchment-dark/70 mt-0.5 text-xs">{t(opt.hint)}</div>
          </button>
        );
      })}
    </div>
  );
}
