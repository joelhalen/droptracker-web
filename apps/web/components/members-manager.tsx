"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { entityPath } from "@/lib/slug";
import type {
  GroupMember,
  GroupMembersSummary,
  GroupMemberStatusFilter,
  WomSyncResult,
} from "@droptracker/api-types";
import { setHidden, syncWom } from "@/app/(site)/(admin)/groups/[id]/members/actions";
import { getErrorMessage } from "@/lib/errors";
import { MAX_LEADERBOARD_QUERY, normalizeQuery } from "@/lib/points-leaderboard";
import { EntityHoverCard } from "@/components/entity-hover-card";
import { formatRelativeTime } from "@/lib/format";
import { msg, type Translator } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import { Alert, Badge, Button, EmptyState, EntityChip } from "@/components/ui";

/** "5 hr" / "34 min" / "45 sec": the manual refresh is once per 24 hours. */
function formatCooldown(seconds: number, t: Translator): string {
  if (seconds <= 60) return t("{n} sec", { n: Math.max(seconds, 1) });
  if (seconds < 3600) return t("{n} min", { n: Math.ceil(seconds / 60) });
  return t("{n} hr", { n: Math.ceil(seconds / 3600) });
}

const SYNC_CONFIRM = msg(
  "Your member list updates automatically (every 12 hours, or every 6 for subscribed groups).\n\nYou can request an instant refresh from WiseOldMan once every 24 hours. Use it now?",
);

const SEARCH_DEBOUNCE_MS = 300;

function membersHref(
  groupId: number,
  { q, page, status }: { q?: string; page?: number; status?: GroupMemberStatusFilter },
): string {
  const qs = new URLSearchParams();
  const query = normalizeQuery(q);
  if (query) qs.set("q", query);
  if (status) qs.set("status", status);
  if (page && page > 1) qs.set("page", String(page));
  const suffix = qs.toString();
  return `/groups/${groupId}/members${suffix ? `?${suffix}` : ""}`;
}

/**
 * Name search for the roster. The list is paged on the backend (sorted by loot
 * over the whole roster), so this drives `?q=` rather than filtering the one
 * page we hold: typing replaces the URL after a short pause and resets to page
 * 1. A plain GET form underneath, so Enter works before hydration too. Same
 * shape as the points leaderboard search.
 */
function MembersSearch({
  groupId,
  initialQuery,
  status,
}: {
  groupId: number;
  initialQuery: string;
  status?: GroupMemberStatusFilter;
}) {
  const t = useT();
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // What the URL currently says, so typing back to it doesn't re-navigate.
  const applied = useRef(normalizeQuery(initialQuery));

  // A `q` change from outside (back button) wins; our own navigations are
  // already in `applied`, so a late re-render can't eat what is being typed.
  useEffect(() => {
    const incoming = normalizeQuery(initialQuery);
    if (incoming === applied.current) return;
    applied.current = incoming;
    setValue(initialQuery);
  }, [initialQuery]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const go = (next: string) => {
    const q = normalizeQuery(next);
    if (q === applied.current) return;
    applied.current = q;
    startTransition(() => {
      router.replace(membersHref(groupId, { q, status }) as Route, { scroll: false });
    });
  };

  const onChange = (next: string) => {
    setValue(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => go(next), SEARCH_DEBOUNCE_MS);
  };

  return (
    <form
      role="search"
      action={`/groups/${groupId}/members`}
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        go(value);
      }}
      className="relative w-full sm:w-72"
    >
      {status && <input type="hidden" name="status" value={status} />}
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="text-osrs-parchment-dark/40 pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="search"
        name="q"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={MAX_LEADERBOARD_QUERY}
        placeholder={t("Search members…")}
        aria-label={t("Search members by player name")}
        autoComplete="off"
        spellCheck={false}
        className={`bg-osrs-brown-dark/60 border-osrs-bronze/30 text-osrs-parchment placeholder:text-osrs-parchment-dark/40 focus:ring-osrs-gold/60 w-full rounded border py-2 pl-8 pr-8 text-sm focus:outline-none focus:ring-1 [&::-webkit-search-cancel-button]:hidden ${
          pending ? "opacity-70" : ""
        }`}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setValue("");
            go("");
          }}
          aria-label={t("Clear search")}
          className="text-osrs-parchment-dark/50 hover:text-osrs-gold-bright absolute right-2 top-1/2 -translate-y-1/2 px-1 text-base leading-none"
        >
          ×
        </button>
      )}
    </form>
  );
}

/**
 * Roster-wide counts that double as filters (ticket 521): a clan of 500 wants
 * to see who has linked Discord and who runs the plugin, not a flat list.
 * Counts cover the whole roster, whatever the search or filter.
 */
