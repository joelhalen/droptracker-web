"use client";

/**
 * Group subscription management (pool model). A group's tier is funded by
 * contribution "legs" — independent recurring payments from different members
 * (a legacy PayPal agreement counts as a leg). The effective tier is whatever
 * the live pool total covers, so this page shows the pool, its legs, and
 * difference-priced upgrade cards ("+$Y/mo") instead of plan switching.
 */
import { useState, useTransition } from "react";
import type {
  GroupSubscription,
  GroupSubscriptionLeg,
  SubscriptionTier,
} from "@droptracker/api-types";
import { formatDate, formatPrice } from "@/lib/format";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Badge, Button, EmptyState, SubscriptionStatusBadge, TierBadge } from "@/components/ui";
import { InlineMarkdown } from "@/components/markdown";
import {
  cancelLeg,
  openBillingPortal,
  resumeLeg,
  startCheckout,
} from "@/app/(site)/(admin)/groups/[id]/subscription/actions";
import { useT } from "@/lib/i18n/areas/groups";
import type { Translator } from "@/lib/i18n";

const fmtUsd = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function legPayerLabel(leg: GroupSubscriptionLeg, t: Translator): string {
  if (leg.provider === "nitro") return t("Member Nitro boosts");
  if (leg.user_name) return leg.user_name;
  if (leg.provider === "manual") return t("Comped (staff grant)");
  if (leg.provider === "paypal") return t("Legacy PayPal agreement");
  return t("Unknown payer");
}

