/**
 * Group permissions (suggestion #275), client-safe so the 403 boundary can use
 * them too. `lib/auth` re-exports these and holds the server-side checks.
 */
/**
 * The group permission catalog (suggestion #275), mirrored from the backend's
 * `db/group_roles.PERMISSIONS`. Roles carry a set of these; owner-only powers
 * (billing, deletion, transfer) are not in it.
 */
export const GROUP_PERMISSIONS = [
  "members.view",
  "members.manage",
  "bank.view",
  "bank.manage",
  "submissions.view",
  "submissions.review",
  "points.manage",
  "events.manage",
  "announcements.post",
  "settings.edit",
  "branding.edit",
  "integrations.manage",
  "diagnostics.view",
  "roles.manage",
] as const;
export type GroupPermission = (typeof GROUP_PERMISSIONS)[number];


/**
 * The group-admin pages a role holder can open, in tab order, with the
 * permission each needs. Pages missing from here (overview, roles & access,
 * subscription, API access) stay admin-only.
 */
export const GROUP_PAGE_PERMISSIONS: ReadonlyArray<{ path: string; perm: GroupPermission }> = [
  { path: "settings", perm: "settings.edit" },
  { path: "recaps", perm: "settings.edit" },
  { path: "discord-server", perm: "settings.edit" },
  { path: "embeds", perm: "settings.edit" },
  { path: "hall-of-fame", perm: "settings.edit" },
  { path: "bot", perm: "integrations.manage" },
  { path: "page-builder", perm: "branding.edit" },
  { path: "website", perm: "branding.edit" },
  { path: "announcements", perm: "announcements.post" },
  { path: "members", perm: "members.view" },
  { path: "applications", perm: "settings.edit" },
  { path: "submissions", perm: "submissions.view" },
  { path: "bank", perm: "bank.view" },
  { path: "roles", perm: "roles.manage" },
  { path: "events", perm: "events.manage" },
  { path: "points/manage", perm: "points.manage" },
  { path: "diagnostics", perm: "diagnostics.view" },
];

/** The first group-admin page a role holder can open, or null. */
export function firstPermittedGroupPage(
  groupId: number,
  perms: ReadonlySet<string> | readonly string[],
): string | null {
  const has = (p: string) => (Array.isArray(perms) ? perms.includes(p) : (perms as ReadonlySet<string>).has(p));
  const hit = GROUP_PAGE_PERMISSIONS.find((p) => has(p.perm));
  return hit ? `/groups/${groupId}/${hit.path}` : null;
}
