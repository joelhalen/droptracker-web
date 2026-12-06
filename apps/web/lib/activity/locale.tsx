"use client";

/**
 * The Discord Activity's language. The iframe has no cookies (CLAUDE.md
 * rule 2), so the site's `dt_locale` cookie never reaches it. Instead:
 * the choice made in the Activity itself (stored on this device), else the
 * language Discord runs in (the iframe's `navigator.language` follows the
 * Discord client), else English.
 */
import { useCallback, useEffect, useState } from "react";
import { normalizeLocale, type Locale } from "@/lib/i18n/core";

const STORAGE_KEY = "dt-locale";
const EVENT = "dt-activity-locale";

function stored(): Locale | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v ? normalizeLocale(v) : null;
  } catch {
    return null;
  }
}

export function detectActivityLocale(): Locale {
  if (typeof window === "undefined") return "en";
  return stored() ?? normalizeLocale(navigator.language);
}

/** The Activity's locale as state (English until mounted, then the real one). */
export function useActivityLocale(): Locale {
  const [locale, setLocale] = useState<Locale>("en");
  useEffect(() => {
    const sync = () => setLocale(detectActivityLocale());
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return locale;
}

/** Switch the Activity's language (no reload needed: it renders client-side). */
export function useSetActivityLocale(): (next: Locale) => void {
  return useCallback((next: Locale) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage blocked: applies until the Activity closes */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
}
