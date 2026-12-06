import { SiteChrome } from "@/components/site-chrome";
import { localeStaticParams, pinLocale, type LocaleParams } from "@/lib/i18n/static";

/**
 * The static, per-language copies of the site's cacheable pages. Nobody links
 * here: the middleware rewrites `/premium` to `/l/<locale>/premium` from the
 * visitor's language cookie, so the URL never changes (lib/i18n/routing.ts).
 * Everything else under the site renders per request and reads the cookie
 * itself, in app/(site)/layout.tsx.
 */
export const dynamicParams = false;
export const generateStaticParams = localeStaticParams;

export default async function LocaleLayout({
  children,
  ...props
}: LocaleParams & { children: React.ReactNode }) {
  await pinLocale(props);
  return <SiteChrome>{children}</SiteChrome>;
}
