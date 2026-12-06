/**
 * 3D headers for the site's NPC and item pages: the creature on the summoning
 * circle, or the item turning, ahead of the page's existing body. Each renders
 * nothing when there is no model for the entity, so the page is unchanged then.
 */
import Link from "next/link";
import type { Route } from "next";
import { getT } from "@/lib/i18n/server";
import { entityPath } from "@/lib/slug";
import { ASSET_BASE } from "./content";
import { ModelStage } from "./model-stage";
import { ModelViews } from "./model-views";
import { itemBosses, itemModel, npcStage } from "./site-models";
import "./f5.css";

export async function NpcHero({ npcId, name }: { npcId: number; name: string }) {
  const stage = npcStage(npcId, name);
  if (!stage) return null;
  const t = await getT();
  const loot = (stage.boss?.drops ?? []).map((item) => ({
    item,
    href: entityPath("items", item.itemId, item.name),
  }));
  return (
    <section className="f5-entity f5-entity-npc" aria-label={t("{name} in 3D", { name })}>
      <ModelStage
        spec={stage.spec}
        formNames={stage.formNames}
        loot={loot}
        npc={{ id: npcId, name }}
        label={t("{name}, as it appears in game", { name })}
      />
      {stage.boss && loot.length > 0 && (
        <div className="f5-entity-side">
          <p className="f5-info-label">{t("Hunted for")}</p>
          <ul className="f5-loot">
            {loot.map(({ item, href }) => (
              <li key={item.itemId}>
                <Link
                  href={href as Route}
                  title={item.pet ? t("{name} (pet)", { name: item.name }) : item.name}
                  aria-label={item.pet ? t("{name} (pet)", { name: item.name }) : item.name}
                  data-pet={item.pet || undefined}
                >
                  <img src={`/img/itemdb/${item.itemId}.png`} alt="" width={36} height={32} loading="lazy" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export async function ItemHero({ itemId, name }: { itemId: number; name: string }) {
  const model = itemModel(itemId, name);
  if (!model) return null;
  const t = await getT();
  const { file, creature } = model;
  const sources = itemBosses(itemId);
  return (
    <ModelViews className="f5-entity f5-entity-item" watch={file}>
      <div className="f5-entity-itemview" data-hover>
        <span data-item={`hero-${itemId}`} data-file={file} data-kind={creature ? "model" : undefined}>
          <img src={`/img/itemdb/${itemId}.png`} alt="" width={36} height={32} />
        </span>
      </div>
      {sources.length > 0 && (
        <div className="f5-entity-side">
          <p className="f5-info-label">{t("Hunted from")}</p>
          <ul className="f5-entity-bosses">
            {sources.map(({ boss }) => {
              const base = boss.forms[0]!;
              return (
                <li key={boss.slug}>
                  <Link href={entityPath("npcs", base.site.id, base.site.name)}>
                    <img src={`${ASSET_BASE}/thumbs/${boss.slug}.png`} alt="" width={44} height={44} loading="lazy" />
                    <span>{boss.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="f5-mstage-hint">{t("Hover to spin")}</p>
    </ModelViews>
  );
}
