"use client";

/**
 * Search + "show more" over a list of pre-rendered cards. The Teams/Standings
 * page renders one rich card per team. A free-for-all has hundreds of them,
 * and mounting every card made the page slow to load and to scroll. The cards
 * stay server-rendered; this only decides how many are mounted.
 */
import { useState, type ReactNode } from "react";
import { SearchInput } from "@/components/event-member-list";
import { rsnIncludes } from "@/lib/rsn";
import { useT } from "@/lib/i18n/areas/common";

export type PagedCard = {
  key: string | number;
  /** Text the search box matches against (names, RSNs). */
  search: string[];
  node: ReactNode;
};

export function PagedCardList({
  cards,
  pageSize = 20,
  className,
  noun: nounProp,
  searchPlaceholder: searchPlaceholderProp,
  pinKey,
}: {
  cards: PagedCard[];
  pageSize?: number;
  /** Classes for the grid that holds the cards. */
  className?: string;
  /** Plural noun for the counters ("players", "teams"). */
  noun?: string;
  searchPlaceholder?: string;
  /** The viewer's own card: shown first when it would fall past the page. */
  pinKey?: string | number | null;
}) {
  const t = useT();
  const noun = nounProp ?? t("teams");
  const searchPlaceholder = searchPlaceholderProp ?? t("Search…");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const q = query.trim();
  const matches = q ? cards.filter((c) => c.search.some((s) => rsnIncludes(s, q))) : cards;
  const shown = matches.slice(0, limit);
  const left = matches.length - shown.length;
  const pinned =
    !q && pinKey != null && !shown.some((c) => c.key === pinKey)
      ? cards.find((c) => c.key === pinKey)
      : undefined;

  return (
    <div className="space-y-3">
      {cards.length > pageSize && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full max-w-sm">
            <SearchInput
              value={query}
              onChange={(v) => {
                setQuery(v);
                setLimit(pageSize);
              }}
              placeholder={searchPlaceholder}
            />
          </div>
          <span className="text-osrs-parchment-dark/55 text-xs tabular-nums">
            {q
              ? t("{matches} of {total} {noun}", {
                  matches: matches.length.toLocaleString(),
                  total: cards.length.toLocaleString(),
                  noun,
                })
              : t("Showing {shown} of {total} {noun}", {
                  shown: shown.length.toLocaleString(),
                  total: cards.length.toLocaleString(),
                  noun,
                })}
          </span>
        </div>
      )}
      {pinned && <div className={className}>{pinned.node}</div>}
      {matches.length === 0 ? (
        <p className="text-osrs-parchment-dark/55 text-sm">{t("Nothing matches “{q}”.", { q })}</p>
      ) : (
        <div className={className}>
          {shown.map((c) => (
            <div key={c.key} className="h-full [&>*]:h-full">
              {c.node}
            </div>
          ))}
        </div>
      )}
      {left > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setLimit((n) => n + pageSize)}
            className="border-osrs-bronze/40 hover:border-osrs-gold/60 text-osrs-gold rounded border px-3 py-1.5 text-sm"
          >
            {t("Show {count} more", { count: Math.min(pageSize, left).toLocaleString() })}
          </button>
          <span className="text-osrs-parchment-dark/50 text-xs">
            {t("{count} more {noun}", { count: left.toLocaleString(), noun })}
          </span>
        </div>
      )}
    </div>
  );
}
