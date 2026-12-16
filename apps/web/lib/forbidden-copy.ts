/**
 * Copy for the (site) 403 interrupt boundary (web57a), tailored to the
 * requested path and — once `/me` has loaded — to who is looking. Pure and
 * client-safe (no `lib/auth`, which pulls in server-only modules), so the
 * boundary can call it from a client component and tests can call it directly.
 */
// i18n-area: common
import type { Me } from "@droptracker/api-types";
import { msg } from "@/lib/i18n";
import { firstPermittedGroupPage } from "@/lib/group-permissions";

export type ForbiddenCopy = {
  title: string;
  message: string;
  back?: { href: string; label: string };
};

export function forbiddenCopy(pathname: string, me?: Me | null): ForbiddenCopy {
  if (pathname.startsWith("/admin")) {
    return {
      title: msg("Staff only"),
      message: msg(
        "The admin control panel is restricted to DropTracker site staff (superadmins, and developers for the diagnostic pages), and your account doesn't have the required access. If you're looking for your clan's settings, head to your group's admin panel instead.",
      ),
    };
  }
  const groupAdmin = pathname.match(/^\/groups\/(\d+)\//);
  if (groupAdmin) {
    const groupId = Number(groupAdmin[1]);
    // web64a: an event manager is admitted to the Events subtree only, so
    // landing on any other admin page (a leader's pasted /admin link) is
    // expected. Send them to what they can open, rather than telling them to
    // get themselves added under Authorized users — which is full admin.
    const entry = me?.groups.find((g) => g.id === groupId);
    if (entry?.can_manage_events && entry.role === "member") {
      return {
        title: msg("Group admins only"),
        message: msg(
          "You're an event manager for this group, which lets you create, run and configure its events — but this page belongs to the group's owner and admins. Ask one of them if you need something changed here.",
        ),
        back: { href: `/groups/${groupId}/events`, label: msg("Go to the group's events") },
      };
    }
    // suggestion #275: someone holding a group role (Staff or a custom one)
    // whose permissions don't cover this page.
    const roleHome =
      entry && entry.role === "member" ? firstPermittedGroupPage(groupId, entry.permissions ?? []) : null;
    if (roleHome) {
      return {
        title: msg("Not part of your role"),
        message: msg(
          "Your role in this group doesn't include this page. Ask the group's owner or an admin if you need it.",
        ),
        back: { href: roleHome, label: msg("Go to the pages you can manage") },
      };
    }
    return {
      title: msg("Group admins only"),
      message: msg(
        "Managing this group requires an owner or admin role in it, and your account doesn't have one. If you should have access, ask the group's owner to add you under Authorized users — or, if you administer the clan's Discord server, sign out and back in so your roles refresh.",
      ),
      back: { href: `/groups/${groupId}`, label: msg("View the group's public page") },
    };
  }
  return {
    title: msg("Access denied"),
    message: msg("Your account doesn't have permission to view this page."),
  };
}
