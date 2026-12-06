"use client";

import type { PbBossBoard } from "@droptracker/api-types";
import { BoardCard } from "@/components/pb-board-card";
import { EmptyState } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/players";

/**
 * The per-team-size leaderboards for one boss. Shared by the global
 * /personal-bests/[npcId] page and the group "Personal bests" tab
 * (group-scoped boards additionally cite each entry's global rank). Each
 * board is a client card so a time can be expanded to the gear, inventory and
 * character model it was set with (see pb-board-card.tsx).
 */
export function PbBoards({ board }: { board: PbBossBoard }) {
  const t = useT();
  const isGroupScoped = board.group_id != null;
  if (board.boards.length === 0) {
    return (
      <EmptyState
        title={t("No ranked times")}
        hint={t("Personal bests appear here once members submit kill times with the plugin.")}
      />
    );
  }
  return (
    <div className="stagger-children grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      {board.boards.map((b) => (
        <BoardCard key={b.team_size} board={b} isGroupScoped={isGroupScoped} />
      ))}
    </div>
  );
}
