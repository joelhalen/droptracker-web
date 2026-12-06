"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";
import type { PbBossSummary } from "@droptracker/api-types";
import { Select } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/players";

/**
 * Boss selector for the group "Personal bests" tab — navigates via the
 * `?boss=` search param so the selection is server-rendered and linkable.
 */
export function PbBossPicker({
  bosses,
  selected,
  basePath,
}: {
  bosses: PbBossSummary[];
  selected: number;
  basePath: string;
}) {
  const t = useT();
  const router = useRouter();
  return (
    <Select
      value={selected}
      onChange={(e) => router.push(`${basePath}?boss=${e.target.value}` as Route)}
      aria-label={t("Choose a boss")}
      className="w-full max-w-sm"
    >
      {bosses.map((b) => (
        <option key={b.npc_id} value={b.npc_id}>
          {t("{name} ({count} ranked)", { name: b.name, count: b.player_count.toLocaleString() })}
        </option>
      ))}
    </Select>
  );
}
