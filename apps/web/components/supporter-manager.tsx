"use client";

import { useEffect, useState, useTransition } from "react";
import type { SubscriptionTier, UserSubscription } from "@droptracker/api-types";
import { formatDate, formatPrice } from "@/lib/format";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Badge, Button, SubscriptionStatusBadge } from "@/components/ui";
import { InlineMarkdown } from "@/components/markdown";
import { QuantityInput } from "@/components/quantity-input";
import {
  cancelSupporter,
  getSupporterStatus,
  openSupporterPortal,
  resumeSupporter,
  startSupporterCheckout,
} from "@/app/(site)/(public)/premium/actions";
import { useT } from "@/lib/i18n/areas/account";
import { rich } from "@/lib/i18n";

/**
 * Personal supporter subscription card for the /premium page.
 *
 * The page is statically revalidated, so the signed-in user's subscription
 * state is fetched client-side via a server action after mount; signed-out
 * visitors just see the subscribe button (checkout prompts sign-in).
 */
/** Minor units → "$7.50" / "$5" style display. */
function formatAmount(cents: number, currency = "USD"): string {
  return (cents / 100).toLocaleString(undefined, {
    style: "currency",
    currency,
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
}

export function SupporterManager({ tiers }: { tiers: SubscriptionTier[] }) {
  const t = useT();
  const [sub, setSub] = useState<UserSubscription | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Pay-what-you-want amount per tier, in whole dollars (input granularity).
  const [amounts, setAmounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    getSupporterStatus()
      .then((s) => {
        if (!cancelled) setSub(s);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const paidTiers = tiers.filter((tier) => tier.price_cents > 0);
  if (paidTiers.length === 0) return null;
  const isActive = sub != null && (sub.status === "active" || sub.status === "trialing");
  // Perks without a live subscription = a complimentary grant (e.g. the Bug
  // Tester badge). Subscribing still works — it stacks as direct support.
  const complimentary =
    sub != null && !isActive && Boolean(sub.entitlements?.dm_submissions);

  const redirectOrNotice = (url: string | null) => {
    if (url) {
      window.location.href = url;
    } else {
      setNotice(t("Billing is not configured in this environment yet."));
    }
  };

  const run = (fn: () => Promise<void>, fallbackMessage: string) =>
    startTransition(async () => {
      setNotice(null);
      setError(null);
      try {
        await fn();
      } catch (err) {
        setError(getErrorMessage(err, fallbackMessage));
      }
    });

  const onCheckout = (tierKey: string, amountCents: number) =>
    run(async () => {
      const { url } = await startSupporterCheckout(tierKey, amountCents);
      redirectOrNotice(url);
    }, t("Couldn't start checkout. Sign in first, then try again."));

  const onPortal = () =>
    run(async () => {
      const { url } = await openSupporterPortal();
      redirectOrNotice(url);
    }, t("Couldn't open the billing portal. Please try again."));

  const onCancel = () =>
    run(async () => {
      setSub(await cancelSupporter());
    }, t("Couldn't cancel the subscription. Please try again."));

  const onResume = () =>
    run(async () => {
      setSub(await resumeSupporter());
    }, t("Couldn't resume the subscription. Please try again."));

  return (
    // scroll-mt clears the sticky header when arriving via /premium#supporter.
    <section id="supporter" className="mx-auto max-w-4xl scroll-mt-24 space-y-4">
      <header className="text-center">
        <h2 className="text-osrs-gold text-2xl font-bold">{t("Unlock Perks for You & Support the Project")}</h2>
        <p className="text-osrs-parchment-dark/80 mx-auto mt-1 max-w-xl text-sm">
          {t(
            "A personal subscription that supports the project and unlocks perks for you — the bot DMs you your own submissions, filtered how you like, and your public profile carries supporter flair. Pay any amount you like, separate from (or in addition to) your group's plan.",
          )}
        </p>
      </header>

      <div className="mx-auto grid max-w-2xl gap-4 sm:grid-cols-1">
        {paidTiers.map((tier) => {
          const current = isActive && sub?.tier_key === tier.key;
          const minDollars = Math.max(1, Math.ceil(tier.price_cents / 100));
          // Raw input value — validated (not clamped) so typing isn't fought.
          const chosenDollars = amounts[tier.key] ?? minDollars;
          const amountValid = Number.isFinite(chosenDollars) && chosenDollars >= minDollars;
          const quickPicks = Array.from(new Set([minDollars, 10, 25])).filter(
            (v) => v >= minDollars,
          );
          return (
            <div
              key={tier.key}
              className="bg-osrs-surface-1 shadow-osrs-card border-osrs-gold/40 flex flex-col rounded-xl border p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-osrs-gold-bright flex items-center gap-2 text-lg font-semibold">
                  {tier.name}
                  {current && <Badge variant="green">{t("Active")}</Badge>}
                </span>
                <span className="text-osrs-parchment text-2xl font-bold">
                  {rich(
                    t,
                    "<from>from </from>{price}",
                    {
                      from: (c) => (
                        <span className="text-osrs-parchment-dark/60 text-sm font-normal">{c}</span>
                      ),
                    },
                    { price: formatPrice(tier, t) },
                  )}
                </span>
              </div>
              {tier.description && (
                <p className="text-osrs-parchment-dark/70 mt-1 text-sm">{tier.description}</p>
              )}
              <ul className="mt-4 space-y-1.5 text-sm">
                {tier.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-osrs-green">✓</span>
                    <InlineMarkdown>{f}</InlineMarkdown>
                  </li>
                ))}
              </ul>

              {current && sub ? (
                <div className="mt-5 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <SubscriptionStatusBadge status={sub.status} />
                    {sub.current_period_end && (
                      <span className="text-osrs-parchment-dark/60">
                        {sub.amount_cents
                          ? sub.cancel_at_period_end
                            ? t("ends {date} at {amount}/mo", {
                                date: formatDate(sub.current_period_end, t),
                                amount: formatAmount(sub.amount_cents),
                              })
                            : t("renews {date} at {amount}/mo", {
                                date: formatDate(sub.current_period_end, t),
                                amount: formatAmount(sub.amount_cents),
                              })
                          : sub.cancel_at_period_end
                            ? t("ends {date}", { date: formatDate(sub.current_period_end, t) })
                            : t("renews {date}", { date: formatDate(sub.current_period_end, t) })}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" size="sm" onClick={onPortal} disabled={pending}>
                      {t("Manage billing")}
                    </Button>
                    {sub.cancel_at_period_end ? (
                      <Button variant="secondary" size="sm" onClick={onResume} disabled={pending}>
                        {t("Resume")}
                      </Button>
                    ) : (
                      <button
                        onClick={onCancel}
                        disabled={pending}
                        className="text-osrs-red hover:bg-osrs-red/10 rounded px-3 py-1.5 text-sm disabled:opacity-50"
                      >
                        {t("Cancel")}
                      </button>
                    )}
                  </div>
                  <p className="text-osrs-parchment-dark/60 text-xs">
                    {rich(
                      t,
                      "Configure your submission DMs in <a>Settings</a>. To change your monthly amount, cancel and re-subscribe once the current period ends.",
                      {
                        a: (c) => (
                          <a href="/settings" className="text-osrs-gold-bright hover:underline">
                            {c}
                          </a>
                        ),
                      },
                    )}
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {complimentary && (
                    <p className="border-osrs-gold/40 bg-osrs-gold/10 text-osrs-parchment rounded border px-3 py-2 text-xs">
                      {rich(
                        t,
                        "You already have supporter perks as a <strong>Bug Tester</strong> — thank you! Subscribing is optional and goes directly to hosting and development.",
                        { strong: (c) => <strong>{c}</strong> },
                      )}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{t("Your monthly amount")}</span>
                    <div className="flex items-center gap-1">
                      {quickPicks.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setAmounts((a) => ({ ...a, [tier.key]: v }))}
                          className={`rounded border px-2 py-1 text-xs transition-colors ${
                            chosenDollars === v
                              ? "border-osrs-gold bg-osrs-gold/15 text-osrs-gold-bright"
                              : "border-osrs-bronze/40 hover:border-osrs-gold"
                          }`}
                        >
                          ${v}
                        </button>
                      ))}
                      <label className="flex items-center gap-1 text-sm">
                        <span className="text-osrs-parchment-dark/60">$</span>
                        <QuantityInput
                          min={minDollars}
                          value={chosenDollars}
                          onChange={(dollars) => setAmounts((a) => ({ ...a, [tier.key]: dollars }))}
                          className="border-osrs-bronze/40 bg-osrs-surface-2 w-20 rounded border px-2 py-1 text-sm"
                          aria-label={t("Monthly amount in dollars")}
                        />
                        <span className="text-osrs-parchment-dark/60 text-xs">{t("/month")}</span>
                      </label>
                    </div>
                  </div>
                  <p className="text-osrs-parchment-dark/60 text-xs">
                    {t(
                      "Choose any amount from ${min}/month — every bit funds hosting and development.",
                      { min: minDollars },
                    )}
                  </p>
                  {/* A second checkout would create a second Stripe
                      subscription alongside the live one — two charges a
                      month, and the orphan is unreachable from the portal.
                      Plan and amount changes belong to the existing
                      subscription, so an active supporter is sent there. */}
                  <Button
                    variant="secondary"
                    onClick={() =>
                      isActive ? onPortal() : onCheckout(tier.key, chosenDollars * 100)
                    }
                    disabled={pending || !loaded || (!isActive && !amountValid)}
                    className="w-full px-3 disabled:cursor-default"
                  >
                    {isActive
                      ? t("Change plan in billing portal")
                      : amountValid
                        ? t("Become a supporter — {amount}/month", {
                            amount: formatAmount(chosenDollars * 100),
                          })
                        : t("Become a supporter (min ${min}/month)", { min: minDollars })}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {notice && <p className="text-osrs-parchment-dark/70 text-center text-sm">{notice}</p>}
      {error && (
        <Alert variant="error" className="mx-auto max-w-2xl">
          {error}
        </Alert>
      )}
    </section>
  );
}
