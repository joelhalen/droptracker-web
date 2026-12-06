"use client";

/**
 * Domain badges: group role / site staff / subscription tier + status.
 *
 * Split out of `components/ui.tsx` (which re-exports them, so imports are
 * unchanged) because their text is translated with a client hook, and that
 * barrel has to stay importable from server code.
 */
import { Badge, type BadgeSize, type BadgeVariant } from "@droptracker/ui";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/common";

const ROLE_LABELS: Record<string, string> = {
  owner: msg("Owner"),
  admin: msg("Admin"),
  member: msg("Member"),
};

/** The role as a word inside "Group {role}" (lowercase in English). */
const ROLE_WORDS: Record<string, string> = {
  owner: msg("owner"),
  admin: msg("admin"),
  member: msg("member"),
};

const STATUS_LABELS = {
  none: msg("none"),
  active: msg("active"),
  trialing: msg("trialing"),
  past_due: msg("past due"),
  canceled: msg("canceled"),
  expired: msg("expired"),
} as const;

/** Group role badge — owners gold, admins ember, members muted. */
export function RoleBadge({
  role,
  size,
  className = "",
}: {
  role: string;
  size?: BadgeSize;
  className?: string;
}) {
  const t = useT();
  const variant: BadgeVariant = role === "owner" ? "gold" : role === "admin" ? "ember" : "neutral";
  const roleLabel = ROLE_LABELS[role];
  const label = roleLabel ? t(roleLabel) : role.charAt(0).toUpperCase() + role.slice(1);
  const roleWord = ROLE_WORDS[role];
  return (
    <Badge
      variant={variant}
      size={size}
      className={className}
      title={t("Group {role}", { role: roleWord ? t(roleWord) : role })}
    >
      {role === "owner" && <span aria-hidden>♔</span>}
      {role === "admin" && <span aria-hidden>⚙</span>}
      {label}
    </Badge>
  );
}

/** Site-staff badge for user listings. */
export function SuperadminBadge({ size, className = "" }: { size?: BadgeSize; className?: string }) {
  const t = useT();
  return (
    <Badge variant="red" size={size} className={className} title={t("Site administrator")}>
      <span aria-hidden>⚔</span>
      Superadmin
    </Badge>
  );
}

export function DeveloperBadge({ size, className = "" }: { size?: BadgeSize; className?: string }) {
  const t = useT();
  return (
    <Badge variant="sky" size={size} className={className} title={t("Site developer")}>
      <span aria-hidden>🛠</span>
      {t("Developer")}
    </Badge>
  );
}

/**
 * Subscription tier badge. Tone scales with the tier: free/none muted,
 * premium gold, top tiers ember — so paid groups stand out at a glance.
 */
export function TierBadge({
  tierKey,
  name,
  size,
  className = "",
}: {
  tierKey: string | null;
  /** Display name; falls back to a prettified key. */
  name?: string;
  size?: BadgeSize;
  className?: string;
}) {
  const t = useT();
  const key = (tierKey ?? "free").toLowerCase();
  const isFree = key === "free" || tierKey == null;
  const isTop = /plus|max|ultimate|dragon/.test(key);
  const tone: BadgeVariant = isFree ? "neutral" : isTop ? "ember" : "gold";
  const label = name ?? key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <Badge
      variant={tone}
      size={size}
      className={className}
      title={isFree ? t("Free plan") : t("{label} subscription", { label })}
    >
      {!isFree && <span aria-hidden>★</span>}
      {label}
    </Badge>
  );
}

/** Subscription lifecycle status badge (active/trialing/past_due/…). */
export function SubscriptionStatusBadge({
  status,
  size,
  className = "",
}: {
  status: "none" | "active" | "trialing" | "past_due" | "canceled" | "expired";
  size?: BadgeSize;
  className?: string;
}) {
  const t = useT();
  const tone: BadgeVariant =
    status === "active" || status === "trialing"
      ? "green"
      : status === "past_due"
        ? "red"
        : status === "none"
          ? "neutral"
          : "red";
  const statusLabel = STATUS_LABELS[status];
  return (
    <Badge variant={tone} size={size} className={className}>
      {statusLabel ? t(statusLabel) : status.replace("_", " ")}
    </Badge>
  );
}
