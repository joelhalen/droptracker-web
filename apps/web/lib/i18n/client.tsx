"use client";

/**
 * Client-side locale plumbing. The provider carries only the locale (a two-
 * letter string); the strings themselves come from the area module the
 * component imports `useT` from (`lib/i18n/areas/*`), so they are code-split
 * with the components that use them and are present at hydration — no flash
 * of English, no hydration mismatch.
 *
 * Outside a provider (the Discord Activity, group mini-sites, board images)
 * everything renders in English.
 */
import { createContext, useCallback, useContext, useEffect, useMemo } from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  makeTranslator,
  type Dictionary,
  type Locale,
  type Translator,
} from "./core";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  // <html lang> is static in the root layout (reading the cookie there would
  // make every page dynamic); correct it once we are in the browser.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** Builds an area's `useT` hook around that area's dictionary. */
export function makeUseT(nl: Dictionary): () => Translator {
  return function useT() {
    const locale = useLocale();
    return useMemo(() => makeTranslator(locale, locale === "nl" ? nl : null), [locale]);
  };
}

/** Store the choice and reload, so server-rendered text follows too. */
export function useSetLocale(): (next: Locale) => void {
  return useCallback((next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
    // Also on the account, for the Discord bot (best-effort; signed out = 401,
    // ignored). Bounded so a slow backend never holds up the reload.
    const save = fetch("/api/me/language", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ language: next }),
    }).catch(() => undefined);
    void Promise.race([save, new Promise((r) => setTimeout(r, 1500))]).then(() =>
      window.location.reload(),
    );
  }, []);
}
