"use client";

/**
 * Lightning rounds on the public event page (suggestion #306). Players see a
 * round once it starts; before that they are only told that this event has
 * surprise rounds. The API never sends them a planned one.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { EventDetail, LightningRounds } from "@droptracker/api-types";
import { LocalTime, RelativeTime } from "@/components/local-time";
import { useT } from "@/lib/i18n/areas/events";
import { effectLines, phaseAt, scopeText } from "@/lib/lightning";
import { useEventStream } from "@/lib/use-event-stream";

export function LightningRoundsCard({
  event,
  data,
}: {
  event: Pick<EventDetail, "id" | "kind" | "status" | "competition">;
  data: LightningRounds | null;
}) {
  const t = useT();
  const router = useRouter();
  const live = event.status === "active";
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState(data?.now ?? 0);

  useEffect(() => {
    setNow(Date.now() / 1000);
    const tick = setInterval(() => setNow(Date.now() / 1000), 15_000);
    return () => {
      clearInterval(tick);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  useEventStream(live ? [`event:${event.id}`] : [], (frame) => {
    if ((frame.data as { kind?: string } | undefined)?.kind !== "lightning" || timer.current) return;
    // Everyone watching gets this at once: spread the reloads over a few seconds.
    timer.current = setTimeout(() => {
      timer.current = null;
      router.refresh();
    }, Math.random() * 4000);
  });

  if (!data?.surprise_rounds) return null;
  // An organiser's own page must match what players see here.
  const started = data.rounds.filter((r) => phaseAt(r, now) !== "upcoming");
  if (!started.length && !live) return null;
  const rounds = [...started].sort((a, b) => b.starts_at - a.starts_at);

  return (
    <section className="border-osrs-gold/40 bg-osrs-brown-dark/30 rounded-lg border p-4">
      <h2 className="text-osrs-gold text-base font-semibold">⚡ {t("Lightning rounds")}</h2>
      <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
        {live
          ? t("Surprise bonuses can start at any time during this event. Keep an eye out.")
          : t("The surprise bonuses that ran during this event.")}
      </p>
      {rounds.length > 0 && (
        <ul className="mt-3 space-y-3">
          {rounds.map((round) => {
            const active = live && phaseAt(round, now) === "active";
            const scope = scopeText(round);
            return (
              <li
                key={round.id}
                className={`rounded border p-3 text-sm ${active ? "border-osrs-gold bg-osrs-gold/10" : "border-osrs-bronze/30"}`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-osrs-gold-bright font-semibold">{round.title}</span>
                  <span className="text-osrs-parchment-dark/60 text-xs">
                    {active ? (
                      <RelativeTime unix={round.ends_at} prefix={t("ends")} />
                    ) : (
                      <LocalTime unix={round.starts_at} />
                    )}
                  </span>
                </div>
                <p>{effectLines(round, event, t).join(" · ")}</p>
                {scope && (
                  <p className="text-osrs-parchment-dark/70">{t("Counts for: {what}", { what: scope })}</p>
                )}
                {round.description && (
                  <p className="text-osrs-parchment-dark/70 mt-1 whitespace-pre-line">{round.description}</p>
                )}
                {round.winner && (
                  <p className="mt-1">
                    {t("First: {who}", {
                      who: round.winner.team_name ?? round.winner.player_name ?? t("Unknown"),
                    })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
