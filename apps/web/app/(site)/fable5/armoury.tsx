/**
 * The armoury: a grid of the game's best-known drops, each turning as a real 3D
 * model (drawn by ModelViews into each card's placeholder).
 *
 * Each card is a complete link without the canvas: the item's inventory icon
 * sits where the model will be and is hidden once the model has been drawn.
 */
import Link from "next/link";
import type { Route } from "next";
import { ModelViews } from "./model-views";

export type ArmouryItem = {
  slug: string;
  name: string;
  itemId: number;
  href: string;
  /** Second line: who just got one, or where it comes from. */
  caption: string;
  /** Asset path under the asset base, without extension. Defaults to `items/<slug>`. */
  file?: string;
  /** "model": an animated creature shown as it stands, not an item in its icon pose. */
  kind?: "item" | "model";
  /** Third line, when the card is a live drop: its value. */
  value?: string;
  live?: boolean;
};

export function Armoury({ items }: { items: ArmouryItem[] }) {
  return (
    <ModelViews className="f5-armoury" watch={items.map((i) => i.slug).join(",")}>
      <ul className="f5-armoury-grid">
        {items.map((item) => (
          <li key={item.slug} data-live={item.live || undefined}>
            <Link href={item.href as Route} className="f5-item">
              <span className="f5-item-view" data-item={item.slug} data-file={item.file} data-kind={item.kind}>
                {item.itemId > 0 && (
                  <img src={`/img/itemdb/${item.itemId}.png`} alt="" width={36} height={32} loading="lazy" />
                )}
              </span>
              <span className="f5-item-name">{item.name}</span>
              <span className="f5-item-caption">{item.caption}</span>
              {item.value && <span className="f5-item-value">{item.value}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </ModelViews>
  );
}
