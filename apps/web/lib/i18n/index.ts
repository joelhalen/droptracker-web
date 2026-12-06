/**
 * Server- and client-safe translation helpers. Hooks live elsewhere:
 *   client components → `import { useT } from "@/lib/i18n/areas/<area>"`
 *   server code       → `import { getT } from "@/lib/i18n/server"`
 * See lib/i18n/core.ts for the model and locales/README.md for the workflow.
 */
export { msg, intlLocale, LOCALES, LOCALE_NAMES, type Locale, type Translator } from "./core";
export { rich, type RichTags } from "./rich";
