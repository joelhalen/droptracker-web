import type { Metadata, Route } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { api } from "@/lib/api";
import { entityPath } from "@/lib/slug";
import { EntityHoverCard } from "@/components/entity-hover-card";
import { EventRecruitingBanner } from "@/components/event-recruiting-banner";
import { PlayerNextSteps } from "@/components/player-next-steps";
import { SiteClaimRsn } from "@/components/setup/claim-rsn-site";
import { EmptyState, EntityChip, RoleBadge } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("My accounts") };
}

export default async function DashboardPage() {
  // Resolve the session here (not just in the layout): App Router renders
  // layouts and pages concurrently, so the page must guard against a null `me`
  // itself rather than trusting the layout's redirect to run first.
  const user = await requireUser("/dashboard");
  const [recruiting, clipCounts] = await Promise.all([
    api.eventRecruiting().catch(() => []),
    api.myClipCounts().catch(() => ({ players: [] })),
  ]);
  const clips = new Map(clipCounts.players.map((c) => [c.player_id, c.clips]));
  const t = await getT();

  return (
    <div className="space-y-10">
      {recruiting.length > 0 && <EventRecruitingBanner items={recruiting} />}
      <PlayerNextSteps players={user.players} groups={user.groups} />
      <section>
        <h1 className="text-osrs-gold mb-4 text-2xl font-bold">{t("My OSRS accounts")}</h1>
        {user.players.length ? (
          <ul className="divide-osrs-bronze/20 divide-y">
            {user.players.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                <EntityHoverCard kind="player" id={p.id} name={p.name} className="min-w-0">
                  <EntityChip
                    href={entityPath("players", p.id, p.name)}
                    name={p.name}
                    subtitle={t("Global rank #{rank}", { rank: p.global_rank ?? "—" })}
                    playerId={p.id}
                  />
                </EntityHoverCard>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="text-osrs-gold-bright text-sm tabular-nums">
                    {p.total_loot?.value_formatted ?? "—"}
                  </span>
                  {clips.has(p.id) && (
                    <Link
                      href={`/clips?account=${p.id}` as Route}
                      className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs"
                    >
                      {t("Clips ({count})", { count: clips.get(p.id)! })}
                    </Link>
                  )}
                  <Link
                    href={`/profile-builder/${p.id}` as Route}
                    className="border-osrs-bronze/50 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs"
                  >
                    {t("Customize")}
                  </Link>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t("No linked accounts yet")}
            hint={t(
              "Claim your RuneScape name below. Once the DropTracker RuneLite plugin has tracked something for you, it takes ten seconds.",
            )}
          />
        )}
        <div id="claim" className="border-osrs-bronze/30 mt-4 scroll-mt-24 rounded border p-4">
          <h3 className="text-osrs-gold mb-2 text-sm font-semibold">
            {user.players.length ? t("Claim another account") : t("Claim your account")}
          </h3>
          <SiteClaimRsn compact />
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-osrs-gold text-2xl font-bold">{t("My groups")}</h2>
          <Link
            href="/groups/new"
            className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-sm font-medium"
          >
            {t("+ Create group")}
          </Link>
        </div>
        {user.groups.length ? (
          <ul className="divide-osrs-bronze/20 divide-y">
            {user.groups.map((g) => {
              const canAdmin = g.role === "owner" || g.role === "admin";
              return (
                <li key={g.id} className="flex items-center justify-between gap-3 py-3">
                  <EntityHoverCard kind="group" id={g.id} name={g.name} className="min-w-0">
                    <EntityChip
                      href={entityPath("groups", g.id, g.name)}
                      name={g.name}
                      flair={g.flair?.style}
                      flairTitle={g.flair?.tier_name}
                      badges={<RoleBadge role={g.role} />}
                    />
                  </EntityHoverCard>
                  {canAdmin && (
                    <Link
                      href={`/groups/${g.id}/admin` as Route}
                      className="bg-osrs-bronze/60 hover:bg-osrs-bronze shrink-0 rounded px-2 py-1 text-xs"
                    >
                      {t("Manage")}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title={t("You're not in any groups yet")}
            hint={t(
              "Clans add you from their Wise Old Man group. Running one? Create a group to link it to your Discord server.",
            )}
            action={
              <Link
                href="/groups/new"
                className="bg-osrs-bronze hover:bg-osrs-gold hover:text-osrs-brown-dark rounded px-3 py-1.5 text-sm font-medium"
              >
                {t("+ Create group")}
              </Link>
            }
          />
        )}
      </section>
    </div>
  );
}