export function SubscriptionManager({
  groupId,
  tiers,
  initial,
  highlightTierKey,
}: {
  groupId: number;
  tiers: SubscriptionTier[];
  initial: GroupSubscription;
  /** Tier deep-linked from /premium (`?tier=`) — its plan card gets a gold ring. */
  highlightTierKey?: string;
}) {
  const t = useT();
  const [sub, setSub] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const paidTiers = tiers.filter((tier) => tier.price_cents > 0);
  const isActive = sub.status === "active" || sub.status === "trialing";
  const poolTotal = sub.total_monthly_cents ?? 0;
  const legs = sub.legs ?? [];
  const liveLegs = legs.filter((l) => l.status === "active" || l.status === "trialing");

  const redirectOrNotice = (url: string | null) => {
    if (url) {
      window.location.href = url;
    } else {
      setNotice(t("Billing is not configured in this environment yet."));
    }
  };

  const onCheckout = (tierKey: string) =>
    startTransition(async () => {
      setNotice(null);
      setError(null);
      try {
        const { url } = await startCheckout(groupId, tierKey);
        redirectOrNotice(url);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't start checkout. Please try again.")));
      }
    });

  const onPortal = () =>
    startTransition(async () => {
      setNotice(null);
      setError(null);
      try {
        const { url } = await openBillingPortal(groupId);
        redirectOrNotice(url);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't open the billing portal. Please try again.")));
      }
    });

  const onCancelLeg = (legId: number) =>
    startTransition(async () => {
      setError(null);
      try {
        setSub(await cancelLeg(groupId, legId));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't cancel the contribution. Please try again.")));
      }
    });

  const onResumeLeg = (legId: number) =>
    startTransition(async () => {
      setError(null);
      try {
        setSub(await resumeLeg(groupId, legId));
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't resume the contribution. Please try again.")));
      }
    });

  return (
    <div className="space-y-8">
      {/* Current plan (effective pool view) */}
      <section className="bg-osrs-surface-1 border-osrs-bronze/30 shadow-osrs-card rounded-xl border p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-osrs-parchment-dark/70 text-xs uppercase tracking-wide">
              {t("Current plan")}
            </div>
            <div className="text-osrs-gold flex flex-wrap items-center gap-2 text-2xl font-bold">
              {tiers.find((tier) => tier.key === sub.tier_key)?.name ?? t("Free")}
              <TierBadge
                tierKey={sub.tier_key}
                name={tiers.find((tier) => tier.key === sub.tier_key)?.name}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
              {sub.status !== "none" && <SubscriptionStatusBadge status={sub.status} />}
              {poolTotal > 0 && (
                <span className="text-osrs-parchment-dark/80">
                  {t.plural(
                    liveLegs.length,
                    "{amount}/mo pooled from {count} contribution",
                    "{amount}/mo pooled from {count} contributions",
                    { amount: fmtUsd(poolTotal) },
                  )}
                </span>
              )}
              {/* Boosts, not boosters — one member can place several. */}
              {sub.nitro && (sub.nitro.boost_count ?? sub.nitro.booster_count) > 0 && (
                <span className="text-osrs-parchment-dark/80">
                  {t.plural(
                    sub.nitro.boost_count ?? sub.nitro.booster_count,
                    "incl. {amount}/mo from {count} Discord boost",
                    "incl. {amount}/mo from {count} Discord boosts",
                    { amount: fmtUsd(sub.nitro.monthly_cents) },
                  )}
                </span>
              )}
              {sub.current_period_end && (
                <span className="text-osrs-parchment-dark/60">
                  {sub.cancel_at_period_end
                    ? t("ends {date}", { date: formatDate(sub.current_period_end, t) })
                    : t("next renewal {date}", { date: formatDate(sub.current_period_end, t) })}
                </span>
              )}
            </div>
          </div>

          {isActive && (
            <Button variant="ghost" size="sm" onClick={onPortal} disabled={pending}>
              {t("Manage my billing")}
            </Button>
          )}
        </div>

        {sub.cancel_at_period_end && (
          <p className="text-osrs-red mt-3 text-sm">
            {t("Every contribution is winding down — the plan ends on {date}.", {
              date: formatDate(sub.current_period_end, t),
            })}
          </p>
        )}
        {notice && <p className="text-osrs-parchment-dark/70 mt-3 text-sm">{notice}</p>}
        {error && <Alert variant="error" className="mt-3">{error}</Alert>}
      </section>

      {/* Contribution legs */}
      {legs.length > 0 && (
        <section>
          <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
            {t("Contributions")}
          </h2>
          <p className="text-osrs-parchment-dark/70 mb-3 text-sm">
            {t(
              "Independent recurring payments that add up to the group's plan. If one lapses, the plan drops to whatever the remaining contributions still cover.",
            )}
          </p>
          <div className="border-osrs-bronze/20 overflow-x-auto rounded border">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-osrs-gold/80 text-left">
                  <th className="px-3 py-2">{t("Payer")}</th>
                  <th className="px-3 py-2 text-right">{t("Amount")}</th>
                  <th className="px-3 py-2">{t("Provider")}</th>
                  <th className="px-3 py-2">{t("Status")}</th>
                  <th className="px-3 py-2">{t("Renews")}</th>
                  <th className="px-3 py-2 text-right">{t("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {legs.map((leg) => (
                  <tr key={leg.id} className="border-osrs-bronze/20 border-t">
                    <td className="px-3 py-2">
                      {legPayerLabel(leg, t)}
                      {leg.mine && (
                        <Badge variant="sky" className="ml-2">
                          {t("You")}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {leg.amount_cents != null ? `${fmtUsd(leg.amount_cents)}/mo` : "—"}
                    </td>
                    <td className="px-3 py-2 capitalize">{leg.provider ?? "—"}</td>
                    <td className="px-3 py-2">
                      <SubscriptionStatusBadge status={leg.status} />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {leg.current_period_end ? (
                        <span className={leg.cancel_at_period_end ? "text-osrs-red" : ""}>
                          {leg.cancel_at_period_end
                            ? t("ends {date}", { date: formatDate(leg.current_period_end, t) })
                            : formatDate(leg.current_period_end, t)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {(leg.status === "active" || leg.status === "trialing") &&
                        leg.provider !== "manual" &&
                        leg.provider !== "nitro" &&
                        (leg.cancel_at_period_end ? (
                          <button
                            onClick={() => onResumeLeg(leg.id)}
                            disabled={pending}
                            className="text-osrs-gold-bright text-xs hover:underline disabled:opacity-50"
                          >
                            {t("Resume")}
                          </button>
                        ) : (
                          <button
                            onClick={() => onCancelLeg(leg.id)}
                            disabled={pending}
                            className="text-osrs-red text-xs hover:underline disabled:opacity-50"
                          >
                            {t("Cancel")}
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Available tiers (difference-priced) */}
      <section>
        <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">{t("Plans")}</h2>
        {paidTiers.length === 0 && <EmptyState title={t("No paid plans are available right now")} />}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {paidTiers.map((tier) => {
            const covered = poolTotal >= tier.price_cents && isActive;
            const delta = tier.price_cents - poolTotal;
            const current = sub.tier_key === tier.key && isActive;
            return (
              <div
                key={tier.key}
                className={`bg-osrs-surface-1 shadow-osrs-card flex flex-col rounded-xl border p-5 ${
                  tier.key === highlightTierKey
                    ? "border-osrs-gold ring-osrs-gold/40 ring-1"
                    : tier.recommended
                      ? "border-osrs-gold/60"
                      : "border-osrs-bronze/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-osrs-gold-bright text-lg font-semibold">{tier.name}</span>
                  {current ? (
                    <Badge variant="green">{t("Current")}</Badge>
                  ) : covered ? (
                    <Badge variant="green">{t("Covered")}</Badge>
                  ) : (
                    tier.recommended && <Badge variant="gold">{t("Popular")}</Badge>
                  )}
                </div>
                <div className="text-osrs-parchment mt-1 text-2xl font-bold">{formatPrice(tier, t)}</div>
                {tier.description && (
                  <p className="text-osrs-parchment-dark/70 mt-1 text-sm">{tier.description}</p>
                )}
                <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                  {tier.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <span className="text-osrs-green">✓</span>
                      <InlineMarkdown>{f}</InlineMarkdown>
                    </li>
                  ))}
                </ul>
                <Button
                  variant="secondary"
                  onClick={() => onCheckout(tier.key)}
                  disabled={pending || covered}
                  className="mt-5 px-3 disabled:cursor-default"
                >
                  {covered
                    ? current
                      ? t("Current plan")
                      : t("Already covered")
                    : poolTotal > 0
                      ? t("Upgrade — +{amount}/mo", { amount: fmtUsd(delta) })
                      : t("Subscribe")}
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
