/**
 * Keeping the cacheable pages cacheable in every language (pure; used by the
 * middleware, pinned by test/i18n.test.ts).
 *
 * Most of the site renders per request and simply reads the `dt_locale`
 * cookie. A handful of busy public pages are static (ISR) instead, and a
 * static page cannot read a cookie. Each of those has a copy under
 * `app/l/[locale]/` that is prerendered once per language; the middleware
 * rewrites the public URL to the right copy (the address bar keeps `/premium`).
 * The originals stay where they are so links keep type-checking
 * (`typedRoutes`) and so the page code lives in one place; the copies only
 * re-export them with their locale pinned.
 *
 * Adding a static page: add its path here AND a copy under app/l/[locale].
 */
import { localeFromAcceptLanguage, normalizeLocale, DEFAULT_LOCALE, type Locale } from "./core";

/** Public paths that are served from `app/l/[locale]` (after the homepage swap). */
export const STATIC_LOCALIZED_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/f5",
  "/announcements",
  "/docs",
  "/docs/api",
  "/docs/wom-api",
  "/item-values",
  "/personal-bests",
  "/premium",
  "/privacy",
]);

export function staticLocalePath(pathname: string, locale: Locale): string | null {
  if (!STATIC_LOCALIZED_PATHS.has(pathname)) return null;
  return pathname === "/" ? `/l/${locale}` : `/l/${locale}${pathname}`;
}

/**
 * The visitor's locale: their stored choice, else (only when auto-detection is
 * switched on) their browser's language, else English.
 */
export function requestLocale(input: {
  cookie: string | undefined;
  acceptLanguage: string | null;
  autoDetect: boolean;
}): Locale {
  if (input.cookie) return normalizeLocale(input.cookie);
  if (input.autoDetect) return localeFromAcceptLanguage(input.acceptLanguage) ?? DEFAULT_LOCALE;
  return DEFAULT_LOCALE;
}
