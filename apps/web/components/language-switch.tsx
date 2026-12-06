"use client";

/**
 * The language switch (header icon + settings card). Stores the choice in the
 * `dt_locale` cookie and reloads, so server-rendered text follows too. See
 * lib/i18n/core.ts.
 */
import { LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/core";
import { useLocale, useSetLocale } from "@/lib/i18n/client";
import { useT } from "@/lib/i18n/areas/common";

function GlobeGlyph({ className }: { className: string }) {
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
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
    </svg>
  );
}

function nextLocale(current: Locale): Locale {
  return LOCALES[(LOCALES.indexOf(current) + 1) % LOCALES.length]!;
}

/** Header button: shows the current language, one click switches to the other. */
export function LanguageToggle() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useT();
  const target = nextLocale(locale);
  const label = t("Switch language to {language}", { language: LOCALE_NAMES[target] });
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      lang={target}
      onClick={() => setLocale(target)}
      className="hover:bg-osrs-bronze/30 hover:text-osrs-gold-bright text-osrs-parchment-dark/80 flex h-8 cursor-pointer items-center justify-center gap-1 rounded-lg px-1.5 transition-colors"
    >
      <GlobeGlyph className="size-4.5" />
      <span className="text-[11px] font-semibold uppercase">{locale}</span>
    </button>
  );
}

/** Settings-page version: every language as a choice. */
export function LanguageSetting() {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const t = useT();
  return (
    <div className="border-osrs-bronze/30 bg-osrs-surface-1 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
      <span className="flex items-center gap-3">
        <GlobeGlyph className="text-osrs-gold size-5 shrink-0" />
        <span>
          <span className="block font-medium">{t("Language")}</span>
          <span className="text-osrs-parchment-dark/70 block text-xs">
            {t(
              "The language of the website. Item, NPC and boss names stay in English, as they are in game. Also available from the globe icon in the header.",
            )}
          </span>
        </span>
      </span>
      <div className="flex gap-2" role="radiogroup" aria-label={t("Language")}>
        {LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={l === locale}
            lang={l}
            onClick={() => l !== locale && setLocale(l)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors ${
              l === locale
                ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                : "border-osrs-bronze/40 hover:border-osrs-gold/60"
            }`}
          >
            {LOCALE_NAMES[l]}
          </button>
        ))}
      </div>
    </div>
  );
}
