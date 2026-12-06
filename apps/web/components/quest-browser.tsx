"use client";

/**
 * A player's quests as the in-game quest list shows them: every quest by
 * name, green when finished, yellow when started, red when untouched
 * (suggestion #258). The states come from the plugin's account sync, so the
 * list is as fresh as the player's last sync.
 *
 * Miniquests are a separate view with their own count, as in the game, and the
 * Recipe for Disaster parts sit indented under RFD in no count (suggestion
 * #272). The view switch only shows when the player has miniquests listed.
 *
 * A payload without the list (a backend that predates it) falls back to the
 * three counts alone.
 */
import { useState } from "react";
import type { PlayerQuest } from "@droptracker/api-types";
import { filterQuests, type QuestKindView, type QuestStateFilter } from "@/lib/player-progress";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/players";

type StateCounts = {
  finished: number;
  in_progress: number;
  not_started: number;
};
type QuestCounts = StateCounts & {
  miniquests?: StateCounts;
  list?: PlayerQuest[];
};

const VIEWS: { key: QuestKindView; label: string; completed: string; search: string; none: string }[] = [
  {
    key: "quests",
    label: msg("Quests"),
    completed: msg("Quests completed: {done}/{total}"),
    search: msg("Search quests"),
    none: msg("No quests match."),
  },
  {
    key: "miniquests",
    label: msg("Miniquests"),
    completed: msg("Miniquests completed: {done}/{total}"),
    search: msg("Search miniquests"),
    none: msg("No miniquests match."),
  },
];

const STATES: { key: Exclude<QuestStateFilter, "all">; label: string; tone: string; mark: string }[] = [
  { key: "finished", label: msg("Completed"), tone: "text-osrs-green", mark: "✔" },
  { key: "in_progress", label: msg("Started"), tone: "text-osrs-gold-bright", mark: "•" },
  { key: "not_started", label: msg("Not started"), tone: "text-osrs-red", mark: "✘" },
];
const BY_STATE = Object.fromEntries(STATES.map((s) => [s.key, s])) as Record<
  PlayerQuest["state"],
  (typeof STATES)[number]
>;

export function QuestBrowser({ quests }: { quests: QuestCounts }) {
  const t = useT();
  const [view, setView] = useState<QuestKindView>("quests");
  const [state, setState] = useState<QuestStateFilter>("all");
  const [search, setSearch] = useState("");

  const list = quests.list ?? [];
  const mini = quests.miniquests ?? { not_started: 0, in_progress: 0, finished: 0 };
  const miniTotal = mini.finished + mini.in_progress + mini.not_started;
  const hasMini = miniTotal > 0;
  const activeView = hasMini ? view : "quests";
  const counts: StateCounts = activeView === "miniquests" ? mini : quests;
  const viewText = VIEWS.find((v) => v.key === activeView)!;
  const total = counts.finished + counts.in_progress + counts.not_started;
  const shown = filterQuests(list, state, search, activeView);

  return (
    <div>
      {hasMini && (
        <div
          className="border-osrs-bronze/30 flex gap-1 border-b px-2.5 pt-2.5"
          role="tablist"
          aria-label={t("Quests or miniquests")}
        >
          {VIEWS.map((v) => {
            const c = v.key === "miniquests" ? mini : quests;
            const active = activeView === v.key;
            return (
              <button
                key={v.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setView(v.key)}
                className={`font-osrs -mb-px rounded-t border border-b-0 px-3 py-1 text-sm transition-colors ${
                  active
                    ? "border-osrs-bronze/60 bg-osrs-bronze/30 text-osrs-parchment"
                    : "text-osrs-parchment-dark/70 hover:text-osrs-parchment border-transparent"
                }`}
              >
                {t(v.label)}{" "}
                <span className="tabular-nums opacity-70">
                  {c.finished}/{c.finished + c.in_progress + c.not_started}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {total > 0 && (
        <div className="border-osrs-bronze/30 border-b p-2.5">
          <div className="border-osrs-bronze/50 bg-osrs-surface-3 relative h-7 overflow-hidden rounded border">
            <div
              className="bg-osrs-green/70 absolute inset-y-0 left-0"
              style={{ width: `${Math.min(100, (counts.finished / total) * 100)}%` }}
            />
            <div className="font-osrs text-osrs-parchment absolute inset-0 flex items-center justify-center gap-1.5 px-2 text-sm [text-shadow:1px_1px_0_#000]">
              <img src="/osrs/quest.png" alt="" className="size-4 [image-rendering:pixelated]" />
              <span className="truncate">
                {t(viewText.completed, { done: counts.finished, total })}
              </span>
            </div>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <ul className="font-osrs divide-osrs-bronze/20 divide-y">
          {STATES.map((row) => (
            <li key={row.key} className="flex items-baseline justify-between px-3 py-1.5 text-sm">
              <span className="text-osrs-parchment-dark/70">{t(row.label)}</span>
              <span className={`tabular-nums ${row.tone}`}>{counts[row.key].toLocaleString()}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="border-osrs-bronze/25 flex flex-wrap items-center gap-2 border-b p-2.5">
            <div className="flex flex-wrap gap-1" role="group" aria-label={t("Filter quests by state")}>
              <FilterButton active={state === "all"} onClick={() => setState("all")}>
                {t("All")} <span className="tabular-nums opacity-70">{total}</span>
              </FilterButton>
              {STATES.map((row) => (
                <FilterButton
                  key={row.key}
                  active={state === row.key}
                  onClick={() => setState(row.key)}
                >
                  <span className={row.tone}>{t(row.label)}</span>{" "}
                  <span className="tabular-nums opacity-70">{counts[row.key]}</span>
                </FilterButton>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(viewText.search)}
              aria-label={t(viewText.search)}
              className="border-osrs-bronze/50 bg-osrs-surface-3 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:border-osrs-gold-bright ml-auto w-full min-w-0 rounded border px-2 py-1 text-sm outline-none sm:w-48"
            />
          </div>

          {shown.length === 0 ? (
            <p className="text-osrs-parchment-dark/60 p-4 text-sm">{t(viewText.none)}</p>
          ) : (
            <ul className="font-osrs max-h-[30rem] columns-1 gap-x-4 overflow-y-auto p-3 sm:columns-2 lg:columns-3">
              {shown.map((quest) => {
                const meta = BY_STATE[quest.state];
                const sub = quest.kind === "subquest";
                return (
                  <li
                    key={quest.id}
                    className={`flex break-inside-avoid items-start gap-1.5 py-0.5 leading-snug ${
                      sub ? "pl-4 text-xs opacity-80" : "text-sm"
                    }`}
                  >
                    <span aria-hidden className={`w-3.5 shrink-0 text-center text-xs ${meta.tone}`}>
                      {meta.mark}
                    </span>
                    <span className={`min-w-0 ${meta.tone}`}>
                      <span className="sr-only">{t(meta.label)}: </span>
                      {sub
                        ? (quest.name ?? "").replace(/^Recipe for Disaster - /, "")
                        : (quest.name ?? t("Quest #{id}", { id: quest.id }))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`font-osrs rounded border px-2 py-0.5 text-sm transition-colors ${
        active
          ? "border-osrs-gold-bright/70 bg-osrs-bronze/40 text-osrs-parchment"
          : "border-osrs-bronze/40 text-osrs-parchment-dark/80 hover:bg-osrs-bronze/20"
      }`}
    >
      {children}
    </button>
  );
}
