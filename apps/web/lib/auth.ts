/**
 * Server-side auth helpers for authed route groups. The API is the source of
 * truth (FRONTEND_PLAN.md §7.2); these helpers resolve the session via the BFF
 * client and gate rendering.
 *
 * Two rejection styles (web57a):
 *  - `requireUser` (personal pages — dashboard, settings, tickets): signing in
 *    always suffices, so it redirects straight into Discord OAuth and returns
 *    here — no interstitial worth showing.
 *  - `requireSuperadmin` / `requireDeveloper` (role-gated subtrees): signing
 *    in may NOT suffice, so these throw `unauthorized()` / `forbidden()`
 *    instead — rendering the (site) interrupt boundaries with an explanation
 *    (and a sign-in button on the 401 side) rather than silently bouncing
 *    the visitor home.
 */
import { forbidden, redirect, unauthorized } from "next/navigation";
import { GROUP_PERMISSIONS, GROUP_PAGE_PERMISSIONS, type GroupPermission } from "@/lib/group-permissions";
import type { Me } from "@droptracker/api-types";
import { api } from "./api";

/** Current user, or null if not signed in. */
export async function getUser(): Promise<Me | null> {
  return api.me();
}

/** Require a session; redirect to sign-in (returning here) if absent. */
export async function requireUser(returnTo: string): Promise<Me> {
  const user = await getUser();
  if (!user) redirect(`/api/auth/login?redirect=${encodeURIComponent(returnTo)}`);
  return user;
}

/** Require site-staff (superadmin); non-staff get the 403 interrupt page,
 *  signed-out visitors the 401 sign-in page. The `_returnTo` argument is
 *  vestigial (the unauthorized boundary derives the return path from the
 *  URL); kept so the ~50 existing call sites don't churn. */
export async function requireSuperadmin(_returnTo?: string): Promise<Me> {
  const user = await getUser();
  if (!user) unauthorized();
  if (!user.is_superadmin) forbidden();
  return user;
}

/** Require developer-or-superadmin; same rejection shape as requireSuperadmin.
 *  Gates the shared /admin shell — superadmin-only pages inside it re-assert
 *  `requireSuperadmin` themselves (the layout gate alone is not enough). */
export async function requireDeveloper(_returnTo?: string): Promise<Me> {
  const user = await getUser();
  if (!user) unauthorized();
  if (!user.is_developer && !user.is_superadmin) forbidden();
  return user;
}

/** Roles a user holds on a group, derived from the `/me` payload. */
export function groupRole(user: Me, groupId: number): "owner" | "admin" | "member" | null {
  return user.groups.find((g) => g.id === groupId)?.role ?? null;
}

/**
 * Superadmins can administer any group (as if they were its owner), even ones
 * they've never joined — mirrors the backend's `resolve_group_role` (which
 * they wouldn't even appear as a member of in `user.groups` for, so this must
 * short-circuit rather than rely on the per-group role lookup below).
 */
export function canAdminGroup(user: Me, groupId: number): boolean {
  if (user.is_superadmin) return true;
  const role = groupRole(user, groupId);
  return role === "owner" || role === "admin";
}

/**
 * Whether the user may change who administers this group (web86a): add/remove
 * admins, transfer ownership, flip the Discord-perms policy.
 *
 * Since web86a a `role` of "owner" can only come from the group's single
 * `group_admins` owner row — Discord MANAGE_GUILD now resolves to "admin" — so
 * the role check alone is exact. Superadmins short-circuit for the same reason
 * `canAdminGroup` does: they may not appear in `user.groups` at all.
 *
 * The backend enforces this independently (`deps.assert_group_owner`); this is
 * for deciding what to render.
 */
export function isGroupOwner(user: Me, groupId: number): boolean {
  if (user.is_superadmin) return true;
  return groupRole(user, groupId) === "owner";
}

/**
 * True when the group has no owner at all — the web86a migration could not
 * attribute it, so any of its admins may claim the seat once.
 *
 * Distinguishes `null` (ownerless) from `undefined` (viewer isn't an admin and
 * wasn't told), so a member never sees the claim prompt.
 */
export function isGroupOwnerless(user: Me, groupId: number): boolean {
  const entry = user.groups.find((g) => g.id === groupId);
  return entry !== undefined && entry.owner_user_id === null;
}

/**
 * Guard an owner-only group page. Same rejection shape as
 * `requireGroupAdminPage` — the 403 interrupt, not a silent bounce.
 */
