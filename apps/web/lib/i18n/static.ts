/**
 * Helpers for the static per-language page copies under `app/l/[locale]`
 * (see lib/i18n/routing.ts). Server only.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LOCALES, isLocale, type Locale } from "./core";
import { setRequestLocale } from "./server";

/** Loose on purpose: Next types layout params as `Promise<unknown>`. */
export type LocaleParams = { params: Promise<unknown> };

export function localeStaticParams(): { locale: Locale }[] {
  return LOCALES.map((locale) => ({ locale }));
}

/** Pin this render to the URL's locale; any other value is a 404. */
export async function pinLocale({ params }: LocaleParams): Promise<Locale> {
  const { locale } = ((await params) ?? {}) as { locale?: unknown };
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return locale;
}

/** The original page's metadata — static `metadata` or `generateMetadata()` — in the pinned locale. */
export async function localizedMetadata(
  props: LocaleParams,
  original: object,
): Promise<Metadata> {
  await pinLocale(props);
  const page = original as { metadata?: Metadata; generateMetadata?: () => Promise<Metadata> | Metadata };
  if (page.generateMetadata) return page.generateMetadata();
  return page.metadata ?? {};
}
