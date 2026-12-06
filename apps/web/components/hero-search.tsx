"use client";

/**
 * Homepage hero search: the shared live-search combobox (entity-search.tsx)
 * in its large hero styling. Kept as its own export so the homepage reads
 * as "the hero search" rather than a bag of props.
 */
import { EntitySearch } from "@/components/entity-search";
import { useT } from "@/lib/i18n/areas/common";

export function HeroSearch() {
  const t = useT();
  return (
    <EntitySearch
      size="lg"
      withButton
      includeDocs
      className="max-w-xl"
      placeholder={t("Find a player, clan, boss or item…")}
    />
  );
}
