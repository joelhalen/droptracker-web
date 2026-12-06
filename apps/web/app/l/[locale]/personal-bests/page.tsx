// Static /personal-bests in one language — see lib/i18n/routing.ts. The page lives at the import.
import * as Original from "@/app/(site)/(public)/personal-bests/page";
import { localeStaticParams, localizedMetadata, pinLocale, type LocaleParams } from "@/lib/i18n/static";

export const revalidate = 120;
export const dynamicParams = false;
export const generateStaticParams = localeStaticParams;

export function generateMetadata(props: LocaleParams) {
  return localizedMetadata(props, Original);
}

export default async function Page(props: LocaleParams) {
  await pinLocale(props);
  return <Original.default />;
}
