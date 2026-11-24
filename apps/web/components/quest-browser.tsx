"use client";

/**
 * A player's quests as the in-game quest list shows them: every quest by
 * name, green when finished, yellow when started, red when untouched
 * (suggestion #258). The states come from the plugin's account sync, so the
 * list is as fresh as the player's last sync and includes miniquests.
 *
 * A payload without the list (a backend that predates it) falls back to the
 * three counts alone.
 */
import { useState } from "react";
import type { PlayerQuest } from "@droptracker/api-types";
import { filterQuests, type QuestStateFilter } from "@/lib/player-progress";

type QuestCounts = {
  finished: number;
  in_progress: number;
  not_started: number;
  list?: PlayerQuest[];
};

const STATES: { key: Exclude<QuestStateFilter, "all">; label: string; tone: string; mark: string }[] = [
  { key: "finished", label: "Completed", tone: "text-osrs-green", mark: "✔" },
  { key: "in_progress", label: "Started", tone: "text-osrs-gold-bright", mark: "•" },
  { key: "not_started", label: "Not started", tone: "text-osrs-red", mark: "✘" },
];
const BY_STATE = Object.fromEntries(STATES.map((s) => [s.key, s])) as Record<
  PlayerQuest["state"],
  (typeof STATES)[number]
>;

export function QuestBrowser({ quests }: { quests: QuestCounts }) {
  const [state, setState] = useState<QuestStateFilter>("all");
  const [search, setSearch] = useState("");

  const list = quests.list ?? [];
  const total = quests.finished + quests.in_progress + quests.not_started;
  const shown = filterQuests(list, state, search);

  return (
    <div>
      {total > 0 && (
        <div className="border-osrs-bronze/30 border-b p-2.5">
          <div className="border-osrs-bronze/50 bg-osrs-surface-3 relative h-7 overflow-hidden rounded border">
            <div
              className="bg-osrs-green/70 absolute inset-y-0 left-0"
              style={{ width: `${Math.min(100, (quests.finished / total) * 100)}%` }}
            />
            <div className="font-osrs text-osrs-parchment absolute inset-0 flex items-center justify-center gap-1.5 px-2 text-sm [text-shadow:1px_1px_0_#000]">
              <img src="/osrs/quest.png" alt="" className="size-4 [image-rendering:pixelated]" />
              <span className="truncate">
                Quests completed: {quests.finished}/{total}
              </span>
            </div>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <ul className="font-osrs divide-osrs-bronze/20 divide-y">
          {STATES.map((row) => (
            <li key={row.key} className="flex items-baseline justify-between px-3 py-1.5 text-sm">
              <span className="text-osrs-parchment-dark/70">{row.label}</span>
              <span className={`tabular-nums ${row.tone}`}>{quests[row.key].toLocaleString()}</span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="border-osrs-bronze/25 flex flex-wrap items-center gap-2 border-b p-2.5">
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter quests by state">
              <FilterButton active={state === "all"} onClick={() => setState("all")}>
                All <span className="tabular-nums opacity-70">{total}</span>
              </FilterButton>
              {STATES.map((row) => (
                <FilterButton
                  key={row.key}
                  active={state === row.key}
                  onClick={() => setState(row.key)}
                >
                  <span className={row.tone}>{row.label}</span>{" "}
                  <span className="tabular-nums opacity-70">{quests[row.key]}</span>
                </FilterButton>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quests"
              aria-label="Search quests"
              className="border-osrs-bronze/50 bg-osrs-surface-3 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:border-osrs-gold-bright ml-auto w-full min-w-0 rounded border px-2 py-1 text-sm outline-none sm:w-48"
            />
          </div>

          {shown.length === 0 ? (
            <p className="text-osrs-parchment-dark/60 p-4 text-sm">No quests match.</p>
          ) : (
            <ul className="font-osrs max-h-[30rem] columns-1 gap-x-4 overflow-y-auto p-3 sm:columns-2 lg:columns-3">
              {shown.map((quest) => {
                const meta = BY_STATE[quest.state];
                return (
                  <li
                    key={quest.id}
                    className="flex break-inside-avoid items-start gap-1.5 py-0.5 text-sm leading-snug"
                  >
                    <span aria-hidden className={`w-3.5 shrink-0 text-center text-xs ${meta.tone}`}>
                      {meta.mark}
                    </span>
                    <span className={`min-w-0 ${meta.tone}`}>
                      <span className="sr-only">{meta.label}: </span>
                      {quest.name ?? `Quest #${quest.id}`}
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
