"use client";

import Link from "next/link";
import type { Route } from "next";
import type { EntitlementKey, GroupSubscription, SubscriptionTier } from "@droptracker/api-types";
import { getEntitlementField } from "@droptracker/api-types";
import { hasEntitlement, lowestTierWithEntitlement } from "@/lib/entitlements";
import { Card } from "@/components/ui";
import { rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

/**
 * Renders children when the group has an entitlement; otherwise an upgrade card.
 * Superadmins always pass through.
 *
 * `canUpgrade` is false for viewers who can't open the subscription page — an
 * event manager on the Events pages (web64a). The card then tells them who can
 * upgrade instead of linking to a page that would 403 them.
 */
export function FeatureGate({
  entitlement,
  subscription,
  tiers,
  groupId,
  isSuperadmin = false,
  canUpgrade = true,
  children,
}: {
  entitlement: EntitlementKey;
  subscription: GroupSubscription | null;
  tiers: SubscriptionTier[];
  groupId: number;
  isSuperadmin?: boolean;
  canUpgrade?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  if (hasEntitlement(subscription, entitlement, { isSuperadmin })) {
    return <>{children}</>;
  }

  const field = getEntitlementField(entitlement);
  const upgradeTier = lowestTierWithEntitlement(tiers, entitlement);

  return (
    <Card padding="p-6" className="border-osrs-gold/30">
      <h2 className="text-osrs-gold text-lg font-semibold">
        {t("{feature} requires an upgrade", { feature: field?.label ? t(field.label) : entitlement })}
      </h2>
      <p className="text-osrs-parchment-dark/80 mt-2 text-sm">
        {field?.help
          ? t(field.help)
          : t("This feature is not included in your group's current subscription tier.")}
      </p>
      {upgradeTier && (
        <p className="text-osrs-parchment-dark/70 mt-2 text-sm">
          {rich(
            t,
            "Available on the <b>{tier}</b> plan and above.",
            { b: (c) => <span className="text-osrs-gold-bright font-medium">{c}</span> },
            { tier: upgradeTier.name },
          )}
        </p>
      )}
      {canUpgrade ? (
        <Link
          href={`/groups/${groupId}/subscription` as Route}
          className="bg-osrs-bronze text-osrs-parchment hover:bg-osrs-gold hover:text-osrs-brown-dark mt-4 inline-block rounded px-4 py-2 text-sm font-medium"
        >
          {t("View subscription options")}
        </Link>
      ) : (
        <p className="text-osrs-parchment-dark/70 mt-4 text-sm">
          {t("Only the group's owner or an admin can change its plan — ask one of them to upgrade.")}
        </p>
      )}
    </Card>
  );
}
