/**
 * Clan bank card on a group's public page (web131a): the balance, what has
 * come in and gone out, the top donors and the latest activity. Donor names
 * and activity are left out when the group hides them (the backend sends
 * null). Bonds (suggestion #253) are their own balance, shown once the clan
 * has recorded any. Server-safe: no hooks.
 */
import type { Route } from "next";
import Link from "next/link";
import { BANK_KIND_LABELS, type GroupBankEntry, type GroupBankSummary } from "@droptracker/api-types";
import { Card } from "@/components/ui";
import { CountUp } from "@/components/count-up";
import { GpAmount } from "@/components/gp-amount";
import { entityPath } from "@/lib/slug";
import { formatDate } from "@/lib/format";
import { bondsText, isBond } from "@/lib/group-bank";
import { getT } from "@/lib/i18n/server";
import { rich, type Translator } from "@/lib/i18n";

const RECENT_SHOWN = 5;

function Name({ playerId, rsn, t }: { playerId: number | null; rsn: string | null; t: Translator }) {
  if (!rsn) return <span className="text-osrs-parchment-dark/60">{t("Someone")}</span>;
  if (playerId == null) return <span>{rsn}</span>;
  return (
    <Link href={entityPath("players", playerId, rsn) as Route} className="hover:text-osrs-gold-bright">
      {rsn}
    </Link>
  );
}

function activityLine(e: GroupBankEntry, t: Translator) {
  const name = { name: () => <Name playerId={e.player_id} rsn={e.rsn} t={t} /> };
  if (e.kind === "donation") {
    return rich(t, "<name/> donated", name);
  }
  if (e.kind === "event_buyin") {
    return e.event_name
      ? rich(t, "<name/> bought in to {event}", name, { event: e.event_name })
      : rich(t, "<name/> bought in to an event", name);
  }
  if (e.kind === "event_transfer" && e.amount.value > 0) {
    return e.event_name ? (
      <>{t("Back from {event}", { event: e.event_name })}</>
    ) : (
      <>{t("Back from an event")}</>
    );
  }
  if (e.kind === "event_transfer") {
    return e.outside_event ? (
      <>{t("Set aside for {event}", { event: e.event_name ?? "" })}</>
    ) : e.event_name ? (
      <>{t("Moved to {event}", { event: e.event_name })}</>
    ) : (
      <>{t("Moved to an event")}</>
    );
  }
  if (e.kind === "payout") {
    return rich(t, "Paid to <name/>", name);
  }
  return <>{t(BANK_KIND_LABELS[e.kind])}</>;
}

export async function GroupBankPanel({
  bank,
  manageHref,
}: {
  bank: GroupBankSummary;
  /** The admin Bank tab, for viewers who can manage it. */
  manageHref?: string | null;
}) {
  const t = await getT();
  const balance = bank.balance ?? { value: 0, value_formatted: "0" };
  const recent = (bank.recent ?? []).slice(0, RECENT_SHOWN);
  const donors = bank.top_donors ?? [];
  const bonds = bank.bonds;
  return (
    <section className="rise-in">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="heading-rule text-osrs-gold flex-1 pb-1 text-lg font-semibold">{t("Clan bank")}</h2>
        {manageHref && (
          <Link
            href={manageHref as Route}
            className="text-osrs-parchment-dark/70 shrink-0 text-sm hover:text-osrs-gold-bright"
          >
            {t("Manage bank →")}
          </Link>
        )}
      </div>
      <Card padding="p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-osrs-parchment-dark/60 text-xs tracking-wide uppercase">{t("Balance")}</div>
            <div
              className={`text-3xl font-bold tabular-nums ${balance.value < 0 ? "text-osrs-red" : "text-osrs-gold-bright"}`}
            >
              <CountUp value={balance.value} formatted={balance.value_formatted} /> gp
            </div>
          </div>
          <dl className="flex gap-6 text-sm">
            <div>
              <dt className="text-osrs-parchment-dark/60 text-xs">{t("Donated")}</dt>
              <dd className="text-osrs-green font-semibold tabular-nums">
                {bank.donated_total?.value_formatted ?? "0"}
              </dd>
            </div>
            <div>
              <dt className="text-osrs-parchment-dark/60 text-xs">{t("Paid out")}</dt>
              <dd className="font-semibold tabular-nums">{bank.paid_out_total?.value_formatted ?? "0"}</dd>
            </div>
            {bonds.count > 0 && (
              <div>
                <dt className="text-osrs-parchment-dark/60 text-xs">{t("Bonds")}</dt>
                <dd
                  className={`font-semibold tabular-nums ${bonds.balance < 0 ? "text-osrs-red" : "text-osrs-gold-bright"}`}
                >
                  {bonds.balance.toLocaleString("en-US")}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-osrs-parchment-dark/60 text-xs">{t("Donors")}</dt>
              <dd className="font-semibold tabular-nums">{bank.donor_count}</dd>
            </div>
          </dl>
        </div>

        {(donors.length > 0 || recent.length > 0) && (
          <div className="border-osrs-bronze/15 mt-5 grid gap-6 border-t pt-4 md:grid-cols-2">
            {donors.length > 0 && (
              <div className="min-w-0">
                <h3 className="text-osrs-parchment-dark/70 mb-2 text-xs font-semibold tracking-wide uppercase">
                  {t("Top donors")}
                </h3>
                <ol className="space-y-1.5 text-sm">
                  {donors.slice(0, 5).map((d, i) => (
                    <li key={`${d.player_id ?? d.rsn}-${i}`} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate">
                        <span className="text-osrs-parchment-dark/50 mr-2 tabular-nums">{i + 1}.</span>
                        <Name playerId={d.player_id} rsn={d.rsn} t={t} />
                      </span>
                      <GpAmount money={d.total} />
                    </li>
                  ))}
                </ol>
              </div>
            )}
            {recent.length > 0 && (
              <div className="min-w-0">
                <h3 className="text-osrs-parchment-dark/70 mb-2 text-xs font-semibold tracking-wide uppercase">
                  {t("Recent activity")}
                </h3>
                <ul className="space-y-1.5 text-sm">
                  {recent.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {activityLine(e, t)}
                        <span className="text-osrs-parchment-dark/50 ml-2 text-xs">{formatDate(e.created_at, t)}</span>
                      </span>
                      <span
                        className={`shrink-0 tabular-nums ${e.amount.value < 0 ? "text-osrs-red" : "text-osrs-green"}`}
                      >
                        {isBond(e) ? (
                          <>
                            {e.amount.value < 0 ? "-" : "+"}
                            {bondsText(e.amount.value, t)}
                          </>
                        ) : (
                          <>
                            {e.amount.value < 0 ? "" : "+"}
                            {e.amount.value_formatted}
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </section>
  );
}
