"use client";

/**
 * Clan rank roles (group settings): map the in-game clan ranks WiseOldMan
 * reports to roles in the group's Discord server. The core bot applies the
 * map to every member who has claimed their RSN, and keeps it applied.
 * Rendered as a section of the settings page by the config editor; this is the
 * section body only, and it saves on its own (like the blacklist panel).
 *
 * Row order is rank priority, highest first: WOM reports a rank's name but not
 * where it sits in the clan, so the leader sets the order. Pure shaping lives
 * in lib/rank-roles.ts. Backend: web_api/routes/rank_roles.py.
 */

import type { Route } from "next";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import type { RankRoleMode, RankRoles } from "@droptracker/api-types";
import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { formatRelativeTime } from "@/lib/format";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";
import {
  CREATE_CHOICE,
  applyRoleChoice,
  buildRows,
  fallbackLabel,
  isRowShown,
  mergeRows,
  moveShownRow,
  nameList,
  roleChoice,
  rowsToSave,
  statusSummary,
  syncResultMessage,
  toConfig,
  type RankRow,
} from "@/lib/rank-roles";
import {
  loadRankRoles,
  saveRankRoles,
  syncRankRoles,
} from "@/app/(site)/(admin)/groups/[id]/authorized/actions";

const MODE_OPTIONS: { value: RankRoleMode; label: string }[] = [
  { value: "single", label: msg("One role (their rank's)") },
  { value: "cumulative", label: msg("Ladder (their rank and below)") },
  { value: "exact", label: msg("1:1 (only their own rank's role)") },
];

const MODE_HELP: Record<RankRoleMode, string> = {
  single: msg("A rank with no role gets the role of the next rank below it in the list."),
  cumulative: msg("A ladder lets you lock channels to a rank and everyone above it."),
  exact: msg(
    "Each rank gets only the role you pick for it. A rank with no role gets none, so the list order doesn't matter.",
  ),
};

