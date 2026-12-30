// i18n-area: groups
import { CONFIG_CATEGORIES, getConfigField, HARDCORE_PREFIX, SEASONAL_PREFIX } from "@droptracker/api-types";
import type { GroupAuditEntry } from "@/lib/api";
import { msg } from "@/lib/i18n";

/** Shaping for the clan Audit log page (`/groups/[id]/audit`). */

export const AUDIT_CATEGORIES: { key: string; label: string }[] = [
  { key: "", label: msg("All changes") },
  { key: "settings", label: msg("Settings") },
  { key: "appearance", label: msg("Looks & layouts") },
  { key: "access", label: msg("Access") },
  { key: "members", label: msg("Members") },
  { key: "bank", label: msg("Bank") },
];

/** Backend allowlist: `disc/web_api/routes/group_audit.py`. */
const ACTION_LABELS: Record<string, string> = {
  "board.repost": msg("Re-posted a board"),
  "notification_blacklist.add": msg("Muted something from notifications"),
  "notification_blacklist.remove": msg("Unmuted something from notifications"),
  "notification_always_list.add": msg("Added to the always-announce list"),
  "notification_always_list.remove": msg("Removed from the always-announce list"),
  "embeds.update": msg("Edited an embed"),
  "embeds.reset": msg("Reset an embed"),
  "notification_layouts.update": msg("Edited a notification layout"),
  "notification_layouts.reset": msg("Reset a notification layout"),
  "notification_footers.update": msg("Edited notification footers"),
  "hof_layout.update": msg("Edited the Hall of Fame layout"),
  "hof_layout.reset": msg("Reset the Hall of Fame layout"),
  "recap_design.update": msg("Edited the recap design"),
  "recap.regenerate": msg("Regenerated a recap"),
  "recap.refresh_post": msg("Refreshed a recap post"),
  "wrapped_design.update": msg("Edited the Wrapped design"),
  "bot_profile.update": msg("Changed the bot's appearance"),
  "submit_card.create": msg("Created a submit card"),
  "submit_card.update": msg("Edited a submit card"),
  "page_layout.publish": msg("Published a page design"),
  "page_layout.unpublish": msg("Unpublished a page design"),
  "site.update": msg("Edited the website settings"),
  "site.claim": msg("Claimed a website address"),
  "site.publish": msg("Published the website"),
  "site.unpublish": msg("Unpublished the website"),
  "site.page_create": msg("Created a website page"),
  "site.page_save": msg("Edited a website page"),
  "site.page_delete": msg("Deleted a website page"),
  "site.page_publish": msg("Published a website page"),
  "site.page_unpublish": msg("Unpublished a website page"),
  "group.admin.add": msg("Added an admin"),
  "group.admin.remove": msg("Removed an admin"),
  "group.admin.activate": msg("Activated an admin"),
  "group.admin_policy.update": msg("Changed whether Discord permissions grant admin"),
  "group.event_manager.add": msg("Added an event manager"),
  "group.event_manager.remove": msg("Removed an event manager"),
  "group.role.create": msg("Created a role"),
  "group.role.update": msg("Edited a role"),
  "group.role.delete": msg("Deleted a role"),
  "group.role.reorder": msg("Reordered roles"),
  "group.role.grant": msg("Gave someone a role"),
  "group.role.revoke": msg("Took a role away"),
  "group.role.discord_link": msg("Changed linked Discord roles"),
  "group.ownership.transfer": msg("Transferred ownership"),
  "group.ownership.claim": msg("Claimed ownership"),
  "group.verification_code.create": msg("Created the plugin verification code"),
  "group.verification_code.reveal": msg("Revealed the plugin verification code"),
  "group.verification_code.reset": msg("Reset the plugin verification code"),
  "group.verification_code.clear": msg("Cleared the plugin verification code"),
  "api_key.request": msg("Requested an API key"),
  "api_key.request_approve": msg("Approved an API key request"),
  "api_key.request_cancel": msg("Cancelled an API key request"),
  "plugin_admin.link": msg("Linked the plugin for admin use"),
  "group.member.hide": msg("Hid a member"),
  "group.member.show": msg("Unhid a member"),
  "member_messages.block": msg("Blocked someone from member messages"),
  "member_messages.unblock": msg("Unblocked someone from member messages"),
  "manual_submission.approve": msg("Approved a submission"),
  "manual_submission.reject": msg("Rejected a submission"),
  "manual_submission.undo": msg("Undid a submission decision"),
  "group.bank.record": msg("Added a bank entry"),
  "group.bank.update": msg("Edited a bank entry"),
  "group.bank.delete": msg("Removed a bank entry"),
  "group.bank.transfer": msg("Moved bank funds to an event"),
};

/** English label for an action; an unmapped one still reads as words. */
export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action.replace(/[._]/g, " ");
}

export function settingField(key: string) {
  return getConfigField(key);
}

/** The settings-page section a key sits in. */
export function settingSection(key: string): string | null {
  const category = getConfigField(key)?.category;
  return CONFIG_CATEGORIES.find((c) => c.id === category)?.label ?? null;
}

/** "Seasonal" / "Hardcore" for a mirrored key, whose field shares its label. */
export function settingVariant(key: string): string | null {
  const field = getConfigField(key);
  if (!field || field.key === key) return null;
  if (key.startsWith(SEASONAL_PREFIX)) return msg("Seasonal");
  if (key.startsWith(HARDCORE_PREFIX)) return msg("Hardcore");
  return null;
}

export type AuditValue =
  | { kind: "text"; text: string }
  | { kind: "on" }
  | { kind: "off" }
  | { kind: "hidden" }
  | { kind: "unset" };

/** A stored config value as an admin would recognise it. */
export function settingValue(
  key: string,
  raw: string | null,
  channels: ReadonlyMap<string, string>,
): AuditValue {
  if (raw === "***") return { kind: "hidden" };
  if (raw == null || raw === "") return { kind: "unset" };
  const field = getConfigField(key);
  if (field?.type === "boolean") {
    return { kind: ["1", "true", "yes", "on"].includes(raw.toLowerCase()) ? "on" : "off" };
  }
  if (field?.type === "channel") {
    // "0" is how older saves cleared a channel.
    if (raw === "0") return { kind: "unset" };
    const name = channels.get(raw);
    return { kind: "text", text: name ? `#${name}` : raw };
  }
  if (field?.type === "int" && /^-?\d+$/.test(raw)) {
    return { kind: "text", text: Number(raw).toLocaleString("en-US") };
  }
  const option = field?.options?.find((o) => o.value === raw);
  return { kind: "text", text: option?.label ?? raw };
}

function asObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function show(v: unknown): string | null {
  if (v == null || v === "") return null;
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
}

export type AuditDiff = { field: string | null; before: string | null; after: string | null };

/**
 * Before/after rows for a non-setting entry. JSON payloads list only the
 * fields that differ, so a one-word embed edit doesn't show the whole embed.
 */
export function payloadDiff(entry: Pick<GroupAuditEntry, "before" | "after">): AuditDiff[] {
  const b = asObject(entry.before);
  const a = asObject(entry.after);
  if ((b || a) && (b || !entry.before) && (a || !entry.after)) {
    return [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])]
      .filter((k) => k !== "updated_at" && k !== "updated_by")
      .map((k) => ({ field: k.replace(/_/g, " "), before: show(b?.[k]), after: show(a?.[k]) }))
      .filter((d) => d.before !== d.after);
  }
  if (entry.before === entry.after) return [];
  return [{ field: null, before: entry.before || null, after: entry.after || null }];
}
