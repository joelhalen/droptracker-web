/**
 * Site translation core (pure, no React, no Next).
 *
 * The model: **the English text is the key.** Code is written in English as it
 * always was, wrapped in `t("…")`; a locale's dictionary maps that English
 * string to its translation. A string with no entry renders in English, so an
 * untranslated (or newly added) string is never blank, only untranslated.
 *
 *   t("Leaderboards")
 *   t("Welcome back, {name}", { name })
 *   t.plural(count, "{count} drop", "{count} drops")
 *   t.rich("Read the <a>docs</a> first.", { a: (c) => <Link …>{c}</Link> })  // lib/i18n/rich.tsx
 *
 * Strings that live in constants (a label map, a tab list) are marked with
 * `msg("…")` where they are defined, so the checker (scripts/i18n.ts) sees them,
 * and translated with `t(label)` where they are rendered.
 *
 * Dictionaries live in `locales/<locale>/<area>.json` as flat
 * `{ "English": "Translation" }` maps. Item, NPC, boss and other in-game names
 * are never wrapped: OSRS has no Dutch client, so they stay English
 * (locales/GLOSSARY.md).
 */

export const LOCALES = ["en", "nl"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** The cookie holding the visitor's choice (set by the language switch). */
export const LOCALE_COOKIE = "dt_locale";
/** One year; refreshed whenever the switch is used. */
export const LOCALE_COOKIE_MAX_AGE = 365 * 24 * 3600;

/** Each language named in itself, for the switch. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", nl: "Nederlands" };

export type Dictionary = Readonly<Record<string, string>>;
export type Vars = Readonly<Record<string, string | number | null | undefined>>;

export function isLocale(raw: unknown): raw is Locale {
  return typeof raw === "string" && (LOCALES as readonly string[]).includes(raw);
}

/** Any cookie/header/param value → a supported locale (unknown → English). */
export function normalizeLocale(raw: string | null | undefined): Locale {
  if (!raw) return DEFAULT_LOCALE;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(base) ? base : DEFAULT_LOCALE;
}

/**
 * The best supported locale for an `Accept-Language` header, or null when the
 * visitor asks for none of ours (English is then the default anyway).
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q ? Number(q.slice(2)) : 1;
      return { tag: (tag ?? "").toLowerCase(), weight: Number.isFinite(weight) ? weight : 0, i };
    })
    .filter((r) => r.tag && r.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.i - b.i);
  for (const r of ranked) {
    const base = r.tag.split("-")[0];
    if (isLocale(base)) return base;
  }
  return null;
}

/** Marks a string for translation where it is defined; returns it unchanged. */
export function msg<S extends string>(english: S): S {
  return english;
}

/** Substitutes `{name}` placeholders; unknown names are left visible. */
export function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name];
    return v === undefined || v === null ? whole : String(v);
  });
}

/** Separator between the singular and plural forms of a plural key. */
export const PLURAL_SEP = "|";

/** The dictionary key a plural pair is stored under. */
export function pluralKey(one: string, other: string): string {
  return `${one}${PLURAL_SEP}${other}`;
}

/**
 * English and Dutch both have exactly two cardinal forms (one / other), so a
 * plural is a pair. A translation stores its pair the same way: "a|b".
 */
export function pickPlural(count: number, one: string, other: string): string {
  return count === 1 ? one : other;
}

export type Translator = {
  /** A missing key (an absent map entry, an optional label) renders as "". */
  (english: string | null | undefined, vars?: Vars): string;
  /** `{count}` is filled in automatically. */
  plural(count: number, one: string, other: string, vars?: Vars): string;
  /** The raw (uninterpolated) translation of a key — for rich text. */
  raw(english: string): string;
  readonly locale: Locale;
};

export function makeTranslator(locale: Locale, dict: Dictionary | null | undefined): Translator {
  const lookup = (english: string): string => {
    if (locale === DEFAULT_LOCALE || !dict) return english;
    const hit = dict[english];
    return hit === undefined || hit === "" ? english : hit;
  };
  const t = ((english: string | null | undefined, vars?: Vars) =>
    english == null ? "" : interpolate(lookup(english), vars)) as Translator;
  t.plural = (count, one, other, vars) => {
    const pair = lookup(pluralKey(one, other));
    const sep = pair.indexOf(PLURAL_SEP);
    const [o, p] = sep === -1 ? [one, other] : [pair.slice(0, sep), pair.slice(sep + 1)];
    return interpolate(pickPlural(count, o, p), { count, ...vars });
  };
  t.raw = lookup;
  Object.defineProperty(t, "locale", { value: locale, enumerable: true });
  return t;
}

/** Placeholders (`{x}`) a string uses — the checker requires a key and its translation to agree. */
export function placeholdersOf(s: string): string[] {
  return [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();
}

/** Rich-text tag names (`<a>…</a>`, `<b/>`) a string uses. */
export function tagsOf(s: string): string[] {
  return [...new Set([...s.matchAll(/<\/?([a-zA-Z][\w-]*)\s*\/?>/g)].map((m) => m[1]!))].sort();
}

/**
 * BCP-47 tag for `Intl` / `toLocaleString`. Dutch formats numbers and dates the
 * Dutch way (1.234 / 6 dec. 2026); GP shorthand like 1.2M is game convention
 * and is not passed through this.
 */
export function intlLocale(locale: Locale): string {
  return locale === "nl" ? "nl-NL" : "en-US";
}