export function RankRolesPanel({
  groupId,
  initial,
}: {
  groupId: number;
  initial: RankRoles | null;
}) {
  const t = useT();
  const [data, setData] = useState<RankRoles | null>(initial);
  const [enabled, setEnabled] = useState(initial?.config.enabled ?? false);
  const [mode, setMode] = useState<RankRoleMode>(initial?.config.mode ?? "single");
  const [createRoles, setCreateRoles] = useState(initial?.config.create_roles ?? false);
  const [exemptRoleId, setExemptRoleId] = useState(initial?.config.exempt_role_id ?? "");
  const [rows, setRows] = useState<RankRow[]>(initial ? buildRows(initial) : []);
  const [preview, setPreview] = useState<RankRoles["preview"] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Without rank data every rank reads as empty, so nothing can be left out.
  const hasRanks = data?.has_rank_data ?? false;
  const shown = useMemo(
    () => rows.map((_, i) => !hasRanks || isRowShown(rows, i, mode)),
    [rows, mode, hasRanks],
  );
  const firstShown = shown.indexOf(true);
  const lastShown = shown.lastIndexOf(true);
  const serverRoles = data?.roles;

  const config = useMemo(
    () =>
      toConfig(
        { enabled, mode, create_roles: createRoles, exempt_role_id: exemptRoleId || null },
        rowsToSave(rows, shown, exemptRoleId || null, serverRoles ?? []),
      ),
    [enabled, mode, createRoles, exemptRoleId, rows, shown, serverRoles],
  );

  if (!data) {
    return <Alert>{t("Couldn't load rank roles. Refresh the page to try again.")}</Alert>;
  }

  const roles = data.roles;
  const status = statusSummary(data.status, t);
  const turningOn = enabled && !data.config.enabled;

  function reset(next: RankRoles) {
    setData(next);
    setEnabled(next.config.enabled);
    setMode(next.config.mode);
    setCreateRoles(next.config.create_roles);
    setExemptRoleId(next.config.exempt_role_id ?? "");
    setRows(buildRows(next));
  }

  /** Fresh ranks and counts, keeping whatever the leader hasn't saved yet. */
  function showRanks(next: RankRoles) {
    setData(next);
    setRows((prev) => mergeRows(prev, buildRows(next)));
  }

  function edit(fn: () => void) {
    fn();
    setPreview(null);
    setConfirming(false);
    setMessage(null);
  }

  function updateRow(index: number, patch: (row: RankRow) => RankRow) {
    edit(() => setRows((prev) => prev.map((r, i) => (i === index ? patch(r) : r))));
  }

  function run(action: () => Promise<void>, fallback: string) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        await action();
      } catch (err) {
        setError(getErrorMessage(err, fallback));
      }
    });
  }

  function onPreview() {
    run(async () => {
      const result = await saveRankRoles(groupId, config, true);
      setPreview(result.preview);
    }, t("Couldn't preview the changes."));
  }

  function onSave() {
    // Turning the sync on shows who gets what first, then asks to confirm.
    if (turningOn && !confirming) {
      run(async () => {
        const result = await saveRankRoles(groupId, config, true);
        setPreview(result.preview);
        setConfirming(true);
      }, t("Couldn't preview the changes."));
      return;
    }
    run(async () => {
      const result = await saveRankRoles(groupId, config);
      reset(result);
      setPreview(null);
      setConfirming(false);
      setMessage(
        result.config.enabled
          ? t("Saved. The bot will update roles within a minute or two.")
          : t("Saved. Rank roles are off, and the bot leaves members' roles as they are."),
      );
    }, t("Couldn't save rank roles."));
  }

  function onSyncNow() {
    run(async () => {
      const result = await syncRankRoles(groupId);
      if (result.panel) showRanks(result.panel);
      setMessage(syncResultMessage(result, t));
    }, t("Couldn't start a sync."));
  }

  function onRefresh() {
    run(async () => {
      const next = await loadRankRoles(groupId);
      setData(next);
    }, t("Couldn't refresh."));
  }

  const blockers: string[] = [];
  if (!data.guild_linked) blockers.push(t("Link a Discord server to this group first."));
  if (!data.wom_linked) blockers.push(t("Link a WiseOldMan group first. Clan ranks come from it."));
  if (data.conflict) {
    blockers.push(
      data.conflict.group_name
        ? t(
            "{name} already syncs rank roles in this Discord server. Only one group per server can.",
            { name: data.conflict.group_name },
          )
        : t(
            "Another group already syncs rank roles in this Discord server. Only one group per server can.",
          ),
    );
  }

  return (
    <div className="space-y-5">
      {blockers.length > 0 && (
        <Alert variant="info">
          {blockers.map((b) => (
            <span key={b} className="block">
              {b}
            </span>
          ))}
        </Alert>
      )}

      {data.config.enabled && (
        <div className="border-osrs-bronze/15 bg-osrs-surface-2/50 rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="block font-medium">
                {rich(t, "Last sync <when>{time}</when>", {
                  when: (c) => (
                    <span className="text-osrs-parchment-dark/60 font-normal">{c}</span>
                  ),
                }, { time: data.status ? formatRelativeTime(data.status.at, t) : t("not yet") })}
              </span>
              <span
                className={`mt-0.5 block text-xs ${
                  status.tone === "ok"
                    ? "text-osrs-parchment-dark/70"
                    : status.tone === "warn"
                      ? "text-osrs-gold"
                      : "text-osrs-red"
                }`}
              >
                {status.text}
              </span>
              {data.not_in_server.length > 0 && (
                <span className="text-osrs-parchment-dark/70 mt-0.5 block text-xs">
                  {rich(t, "Not in your server: {names}. They get their role at the next full sync after they join. <link>See them in Members</link>", {
                    link: (c) => (
                      <Link
                        href={`/groups/${groupId}/members?status=not_in_discord` as Route}
                        className="text-osrs-gold hover:text-osrs-gold-bright underline underline-offset-2"
                      >
                        {c}
                      </Link>
                    ),
                  }, { names: nameList(data.not_in_server, t) })}
                </span>
              )}
              {data.status?.problems.map((p, i) => (
                <span key={i} className="text-osrs-gold mt-0.5 block text-xs">
                  {p.rank ? `${rows.find((r) => r.rank === p.rank)?.label ?? p.rank}: ` : ""}
                  {p.reason}
                </span>
              ))}
            </div>
            <Button
              variant="secondary"
              size="sm"
              type="button"
              disabled={pending}
              onClick={onSyncNow}
            >
              {t("Sync now")}
            </Button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <SwitchRow
          label={t("Sync rank roles")}
          help={t(
            "Give members the Discord role for their clan rank, and keep it matched as ranks change.",
          )}
          value={enabled}
          onChange={(v) => edit(() => setEnabled(v))}
        />
        <SwitchRow
          label={t("Create missing roles")}
          help={t(
            "Let the bot create a role for a rank you set to “Create a new role”. New roles have no permissions.",
          )}
          value={createRoles}
          onChange={(v) => edit(() => setCreateRoles(v))}
        />
        <label className="block min-w-0">
          <span className="block text-sm font-medium">{t("Roles per member")}</span>
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">
            {t(MODE_HELP[mode])}
          </span>
          <Select
            className="w-full min-w-0"
            value={mode}
            onChange={(e) => edit(() => setMode(e.target.value as RankRoleMode))}
          >
            {MODE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.label)}
              </option>
            ))}
          </Select>
        </label>
        <label className="block min-w-0">
          <span className="block text-sm font-medium">{t("Exempt role")}</span>
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">
            {t("Members with this role are left alone, so staff can hand out rank roles themselves.")}
          </span>
          <Select
            className="w-full min-w-0"
            value={exemptRoleId}
            onChange={(e) => edit(() => setExemptRoleId(e.target.value))}
          >
            <option value="">{t("None")}</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <p className="text-osrs-parchment-dark/60 text-xs">
        {rich(
          t,
          "Ranks come from your WiseOldMan group, which updates when someone syncs it from the WiseOldMan plugin in game. Only members who have claimed their RSN can get a role: <b>{linked} of {members}</b> accounts have. A member with several accounts gets the role for their highest rank. Roles that can manage your server (admin, roles, channels, kicks or bans) can't be synced. Roles you don't map here are never touched.",
          { b: (c) => <span className="text-osrs-parchment">{c}</span> },
          { linked: data.roster.linked, members: data.roster.members },
        )}
      </p>

      {data.ranks_fetched_at && (
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t("Ranks checked {time}.", { time: formatRelativeTime(data.ranks_fetched_at, t) })}{" "}
          {data.wom_updated_at &&
            t("Your WiseOldMan group last changed {time}.", {
              time: formatRelativeTime(data.wom_updated_at, t),
            })}{" "}
          {t(
            "Changed ranks in game since then? Sync your group from the WiseOldMan plugin first, then press Sync now here.",
          )}
        </p>
      )}

      {!data.has_rank_data && data.wom_linked && (
        <Alert variant="info">
          {t(
            "No clan ranks from WiseOldMan yet. They arrive with the next member sync once your WiseOldMan group has been synced in game.",
          )}
        </Alert>
      )}
      {data.roles_stale && (
        <Alert variant="info">
          {t("The bot is still loading your server's roles.")}{" "}
          <button
            type="button"
            className="text-osrs-gold underline"
            onClick={onRefresh}
            disabled={pending}
          >
            {t("Refresh")}
          </button>
        </Alert>
      )}

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium">{t("Ranks, highest first")}</span>
          <span className="text-osrs-parchment-dark/50 text-xs">
            {mode === "exact"
              ? t(
                  "Order only matters for someone with accounts in more than one rank: the higher one wins",
                )
              : t("Highest rank first. Use the arrows to match your clan's order")}
          </span>
        </div>
        {firstShown < 0 ? (
          <p className="text-osrs-parchment-dark/60 text-sm">{t("No ranks yet.")}</p>
        ) : (
          <ol className="space-y-2">
            {rows.map((row, i) => shown[i] && (
              <RankRowEditor
                key={row.rank}
                row={row}
                isFirst={i === firstShown}
                isLast={i === lastShown}
                roles={roles}
                createRoles={createRoles}
                fallback={mode === "exact" ? null : fallbackLabel(rows, i)}
                previewCount={preview ? (preview.by_rank[row.rank] ?? null) : null}
                graceDays={data.limits.delete_grace_days}
                maxName={data.limits.max_role_name}
                onMove={(delta) => edit(() => setRows((prev) => moveShownRow(prev, shown, i, delta)))}
                onChange={(patch) => updateRow(i, patch)}
              />
            ))}
          </ol>
        )}
      </div>

      {preview && (
        <Alert variant="info">
          {t(
            "{with_role} of {linked} linked members would get a rank role. The counts next to each rank show how many.",
            { with_role: preview.with_role, linked: preview.linked },
          )}
          {confirming && ` ${t("Press Confirm to turn the sync on.")}`}
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" type="button" disabled={pending} onClick={onPreview}>
          {t("Preview")}
        </Button>
        <Button size="sm" type="button" disabled={pending} onClick={onSave}>
          {pending ? t("Working…") : confirming ? t("Confirm and turn on") : t("Save rank roles")}
        </Button>
      </div>
    </div>
  );
}

