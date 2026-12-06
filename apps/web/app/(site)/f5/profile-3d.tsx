/**
 * 3D versions of two blocks on player and group pages. Both keep the block's
 * existing content and layout; they add the models.
 *
 *   BossShowcase   the "top bosses" list, each boss a small animated model
 *                  where we have one (its icon otherwise)
 *   TrophyShelf    the most valuable recent drops, as the items themselves
 *
 * Site pages only: model lookup is server-side (site-models.ts), so these are
 * not for the Discord Activity's client-rendered views.
 */
import Link from "next/link";
import type { TopBoss, Submission } from "@droptracker/api-types";
import { getT } from "@/lib/i18n/server";
import { entityPath } from "@/lib/slug";
import { ModelViews } from "./model-views";
import { itemModel, npcStage } from "./site-models";
import "./f5.css";

export async function BossShowcase({ bosses }: { bosses: TopBoss[] }) {
  const t = await getT();
  const max = Math.max(...bosses.map((b) => b.loot.value), 1);
  const rows = bosses.map((b) => ({ boss: b, file: npcStage(b.npc_id, b.name)?.spec.forms[0] ?? null }));
  return (
    <ModelViews watch={rows.map((r) => r.file ?? "-").join(",")}>
      <ul className="f5-bosslist stagger-children">
        {rows.map(({ boss, file }) => (
          <li key={boss.npc_id} data-hover>
            <Link href={entityPath("npcs", boss.npc_id, boss.name)} className="f5-bosslist-art" tabIndex={-1} aria-hidden>
              <span data-item={file ? `boss-${boss.npc_id}` : undefined} data-file={file ?? undefined} data-kind="model">
                <img src={`/img/npcdb/${boss.npc_id}.png`} alt="" width={56} height={56} loading="lazy" />
              </span>
            </Link>
            <div className="f5-bosslist-body">
              <div className="f5-bosslist-line">
                <Link href={entityPath("npcs", boss.npc_id, boss.name)}>{boss.name}</Link>
                <b>{boss.loot.value_formatted}</b>
              </div>
              <div className="f5-bosslist-track" aria-hidden>
                <i className="bar-grow" style={{ width: `${Math.max(2, (boss.loot.value / max) * 100)}%` }} />
              </div>
              <span>{t("{count} drops", { count: boss.drops.toLocaleString("en-US") })}</span>
            </div>
          </li>
        ))}
      </ul>
    </ModelViews>
  );
}

const SHELF = 5;

export function TrophyShelf({ submissions, showPlayer = false }: { submissions: Submission[]; showPlayer?: boolean }) {
  const seen = new Set<number>();
  const picks = submissions
    .filter((s) => (s.type === "drop" || s.type === "pet") && typeof s.item_id === "number")
    .sort((a, b) => (b.value?.value ?? 0) - (a.value?.value ?? 0))
    .flatMap((s) => {
      const id = s.item_id as number;
      if (seen.has(id)) return [];
      const model = itemModel(id, s.label);
      if (!model) return [];
      seen.add(id);
      return [{ s, id, file: model.file, creature: model.creature }];
    })
    .slice(0, SHELF);
  if (picks.length < 2) return null;

  return (
    <ModelViews className="f5-shelf" watch={picks.map((p) => p.file).join(",")}>
      <ul>
        {picks.map(({ s, id, file, creature }) => (
          <li key={id}>
            <Link href={entityPath("items", id, s.label)} data-hover>
              <span
                className="f5-shelf-view"
                data-item={`shelf-${id}`}
                data-file={file}
                data-kind={creature ? "model" : undefined}
              >
                <img src={`/img/itemdb/${id}.png`} alt="" width={36} height={32} loading="lazy" />
              </span>
              <b>{s.label}</b>
              {showPlayer && s.player_name && <span>{s.player_name}</span>}
              {s.value && s.value.value > 0 && <em>{s.value.value_formatted}</em>}
            </Link>
          </li>
        ))}
      </ul>
    </ModelViews>
  );
}
