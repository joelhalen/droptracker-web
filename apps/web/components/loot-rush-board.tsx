"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { LootRushBoard, LootRushDecision, LootRushQueue } from "@droptracker/api-types";
import { submitLootRushReview } from "@/app/(site)/(public)/events/[id]/actions";
import { Button, Card, fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import { LocalTime } from "@/components/local-time";
import { displayGp } from "@/lib/loot-rush";

export function LootRushStandings({
  board,
  sources,
  rotation,
  active,
  queue,
}: {
  board: LootRushBoard | null;
  sources: string[];
  rotation?: { start: number; end: number; names: string[] }[];
  active: boolean;
  queue?: LootRushQueue | null;
}) {
  const t = useT();
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(50);
  const [pending, startTransition] = useTransition();
  const final = board?.status === "final";
  useEffect(() => {
    if (!active || final) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30000);
    return () => clearInterval(timer);
  }, [active, final, router]);
  const refresh = (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {pending ? t("Refreshing…") : t("Refresh")}
    </Button>
  );
  if (!board)
    return (
      <Card className="space-y-3">
        <h2 className="text-osrs-gold font-semibold">{t("Loot Rush")}</h2>
        <p>{t("Standings are unavailable. Please check again shortly.")}</p>
        {refresh}
      </Card>
    );
  const { rules, standings } = board;
  const teams = rules.competitors === "team";
  const matches = standings.filter((r) =>
    r.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <div className="min-w-0 space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-osrs-gold text-xl font-bold">
            {rules.ranking === "total_gp" ? t("Loot Rush · total GP") : t("Jackpot · largest drop")}
          </h2>
          <span className="text-osrs-parchment-dark text-xs uppercase tracking-wide">
            {final ? t("Final") : t("Provisional")} · {t("Revision")} {board.revision}
          </span>
        </div>
        <p className="text-sm">
          {teams ? t("Teams") : t("Players")} ·{" "}
          {rules.credit === "full_value" ? t("Full value to looter") : t("Recorded shares")} ·{" "}
          {board.paused ? t("Scoring paused") : sources.length ? sources.join(", ") : t("All tracked sources")}
        </p>
        {!!rotation?.length && (
          <details className="text-sm">
            <summary className="cursor-pointer">{t("Boss rotation")}</summary>
            <ol className="mt-2 space-y-2">
              {rotation.map(slot => (
                <li key={slot.start}>
                  <LocalTime unix={slot.start} /> – <LocalTime unix={slot.end} /> · {slot.names.join(", ")}
                </li>
              ))}
            </ol>
          </details>
        )}
        {teams && rules.credit === "recorded_shares" && (
          <p className="text-sm">{t("Teammates’ shares of the same drop count together.")}</p>
        )}
        {board.pending_count > 0 && (
          <p className="text-osrs-gold bg-osrs-surface-2 rounded-lg p-3 text-sm">
            {t("Pending drops")} · {board.pending_count}.{" "}
            {final
              ? t("These were still awaiting review when the event ended, so they did not count.")
              : t("They count once approved. Anything still pending when the event ends does not count.")}
          </p>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          <input
            type="search"
            aria-label={t("Filter standings")}
            placeholder={teams ? t("Find a team") : t("Find a player")}
            className={fieldInputClass + " min-w-0 flex-1"}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(50);
            }}
          />
          {!final && refresh}
        </div>
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="text-osrs-parchment-dark text-xs uppercase">
            <tr>
              <th scope="col" className="w-12 py-2">
                {t("Rank")}
              </th>
              <th scope="col">{teams ? t("Team") : t("Player")}</th>
              <th scope="col" className="text-right">
                {t("Score")}
              </th>
            </tr>
          </thead>
          <tbody>
            {matches.slice(0, limit).map((row) => (
              <tr
                key={row.competitor_id}
                className={
                  "border-osrs-bronze/25 border-t " +
                  (row.rank === 1 ? "text-osrs-gold font-semibold" : "")
                }
              >
                <td className="py-3">{row.rank ?? "—"}</td>
                <th scope="row" className="break-words pr-2 font-medium">
                  {row.name}
                </th>
                <td className="text-right">{displayGp(row.gp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!matches.length && (
          <p>{standings.length ? t("No matching entrants.") : t("No entrants yet.")}</p>
        )}
        {matches.length > limit && (
          <Button variant="secondary" onClick={() => setLimit((n) => n + 50)}>
            {t("Show more")}
          </Button>
        )}
      </Card>
      {active && !final && queue !== undefined && (
        <ReviewPanel eventId={board.event_id} queue={queue} />
      )}
    </div>
  );
}

function ReviewPanel({ eventId, queue }: { eventId: number; queue: LootRushQueue | null }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [choice, setChoice] = useState<LootRushDecision | null>(null);
  const current = queue?.find(
    (r) => r.drop_id === choice?.drop_id && r.revision === choice.revision,
  );
  if (!queue) return <Card>{t("Review queue unavailable. Refresh to retry.")}</Card>;
  const decisions = {
    approve: t("Approve submission"),
    exclude: t("Exclude drop"),
    reset: t("Clear decision"),
  };
  return (
    <Card className="space-y-3 text-sm">
      <h3 className="text-osrs-gold font-semibold">
        {t("Drops awaiting review")} · {queue.length}
      </h3>
      <p role="status">{notice}</p>
      {queue.length === 0 ? (
        <p>{t("No drops awaiting review.")}</p>
      ) : (
        <p>
          {t(
            "Check the original drop before deciding. Drops held by clan moderation clear from the clan's own review queue. Decisions are logged. Up to 100 pending drops appear at once.",
          )}
        </p>
      )}
      {queue.map((row) => (
        <div
          key={row.drop_id}
          className="border-osrs-bronze/30 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
        >
          <div>
            <strong>
              {t("Drop")} #{row.drop_id}
            </strong>
            {row.player_name ? ` · ${row.player_name}` : ""}
            {row.gp ? ` · ${displayGp(row.gp)}` : ""} ·{" "}
            {row.reason === "confirmation" ? t("Needs confirmation") : t("Clan moderation")}
          </div>
          <select
            aria-label={t("Decision for drop") + " " + row.drop_id}
            className={fieldInputClass}
            disabled={pending}
            value={current === row ? choice?.decision : ""}
            onChange={(e) => {
              setNotice("");
              setChoice(
                e.target.value
                  ? {
                      drop_id: row.drop_id,
                      revision: row.revision,
                      decision: e.target.value as LootRushDecision["decision"],
                    }
                  : null,
              );
            }}
          >
            <option value="">{t("Choose action")}</option>
            {Object.entries(decisions).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          {current === row && choice && (
            <Button
              disabled={pending}
              size="sm"
              onClick={() =>
                start(async () => {
                  try {
                    const result = await submitLootRushReview(eventId, choice);
                    setNotice(
                      result === "ok"
                        ? t("Decision recorded. Check the queue for remaining issues.")
                        : result === "stale"
                          ? t("Drop changed. Review the new revision.")
                          : t("Unable to save. Check permissions and retry."),
                    );
                  } catch {
                    setNotice(t("Could not confirm the result. Refresh before retrying."));
                  }
                  setChoice(null);
                  router.refresh();
                })
              }
            >
              {t("Confirm")} · #{row.drop_id}
            </Button>
          )}
        </div>
      ))}
    </Card>
  );
}
