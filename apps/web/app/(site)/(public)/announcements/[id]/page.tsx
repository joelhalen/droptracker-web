import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { Markdown } from "@/components/markdown";
import { ScrollPanel } from "@/components/scroll-panel";
import { getT } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n";

export const revalidate = 30;

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const { items } = await api.announcements("global");
  const item = items.find((a) => a.id === Number(id));
  const t = await getT();
  return { title: item?.title ?? t("Announcement"), description: item?.body_md.slice(0, 160) };
}

export default async function AnnouncementPage({ params }: { params: Params }) {
  const { id } = await params;
  const { items } = await api.announcements("global");
  const item = items.find((a) => a.id === Number(id));
  if (!item) notFound();
  const t = await getT();

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: item.title,
    datePublished: new Date(item.published_at * 1000).toISOString(),
    author: item.author_name ? { "@type": "Organization", name: item.author_name } : undefined,
  };

  return (
    <article>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ScrollPanel>
        <header className="mb-6 text-center">
          <h1 className="ink-heading text-2xl font-bold sm:text-3xl">{item.title}</h1>
          <p className="ink-muted mt-2 text-sm">
            {new Date(item.published_at * 1000).toLocaleDateString(intlLocale(t.locale))}
            {item.author_name ? ` · ${item.author_name}` : ""}
          </p>
        </header>
        <Markdown tone="ink">{item.body_md}</Markdown>
      </ScrollPanel>
    </article>
  );
}