export async function requireGroupOwnerPage(groupId: number): Promise<Me> {
  const user = await requireUser(`/groups/${groupId}/admin`);
  if (!isGroupOwner(user, groupId)) forbidden();
  return user;
}

export { GROUP_PERMISSIONS, GROUP_PAGE_PERMISSIONS, type GroupPermission };

const ALL_GROUP_PERMISSIONS: ReadonlySet<string> = new Set(GROUP_PERMISSIONS);
const NO_PERMISSIONS: ReadonlySet<string> = new Set();

/**
 * Every permission the user holds on the group, from the `/me` payload.
 * Admins (owner, admin, MANAGE_GUILD) and superadmins hold the whole catalog;
 * anyone else holds what their roles give them. Decides what to render only:
 * the backend checks every request itself.
 */
export function groupPermissions(user: Me, groupId: number): ReadonlySet<string> {
  if (canAdminGroup(user, groupId)) return ALL_GROUP_PERMISSIONS;
  const entry = user.groups.find((g) => g.id === groupId);
  if (!entry) return NO_PERMISSIONS;
  const perms = new Set(entry.permissions ?? []);
  // An older API without permissions[] still sends the web64a flag.
  if (entry.can_manage_events) perms.add("events.manage");
  return perms;
}

export function hasGroupPermission(user: Me, groupId: number, perm: GroupPermission): boolean {
  return groupPermissions(user, groupId).has(perm);
}

/** Whether the user has any admin surface on the group at all. */
export function canEnterGroupAdmin(user: Me, groupId: number): boolean {
  return groupPermissions(user, groupId).size > 0;
}

/**
 * Whether the user may manage this group's EVENTS (web64a): any group admin, or
 * anyone whose roles carry `events.manage` (the Event manager role or a custom
 * one). The backend independently enforces it.
 */
export function canManageEvents(user: Me, groupId: number): boolean {
  return hasGroupPermission(user, groupId, "events.manage");
}


/**
 * Where a group's PUBLIC profile should send this viewer to manage it, or null
 * when they have no admin surface there (signed out, plain member, or a group
 * they are not in). Drives the "Manage group" button on `/groups/[id]`.
 *
 * Full admins (and superadmins) land on the admin overview — the same target
 * as the dashboard and account-menu "Manage" links, so the config is one hop
 * away wherever the viewer starts from. A pure event manager only has the
 * Events subtree (web64a) and `/admin` would 403 for them, so they are sent
 * straight to Events instead. Mirrors the gate in the `(admin)/groups/[id]`
 * layout: whoever gets a link here is admitted there.
 */
export function groupManageLink(
  user: Me | null,
  groupId: number,
): { href: string; label: string } | null {
  if (!user) return null;
  if (canAdminGroup(user, groupId))
    return { href: `/groups/${groupId}/admin`, label: "Manage group" };
  const perms = groupPermissions(user, groupId);
  // Anyone who runs events lands on Events (web64a); the Event manager role
  // keeps its wording. Any other role lands on the first page it can open
  // (suggestion #275).
  if (perms.has("events.manage")) {
    const eventsOnly = [...perms].every((p) => p === "events.manage" || p === "announcements.post");
    return { href: `/groups/${groupId}/events`, label: eventsOnly ? "Manage events" : "Manage group" };
  }
  const first = GROUP_PAGE_PERMISSIONS.find((p) => perms.has(p.perm));
  if (first) return { href: `/groups/${groupId}/${first.path}`, label: "Manage group" };
  return null;
}

/**
 * Guard a NON-events group-admin page (settings, members, subscription, …).
 * The shared `(admin)/groups/[id]` layout now admits event managers so they can
 * reach the Events subtree, so every other admin page must re-assert full group
 * admin here (web64a). Returns the user or renders the 403 interrupt.
 */
export async function requireGroupAdminPage(groupId: number): Promise<Me> {
  const user = await requireUser(`/groups/${groupId}/admin`);
  if (!canAdminGroup(user, groupId)) forbidden();
  return user;
}

/**
 * Guard a group-admin page that a role can open (suggestion #275): passes for
 * admins and for anyone whose roles carry `perm`, else the 403 interrupt.
 */
export async function requireGroupPermissionPage(
  groupId: number,
  perm: GroupPermission,
): Promise<Me> {
  const user = await requireUser(`/groups/${groupId}/admin`);
  if (!hasGroupPermission(user, groupId, perm)) forbidden();
  return user;
}