function SwitchRow({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className="border-osrs-bronze/15 hover:border-osrs-gold/40 bg-osrs-surface-2/50 flex w-full min-w-0 items-start justify-between gap-3 rounded-lg border p-3 text-left transition-colors"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="text-osrs-parchment-dark/60 mt-0.5 block text-xs">{help}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
          value ? "bg-osrs-gold" : "bg-osrs-stone/50"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-5 transform rounded-full bg-white shadow transition-transform ${
            value ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function RankRowEditor({
  row,
  isFirst,
  isLast,
  roles,
  createRoles,
  fallback,
  previewCount,
  graceDays,
  maxName,
  onMove,
  onChange,
}: {
  row: RankRow;
  isFirst: boolean;
  isLast: boolean;
  roles: RankRoles["roles"];
  createRoles: boolean;
  fallback: string | null;
  previewCount: number | null;
  graceDays: number;
  maxName: number;
  onMove: (delta: -1 | 1) => void;
  onChange: (patch: (row: RankRow) => RankRow) => void;
}) {
  const t = useT();
  const choice = roleChoice(row);
  const creating = choice === CREATE_CHOICE;
  const canDelete = row.created || creating;
  return (
    <li className="border-osrs-bronze/15 bg-osrs-surface-2/40 min-w-0 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex shrink-0 flex-col">
          <button
            type="button"
            aria-label={t("Move {rank} up", { rank: row.label })}
            disabled={isFirst}
            onClick={() => onMove(-1)}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold px-1 text-xs leading-none disabled:opacity-30"
          >
            ▲
          </button>
          <button
            type="button"
            aria-label={t("Move {rank} down", { rank: row.label })}
            disabled={isLast}
            onClick={() => onMove(1)}
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold px-1 text-xs leading-none disabled:opacity-30"
          >
            ▼
          </button>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {row.icon_url ? (
            <img src={row.icon_url} alt="" width={18} height={18} className="shrink-0" />
          ) : (
            <span className="inline-block size-[18px] shrink-0" />
          )}
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{row.label}</span>
            <span className="text-osrs-parchment-dark/50 block text-xs">
              {row.members > 0
                ? t("{members} in clan, {linked} linked", {
                    members: row.members,
                    linked: row.linked_members,
                  })
                : t("Nobody has this rank, but its role goes to ranks above it")}
              {previewCount !== null && (
                <span className="text-osrs-gold">
                  ,{" "}
                  {t.plural(
                    previewCount,
                    "{count} person would get this role",
                    "{count} people would get this role",
                  )}
                </span>
              )}
            </span>
          </span>
        </div>
        <div className="w-full min-w-0 sm:w-64">
          <Select
            className="w-full min-w-0"
            aria-label={t("Role for {rank}", { rank: row.label })}
            value={choice}
            onChange={(e) => onChange((r) => applyRoleChoice(r, e.target.value))}
          >
            <option value="">{fallback ? t("No role (use {rank}'s)", { rank: fallback }) : t("No role")}</option>
            {(createRoles || creating) && <option value={CREATE_CHOICE}>{t("Create a new role")}</option>}
            {roles.map((r) => (
              <option key={r.id} value={r.id} disabled={Boolean(r.blocked)}>
                {r.name}
                {r.blocked ? ` ${t("(can't sync)")}` : ""}
              </option>
            ))}
            {row.role_id && !roles.some((r) => r.id === row.role_id) && (
              <option value={row.role_id}>{t("Unknown role {id}", { id: row.role_id })}</option>
            )}
          </Select>
        </div>
      </div>
      {(creating || canDelete) && (
        <div className="mt-2 flex flex-wrap items-center gap-3 sm:pl-7">
          {creating && (
            <label className="flex w-full min-w-0 flex-1 items-center gap-2 text-xs sm:w-auto">
              <span className="text-osrs-parchment-dark/60 shrink-0">{t("Role name")}</span>
              <Input
                className="w-full min-w-0"
                value={row.name}
                maxLength={maxName}
                onChange={(e) => {
                  const name = e.target.value;
                  onChange((r) => ({ ...r, name }));
                }}
              />
            </label>
          )}
          {canDelete && (
            <label className="flex min-w-0 items-start gap-2 text-xs">
              <Checkbox
                className="mt-0.5 shrink-0"
                checked={row.delete_when_empty}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onChange((r) => ({ ...r, delete_when_empty: checked }));
                }}
              />
              <span>
                {t.plural(
                  graceDays,
                  "Delete the role after {count} day with no members",
                  "Delete the role after {count} days with no members",
                )}
              </span>
            </label>
          )}
        </div>
      )}
    </li>
  );
}
