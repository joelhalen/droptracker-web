import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { resolveRef } from "@/lib/entity-ref";
import { entityCanonical, entitySocialMetadata } from "@/lib/seo";
import { getT } from "@/lib/i18n/server";
import { ItemProfile } from "@/components/item-profile";
import { ItemHero } from "../../../f5/entity-hero";

export const revalidate = 60;

type Params = Promise<{ itemId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const t = await getT();
  const ref = await resolveRef("item", (await params).itemId).catch(() => null);
  if (!ref || ref.ambiguous) return { title: t("Item") };
  const item = await api.itemDetail(ref.id);
  if (!item) return { title: t("Item") };
  const description = item.lifetime
    ? t(
        "{name}: received {count} times ({value} GP) on DropTracker. Recent receivers, top collectors and drop sources.",
        {
          name: item.name,
          count: item.lifetime.drop_count.toLocaleString("en-US"),
          value: item.lifetime.loot.value_formatted,
        },
      )
    : t("{name}. Recent receivers, top collectors and drop sources.", { name: item.name });
  return {
    ...entitySocialMetadata("items", item.item_id, {
      title: item.name,
      description,
    }),
    alternates: entityCanonical("items", item.item_id, item.canonical_slug),
  };
}

export default async function ItemPage({ params }: { params: Params }) {
  const ref = await resolveRef("item", (await params).itemId);
  // Item names collapse to a primary id, so `ambiguous` never happens here.
  if (ref.ambiguous) notFound();
  const itemId = ref.id;

  const item = await api.itemDetail(itemId);
  if (!item) notFound();

  return (
    <>
      {/* The item itself, in 3D, when we have its model. */}
      <ItemHero itemId={item.item_id} name={item.name} />
      <ItemProfile item={item} />
    </>
  );
}
