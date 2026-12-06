import type { Metadata } from "next";
import Link from "next/link";
import { api } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui";
import { InlineMarkdown } from "@/components/markdown";
import { PremiumTierCta } from "@/components/premium-tier-cta";
import { SupporterManager } from "@/components/supporter-manager";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Premium"),
    description: t(
      "Every group gets The DropTracker free. Compare what a group subscription adds, or support the project personally.",
    ),
  };
}

export default async function PremiumPage() {
  const [tiers, supporterTiers] = await Promise.all([
    // includeFree: the Free plan is shown as a card to compare against, never
    // as a checkout option (its card has no upgrade button).
    api.subscriptionTiers("group", { includeFree: true }),
    api.supporterTiers(),
  ]);
  const t = await getT();
  const paidTiers = tiers.filter((tier) => tier.price_cents > 0);

  return (
    <div className="space-y-8">
      <header className="text-center">
        <h1 className="text-osrs-gold text-3xl font-bold">{t("Upgrade your DropTracker Group")}</h1>
        <p className="text-osrs-parchment-dark/80 mx-auto mt-2 max-w-xl">
          {t(
            "Every group gets notifications, custom designs, lootboards and events for free. A subscription gives your clan more of them, adds a few extras, and helps fund development.",
          )}
        </p>
      </header>

      {paidTiers.length === 0 && (
        <EmptyState
          title={t("Plans coming soon")}
          hint={t("Premium subscription tiers aren't available just yet. Check back shortly.")}
        />
      )}

      <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiers.map((tier) => (
          <div
            key={tier.key}
            className={`bg-osrs-surface-1 shadow-osrs-card flex flex-col rounded-xl border p-5 ${
              tier.recommended ? "border-osrs-gold/60" : "border-osrs-bronze/30"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-osrs-gold-bright text-lg font-semibold">{tier.name}</span>
              {tier.recommended && <Badge variant="gold">{t("Popular")}</Badge>}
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
            {tier.price_cents > 0 ? (
              // Auth-aware CTA is a client island so the page stays static/ISR.
              <PremiumTierCta tierKey={tier.key} />
            ) : (
              <p className="text-osrs-parchment-dark/70 mt-5 text-center text-sm">
                {t("Included with every group")}
              </p>
            )}
          </div>
        ))}
      </div>

      <p className="text-osrs-parchment-dark/70 text-center text-sm">
        {rich(t, "Already subscribed? <a>Manage your groups →</a>", {
          a: (c) => (
            <Link href="/dashboard" className="text-osrs-gold-bright hover:underline">
              {c}
            </Link>
          ),
        })}
      </p>

      <hr className="border-osrs-bronze/30 mx-auto max-w-4xl" />

      <SupporterManager tiers={supporterTiers} />
    </div>
  );
}
