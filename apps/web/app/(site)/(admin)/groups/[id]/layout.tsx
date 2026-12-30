import Link from "next/link";
import type { Route } from "next";
import { SetupBanner } from "@/components/group-setup-checklist";
import { forbidden, notFound } from "next/navigation";
import { api } from "@/lib/api";
import {
  requireUser,
  canAdminGroup,
  canEnterGroupAdmin,
  groupPermissions,
  GROUP_PAGE_PERMISSIONS,
  isGroupOwnerless,
} from "@/lib/auth";
import { hasEntitlement } from "@/lib/entitlements";
import { TabNavShell, type NavArea, type NavTab } from "@/components/tab-nav";
import { Alert, NameTile, SubscriptionStatusBadge, TierBadge } from "@/components/ui";
import { rich } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

type Params = Promise<{ id: string }>;

/**
 * Admin shell for /groups/[id]/*. Gates access (owner/admin only) once and
 * renders the group header + admin tabs for all child pages.
 */
export default async function GroupAdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Params;
}) {
  const { id } = await params;
  const groupId = Number(id);
  if (!Number.isFinite(groupId)) notFound();

  // Signing in always suffices for the 401 side (an actual group admin just
  // needs their session), so requireUser's straight-to-OAuth redirect stays;
  // a signed-in non-admin gets the 403 interrupt page (web57a) — which links
  // back to the group's public profile — instead of a silent bounce there.
  const user = await requireUser(`/groups/${groupId}/admin`);
  // Full group admins reach every tab. Anyone holding a group role reaches
  // the tabs its permissions open (suggestion #275; web64a did this for
  // events only). Every page re-gates on its own permission and the backend
  // checks every request, so admitting a role holder here exposes nothing.
  const isAdmin = canAdminGroup(user, groupId);
  if (!canEnterGroupAdmin(user, groupId)) forbidden();
  const perms = groupPermissions(user, groupId);

  const group = await api.group(groupId);
  const t = await getT();
  // Tier badge in the admin header — makes the group's plan visible from every
  // admin tab. Best-effort: header still renders if the billing API is down.
  // The manual-review pending count drives the Submissions tab badge (small
  // payload; best-effort so a hiccup never blocks the shell).
  const [subscription, tiers, manualQueue, bank, setup, discordServer, applications] = await Promise.all([
    api.groupSubscription(groupId).catch(() => null),
    api.subscriptionTiers().catch(() => []),
    api.manualSubmissions(groupId).catch(() => null),
    // Pending-donation count for the Bank tab badge (web131a).
    perms.has("bank.view") ? api.groupBank(groupId).catch(() => null) : null,
    // Setup health for the red banner (web138a).
    isAdmin ? api.groupSetupStatus(groupId).catch(() => null) : null,
    // GuildTracker settings tab: staff only while it is being tried out.
    perms.has("settings.edit") ? api.discordServerAvailable(groupId) : false,
    perms.has("settings.edit") ? api.applicationsAvailable(groupId) : false,
  ]);
  // The Wrapped designer tab shows once the year is open to this viewer
  // (staff only until launch; the switch is WRAPPED_PUBLIC_YEARS on the API).
  const now = new Date();
  const wrappedYear = now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  const wrappedOpen = isAdmin ? await api.wrappedOpen(wrappedYear) : false;

  const eventsTab: NavTab = {
    href: `/groups/${groupId}/events`,
    label: t("Events"),
    matchPrefix: true,
    locked: !hasEntitlement(subscription, "events", { isSuperadmin: user.is_superadmin }),
  };

  // Role holders (not full admins) see only the tabs their permissions open;
  // the rest are hidden and their pages 403.
  const allTabs: NavTab[] = [
        { href: `/groups/${groupId}/admin`, label: t("Overview") },
        { href: `/groups/${groupId}/settings`, label: t("Settings") },
        // The recap designer (web154a): what the monthly card shows, and
        // whether it waits for an admin before posting.
        { href: `/groups/${groupId}/recaps`, label: t("Recaps") },
        ...(wrappedOpen ? [{ href: `/groups/${groupId}/wrapped`, label: t("Wrapped") }] : []),
        ...(discordServer ? [{ href: `/groups/${groupId}/discord-server`, label: t("Discord server") }] : []),
        {
          href: `/groups/${groupId}/embeds`,
          label: t("Embeds"),
          // Open on any plan with either perk: the Footer tab is on every paid plan.
          locked:
            !hasEntitlement(subscription, "custom_embeds", { isSuperadmin: user.is_superadmin }) &&
            !hasEntitlement(subscription, "custom_footer", { isSuperadmin: user.is_superadmin }),
        },
        {
          href: `/groups/${groupId}/hall-of-fame`,
          label: t("Hall of Fame"),
          locked: !hasEntitlement(subscription, "hall_of_fame", { isSuperadmin: user.is_superadmin }),
        },
        {
          href: `/groups/${groupId}/bot`,
          label: t("Bot appearance"),
          locked: !hasEntitlement(subscription, "custom_bot_profile", { isSuperadmin: user.is_superadmin }),
        },
        // Not locked: claiming an address and pointing it at your Discord or
        // DropTracker page is free. The subscription gates the page builder,
        // which is upsold inside the tab.
        // Not locked: anyone can design and preview; publishing is the
        // custom_site perk, upsold inside the builder.
        { href: `/groups/${groupId}/page-builder`, label: t("Page design") },
        { href: `/groups/${groupId}/website`, label: t("Website") },
        { href: `/groups/${groupId}/announcements`, label: t("Announcements") },
        { href: `/groups/${groupId}/members`, label: t("Members") },
        ...(applications ? [{ href: `/groups/${groupId}/applications`, label: t("Applications") }] : []),
        {
          href: `/groups/${groupId}/submissions`,
          label: t("Submissions"),
          badge: manualQueue?.pending_count ?? 0,
        },
        { href: `/groups/${groupId}/bank`, label: t("Bank"), badge: bank?.pending_count ?? 0 },
        // Route kept as /authorized so existing links and bookmarks survive;
        // the tab covers the owner seat and the Discord policy now, not just a
        // flat list of authorized users.
        { href: `/groups/${groupId}/authorized`, label: t("Ownership & access") },
        // suggestion #275: named roles with permissions; replaced the
        // Event managers tab (that URL now redirects here).
        { href: `/groups/${groupId}/roles`, label: t("Roles") },
        eventsTab,
        {
          // /points/manage, not /points: the XF-era /groups/:id/points URL was
          // permanently redirected (308) to the profile until 2026-07-08, and
          // browsers cache permanent redirects — a tab pointing at /points would
          // silently bounce those visitors back to the profile forever.
          href: `/groups/${groupId}/points/manage`,
          label: t("Points"),
          locked: !hasEntitlement(subscription, "custom_points", { isSuperadmin: user.is_superadmin }),
        },
        { href: `/groups/${groupId}/subscription`, label: t("Subscription") },
        { href: `/groups/${groupId}/diagnostics`, label: t("Diagnostics") },
        { href: `/groups/${groupId}/audit`, label: t("Audit log") },
        { href: `/groups/${groupId}/api`, label: t("API access") },
      ];
  const permittedPaths = new Set(
    GROUP_PAGE_PERMISSIONS.filter((p) => perms.has(p.perm)).map((p) => `/groups/${groupId}/${p.path}`),
  );
  const tabs: NavTab[] = isAdmin ? allTabs : allTabs.filter((tab) => permittedPaths.has(tab.href));

  /* Nineteen tabs in one row were a wall of equal-weight links. Admins get
     them grouped by what they're for: six areas on top, the current area's
     tabs underneath. Every tab above is still here, and still in the
     breadcrumb dropdown on event pages. */
  const byPath = (path: string) => tabs.find((tab) => tab.href === `/groups/${groupId}/${path}`);
  const area = (label: string, paths: string[]): NavArea => ({
    label,
    tabs: paths.map(byPath).filter((tab): tab is NavTab => tab != null),
  });
  const areas: NavArea[] | undefined = tabs.length > 1
    ? [
        area(t("Overview"), ["admin"]),
        area(t("Settings"), ["settings", "discord-server", "recaps", "wrapped", "embeds"]),
        area(t("Members"), ["members", "applications", "roles", "submissions", "authorized"]),
        area(t("Activities"), ["events", "points/manage", "hall-of-fame", "announcements", "bank"]),
        area(t("Branding"), ["page-builder", "website", "bot"]),
        area(t("Plan & tools"), ["subscription", "diagnostics", "audit", "api"]),
      ].filter((a) => a.tabs.length > 0)
    : undefined;
  // A tab added above but not placed in an area must not become unreachable.
  if (areas && areas.length > 0) {
    const placed = new Set(areas.flatMap((a) => a.tabs.map((tab) => tab.href)));
    areas[areas.length - 1]!.tabs.push(...tabs.filter((tab) => !placed.has(tab.href)));
  }

  return (
    <div className="space-y-6">
      <header>
        <Link
          href={`/groups/${groupId}`}
          className="text-osrs-parchment-dark/60 text-sm hover:text-osrs-gold-bright"
        >
          ← {group.name}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <NameTile name={group.name} />
          <h1 className="text-osrs-gold text-2xl font-bold">{t("Manage {name}", { name: group.name })}</h1>
          {subscription && (
            <span className="flex items-center gap-1.5">
              <TierBadge
                tierKey={subscription.tier_key}
                name={tiers.find((tier) => tier.key === subscription.tier_key)?.name}
              />
              {subscription.status !== "none" && subscription.status !== "active" && (
                <SubscriptionStatusBadge status={subscription.status} />
              )}
            </span>
          )}
        </div>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          {t.plural(group.member_count, "{count} member", "{count} members")}
          {group.global_rank != null && <> · {t("Global rank #{rank}", { rank: group.global_rank })}</>}
          {isAdmin && (
            <>
              {" · "}
              <Link
                href={`/feedback?group=${groupId}` as Route}
                className="hover:text-osrs-gold-bright underline"
              >
                {t("Share feedback")}
              </Link>
            </>
          )}
        </p>
      </header>

      {/* web138a: something that stops the group posting to Discord. */}
      {isAdmin && <SetupBanner status={setup} groupId={groupId} />}

      {/* web86a: a group whose owner couldn't be identified on migration has
          nobody able to manage its admin roster until someone claims it. Shown
          on every admin tab so it can't be missed. */}
      {isAdmin && isGroupOwnerless(user, groupId) && (
        <Alert variant="info">
          {rich(
            t,
            "This group has no owner, so nobody can currently add or remove admins. <a>Claim ownership on the Ownership & access tab</a>.",
            {
              a: (c) => (
                <Link href={`/groups/${groupId}/authorized`} className="underline">
                  {c}
                </Link>
              ),
            },
          )}
        </Alert>
      )}

      {/* t61: inside one event (`/events/42…`) this row collapses to a
          breadcrumb — twelve sibling links stacked above the event manager's
          own tab bar were getting clicked by mistake. Every tab stays one
          click away in the breadcrumb's dropdown. */}
      <TabNavShell
        tabs={tabs}
        areas={areas}
        collapse={{
          href: `/groups/${groupId}/events`,
          // A role holder has no overview: /admin would 403 for them.
          root: isAdmin ? { href: `/groups/${groupId}/admin`, label: t("Dashboard") } : undefined,
        }}
      >
        <div>{children}</div>
      </TabNavShell>
    </div>
  );
}
