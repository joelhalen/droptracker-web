"use client";

/**
 * "Support this clan" card on the public group page (pool model). Shows the
 * tier the group's pooled contributions cover and lets any signed-in member
 * add their own recurring contribution toward the next tier — the pool sums
 * every member's payment, so nobody has to shoulder a whole tier alone.
 */
import { useState, useTransition } from "react";
import Link from "next/link";
import type { GroupSubscriptionSummary } from "@droptracker/api-types";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Button, Card, TierBadge, buttonVariants } from "@/components/ui";
import { contributeToGroup } from "@/app/(site)/(public)/groups/[id]/actions";
import { useT } from "@/lib/i18n/areas/groups";
import { rich } from "@/lib/i18n";

const fmtUsd = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export function GroupSupportCard({
  groupId,
  summary,
  signedIn,
}: {
  groupId: number;
  summary: GroupSubscriptionSummary;
  signedIn: boolean;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const next = summary.next_tier;
  const highlight = { b: (c: React.ReactNode) => <span className="text-osrs-parchment">{c}</span> };

  const onContribute = () => {
    if (!next) return;
    startTransition(async () => {
      setNotice(null);
      setError(null);
      try {
        const { url } = await contributeToGroup(groupId, next.key);
        if (url) {
          window.location.href = url;
        } else {
          setNotice(t("Billing is not configured in this environment yet."));
        }
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't start the contribution. Please try again.")));
      }
    });
  };

  return (
    <Card padding="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-osrs-gold flex items-center gap-2 font-semibold">
            {t("Support this clan")}
            {summary.tier_key && (
              <TierBadge tierKey={summary.tier_key} name={summary.tier_name ?? undefined} />
            )}
          </div>
          <p className="text-osrs-parchment-dark/70 mt-0.5 text-sm">
            {summary.tier_key ? (
              next ? (
                rich(
                  t,
                  "Members pool {amount}/mo for <b>{tier}</b> — {delta}/mo more unlocks <b>{next}</b>.",
                  highlight,
                  {
                    amount: fmtUsd(summary.total_monthly_cents),
                    tier: summary.tier_name ?? "",
                    delta: fmtUsd(next.delta_cents),
                    next: next.name,
                  },
                )
              ) : (
                rich(t, "Members pool {amount}/mo for <b>{tier}</b>.", highlight, {
                  amount: fmtUsd(summary.total_monthly_cents),
                  tier: summary.tier_name ?? "",
                })
              )
            ) : next ? (
              rich(
                t,
                "Unlock <b>{next}</b> perks for the whole clan from {delta}/mo — contributions from every member add up.",
                highlight,
                { next: next.name, delta: fmtUsd(next.delta_cents) },
              )
            ) : (
              t("This clan enjoys the highest tier — thanks to its supporters!")
            )}
          </p>
        </div>
        {next &&
          (signedIn ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={onContribute}
              disabled={pending}
              className="shrink-0"
            >
              {t("Contribute {amount}/mo", { amount: fmtUsd(next.delta_cents) })}
            </Button>
          ) : (
            <Link
              href={`/api/auth/login?redirect=${encodeURIComponent(`/groups/${groupId}`)}`}
              prefetch={false}
              className={buttonVariants({ variant: "ghost", size: "sm", className: "shrink-0" })}
            >
              {t("Sign in to contribute")}
            </Link>
          ))}
      </div>
      {notice && <p className="text-osrs-parchment-dark/70 mt-2 text-sm">{notice}</p>}
      {error && <Alert variant="error" className="mt-2">{error}</Alert>}
    </Card>
  );
}
