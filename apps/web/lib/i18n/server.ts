/**
 * Server-side translation: `const t = await getT();` in a server component,
 * `generateMetadata`, server action or route handler.
 *
 * The locale comes from, in order:
 *   1. `setRequestLocale()` — called by the statically-rendered copies of the
 *      cacheable pages under `app/l/[locale]/` (see that folder), which know
 *      their locale from the URL and must never read cookies;
 *   2. the `dt_locale` cookie (the language switch) — everywhere else, which
 *      is already rendered per request.
 *
 * Calling `getT()` on a static copy that did not pin its locale would read the
 * cookie instead. That still renders the right language (the middleware chose
 * the copy from that same cookie) but makes the page dynamic, so pin it.
 */
import { cache } from "react";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, makeTranslator, normalizeLocale, type Locale, type Translator } from "./core";
import { serverDictionary } from "./dictionaries";

const requestLocale = cache((): { locale: Locale | null } => ({ locale: null }));

/** Pin this render's locale (static pages only — from their `[locale]` param). */
export function setRequestLocale(locale: Locale): void {
  requestLocale().locale = locale;
}

export async function getLocale(): Promise<Locale> {
  const pinned = requestLocale().locale;
  if (pinned) return pinned;
  const jar = await cookies();
  return normalizeLocale(jar.get(LOCALE_COOKIE)?.value);
}

export async function getT(): Promise<Translator> {
  const locale = await getLocale();
  return makeTranslator(locale, serverDictionary(locale));
}

/** A translator for an explicit locale (e.g. building text for someone else). */
export function translatorFor(locale: Locale): Translator {
  return makeTranslator(locale, serverDictionary(locale));
}
