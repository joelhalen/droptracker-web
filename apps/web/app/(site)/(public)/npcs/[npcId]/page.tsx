import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { api } from "@/lib/api";
import { resolveRef } from "@/lib/entity-ref";
import { entityCanonical, entitySocialMetadata } from "@/lib/seo";
import { getT } from "@/lib/i18n/server";
import { NpcProfile } from "@/components/npc-profile";
import { NpcHero } from "../../../f5/entity-hero";

export const revalidate = 60;

type Params = Promise<{ npcId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const t = await getT();
  const ref = await resolveRef("npc", (await params).npcId).catch(() => null);
  if (!ref || ref.ambiguous) return { title: "NPC" };
  const npc = await api.npcDetail(ref.id);
  if (!npc) return { title: "NPC" };
  return {
    ...entitySocialMetadata("npcs", npc.npc_id, {
      title: npc.name,
      description: t(
        "{name} on DropTracker: {value} GP looted across {count} tracked drops, plus its drop table and personal best leaderboards.",
        {
          name: npc.name,
          value: npc.lifetime.loot.value_formatted,
          count: npc.lifetime.drop_count.toLocaleString("en-US"),
        },
      ),
    }),
    alternates: entityCanonical("npcs", npc.npc_id, npc.canonical_slug),
  };
}

export default async function NpcPage({ params }: { params: Params }) {
  const ref = await resolveRef("npc", (await params).npcId);
  // NPC names collapse to a primary id, so `ambiguous` never happens here.
  if (ref.ambiguous) notFound();
  const npcId = ref.id;

  const npc = await api.npcDetail(npcId);
  if (!npc) notFound();
  const t = await getT();
  // Secondary sections are non-critical — render the page even if one fails.
  const [dropTable, pbBoard] = await Promise.all([
    api.npcDropTable(npcId),
    api.pbBoard(npcId),
  ]);

  return (
    <>
      {/* The creature itself, in 3D, when we have its model. */}
      <NpcHero npcId={npc.npc_id} name={npc.name} />
      <NpcProfile
      npc={npc}
      dropTable={dropTable}
      pbBoard={pbBoard}
      nav={
        <Link
          href={"/personal-bests" as Route}
          className="text-osrs-parchment-dark/60 text-sm hover:text-osrs-gold-bright"
        >
          ← {t("All bosses")}
        </Link>
      }
    />
    </>
  );
}