function StatusFilters({
  groupId,
  query,
  status,
  summary,
}: {
  groupId: number;
  query: string;
  status?: GroupMemberStatusFilter;
  summary: GroupMembersSummary;
}) {
  const t = useT();
  const chips: { label: string; count: number; value?: GroupMemberStatusFilter; title: string }[] = [
    { label: t("All"), count: summary.total, title: t("Everyone on the roster") },
    {
      label: t("Discord linked"),
      count: summary.discord_linked,
      value: "linked",
      title: t("The account is claimed by someone who signed in to The DropTracker with Discord"),
    },
    {
      label: t("Not linked"),
      count: summary.total - summary.discord_linked,
      value: "not_linked",
      title: t("Nobody has claimed this account yet"),
    },
    ...(summary.not_in_discord === null
      ? []
      : [
          {
            label: t("Not in Discord"),
            count: summary.not_in_discord,
            value: "not_in_discord" as const,
            title: t("Linked, but that Discord account wasn't in your server at the last full rank role check"),
          },
        ]),
    {
      label: t("Uses the plugin"),
      count: summary.plugin,
      value: "plugin",
      title: t("The plugin has sent something for this account at some point"),
    },
    {
      label: t("Active in 30 days"),
      count: summary.plugin_active,
      value: "plugin_active",
      title: t("The plugin sent something in the last 30 days"),
    },
    {
      label: t("No plugin"),
      count: summary.total - summary.plugin,
      value: "no_plugin",
      title: t("No plugin data for this account yet"),
    },
  ];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Filter members")}>
        {chips.map((chip) => {
          const active = (chip.value ?? undefined) === status;
          return (
            <Link
              key={chip.label}
              href={membersHref(groupId, { q: query, status: chip.value }) as Route}
              scroll={false}
              title={chip.title}
              aria-current={active ? "true" : undefined}
              className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                active
                  ? "border-osrs-gold/70 bg-osrs-gold/15 text-osrs-gold-bright"
                  : "border-osrs-bronze/30 text-osrs-parchment-dark/80 hover:border-osrs-gold/50 hover:text-osrs-gold-bright"
              }`}
            >
              {chip.label} <span className="tabular-nums opacity-80">{chip.count}</span>
            </Link>
          );
        })}
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("{count} of {total} members have linked Discord and use the plugin.", {
          count: summary.linked_and_plugin,
          total: summary.total,
        })}
      </p>
    </div>
  );
}

const PLUGIN_LABEL: Record<GroupMember["plugin"], string> = {
  active: msg("Active"),
  inactive: msg("Inactive"),
  never: msg("Not seen"),
};

function PluginCell({ groupId, member }: { groupId: number; member: GroupMember }) {
  const t = useT();
  const seen = member.plugin_last_seen_ts
    ? member.plugin_version
      ? t("Last seen {when}, v{version}", {
          when: formatRelativeTime(member.plugin_last_seen_ts, t),
          version: member.plugin_version,
        })
      : t("Last seen {when}", { when: formatRelativeTime(member.plugin_last_seen_ts, t) })
    : member.plugin === "inactive"
      ? t("Used the plugin before October 2026")
      : t("No plugin data yet");
  return (
    <div className="flex flex-col items-end gap-0.5">
      <Badge
        variant={member.plugin === "active" ? "green" : member.plugin === "inactive" ? "bronze" : "neutral"}
      >
        {t(PLUGIN_LABEL[member.plugin])}
      </Badge>
      <span className="text-osrs-parchment-dark/60 text-[11px]" title={seen}>
        {member.plugin_last_seen_ts ? formatRelativeTime(member.plugin_last_seen_ts, t) : null}
        {member.plugin !== "never" && (
          <>
            {member.plugin_last_seen_ts ? " · " : null}
            <Link
              href={`/groups/${groupId}/members/${member.id}/plugin-config` as Route}
              className="hover:text-osrs-gold-bright underline-offset-2 hover:underline"
              title={t("How this player's DropTracker plugin is set up")}
            >
              {t("Settings")}
            </Link>
          </>
        )}
      </span>
    </div>
  );
}

export function MembersManager({
  groupId,
  members,
  total,
  page = 1,
  limit = 25,
  query = "",
  status,
  summary = null,
}: {
  groupId: number;
  members: GroupMember[];
  total: number;
  page?: number;
  limit?: number;
  /** Active name search (already normalized); empty = the whole roster. */
  query?: string;
  /** Active status filter; undefined = everyone. */
  status?: GroupMemberStatusFilter;
  /** Whole-roster counts; null from API builds before ticket 521. */
  summary?: GroupMembersSummary | null;
}) {
  const t = useT();
  const [rows, setRows] = useState(members);
  const [pending, startTransition] = useTransition();
  const [sync, setSync] = useState<WomSyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Keep local rows in sync when the server sends a new page.
  useEffect(() => {
    setRows(members);
  }, [members]);

  const totalPages = total > 0 ? Math.ceil(total / limit) : 1;

  const onSync = () => {
    // One manual refresh a day, so make sure the admin means it.
    if (!window.confirm(t(SYNC_CONFIRM))) return;
    startTransition(async () => {
      setError(null);
      try {
        setSync(await syncWom(groupId));
      } catch (err) {
        setError(getErrorMessage(err, t("WOM sync failed. Please try again.")));
      }
    });
  };

  const onToggle = (playerId: number, hidden: boolean) => {
    // Optimistic update with revert on failure.
    setRows((prev) => prev.map((m) => (m.id === playerId ? { ...m, hidden } : m)));
    setError(null);
    startTransition(async () => {
      try {
        await setHidden(groupId, playerId, hidden);
      } catch (err) {
        setRows((prev) => prev.map((m) => (m.id === playerId ? { ...m, hidden: !hidden } : m)));
        setError(getErrorMessage(err, t("Couldn't update visibility. Please try again.")));
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <MembersSearch groupId={groupId} initialQuery={query} status={status} />
          <span className="text-osrs-parchment-dark/70 text-sm">
            {query || status
              ? t.plural(total, "{count} match", "{count} matches")
              : t.plural(total, "{count} member", "{count} members")}
          </span>
        </div>
        <div className="flex items-center gap-3">
          {sync &&
            (sync.on_cooldown ? (
              // A cooldown means the request never reached WOM, so "+0 / −0"
              // would read as "your roster is already up to date" — the exact
              // wrong conclusion. Say why nothing happened and when to retry.
              <span className="text-osrs-parchment-dark/70 text-xs">
                {t("Today's manual refresh is used. Next one in {time}", {
                  time: formatCooldown(sync.cooldown_remaining_seconds, t),
                })}
              </span>
            ) : (
              <span className="text-osrs-green text-xs">
                {t("Synced: +{added} / −{removed} ({total} total)", {
                  added: sync.added,
                  removed: sync.removed,
                  total: sync.total,
                })}
                {sync.skipped_removals && ` ${t("— partial roster from WOM, no members removed")}`}
              </span>
            ))}
          <Button variant="secondary" size="sm" onClick={onSync} disabled={pending}>
            {pending ? t("Working…") : t("Refresh from WOM")}
          </Button>
        </div>
      </div>

      {summary && summary.total > 0 && (
        <StatusFilters groupId={groupId} query={query} status={status} summary={summary} />
      )}

      {error && <Alert variant="error">{error}</Alert>}

      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-osrs-gold/80 text-left">
                <th className="px-3 py-2">{t("Player")}</th>
                <th className="px-3 py-2">{t("Rank")}</th>
                <th className="px-3 py-2 text-right">{t("Loot")}</th>
                <th className="px-3 py-2">Discord</th>
                <th className="px-3 py-2 text-right">{t("Plugin")}</th>
                <th className="px-3 py-2 text-right">{t("Visibility")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr
                  key={m.id}
                  className={`border-osrs-bronze/20 border-t ${m.hidden ? "opacity-60" : ""}`}
                >
                  <td className="px-3 py-2">
                    <EntityHoverCard kind="player" id={m.id} name={m.name} className="flex min-w-0">
                      <EntityChip
                        href={entityPath("players", m.id, m.name)}
                        name={m.name}
                        size="sm"
                        playerId={m.id}
                      />
                    </EntityHoverCard>
                  </td>
                  <td className="px-3 py-2">
                    {m.group_rank ? (
                      <Badge variant="bronze">{m.group_rank}</Badge>
                    ) : (
                      <span className="text-osrs-parchment-dark/50">—</span>
                    )}
                  </td>
                  <td className="text-osrs-gold-bright px-3 py-2 text-right tabular-nums">
                    {m.total_loot?.value_formatted ?? "—"}
                  </td>
                  <td className="px-3 py-2">
                    {m.not_in_discord ? (
                      <Badge variant="bronze">{t("Not in server")}</Badge>
                    ) : m.discord_linked ? (
                      <Badge variant="sky">{t("Linked")}</Badge>
                    ) : (
                      <span className="text-osrs-parchment-dark/50 text-xs">{t("Not linked")}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <PluginCell groupId={groupId} member={m} />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => onToggle(m.id, !m.hidden)}
                      disabled={pending}
                      aria-pressed={m.hidden}
                      className={`rounded px-2 py-1 text-xs ${
                        m.hidden
                          ? "bg-osrs-red/20 text-osrs-red"
                          : "bg-osrs-green/20 text-osrs-green"
                      } disabled:opacity-50`}
                    >
                      {m.hidden ? t("Hidden") : t("Visible")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : query ? (
        <EmptyState
          title={t("No matching members")}
          hint={
            status
              ? t('Nobody in this group has "{query}" in their name and matches this filter.', { query })
              : t('Nobody in this group has "{query}" in their name.', { query })
          }
        />
      ) : status ? (
        <EmptyState title={t("No matching members")} hint={t("Nobody on the roster matches this filter.")} />
      ) : (
        <EmptyState
          title={t("No members yet")}
          hint={t("Run a WOM sync to pull in your clan's members.")}
        />
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-sm">
          {page > 1 ? (
            <Link
              href={membersHref(groupId, { q: query, status, page: page - 1 }) as Route}
              className="hover:text-osrs-gold-bright"
            >
              {t("← Previous")}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-osrs-parchment-dark/70">
            {t("Page {page} of {total}", { page, total: totalPages })}
          </span>
          {page < totalPages ? (
            <Link
              href={membersHref(groupId, { q: query, status, page: page + 1 }) as Route}
              className="hover:text-osrs-gold-bright"
            >
              {t("Next →")}
            </Link>
          ) : (
            <span />
          )}
        </div>
      )}
    </div>
  );
}
