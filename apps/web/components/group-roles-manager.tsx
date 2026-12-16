"use client";

/**
 * Roles manager (group admin → "Roles" tab, suggestion #275 phase 3).
 *
 * Every role is a card: its permissions as checkboxes grouped by area, and the
 * people who hold it. The backend decides what this viewer may change
 * (`can_edit` / `can_assign` / `can_delete` on each role): the owner may do
 * anything, anyone else only roles whose permissions they hold themselves, and
 * never one that manages roles. Every action returns the whole page payload,
 * which simply replaces the state.
 */
import { useMemo, useState, useTransition } from "react";
import type {
  GroupPermissionInfo,
  GroupRole,
  GroupRoleHolder,
  GroupRolesResponse,
} from "@droptracker/api-types";
import {
  addRoleMember,
  createRole,
  deleteRole,
  removeRoleMember,
  reorderRoles,
  setDiscordLinks,
  updateRole,
} from "@/app/(site)/(admin)/groups/[id]/roles/actions";
import { getErrorMessage } from "@/lib/errors";
import { Alert, Badge, Button, NameTile, fieldInputClass } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/groups";
import type { Translator } from "@/lib/i18n";

const DEFAULT_COLOR = "#c9a227";

function holderName(h: GroupRoleHolder, t: Translator): string {
  return (
    h.username ||
    (h.discord_id ? t("Discord user {id}", { id: h.discord_id }) : t("User #{id}", { id: h.user_id ?? "?" }))
  );
}

/** The catalog grouped by area, in catalog order. */
function byArea(catalog: GroupPermissionInfo[]): [string, GroupPermissionInfo[]][] {
  const out = new Map<string, GroupPermissionInfo[]>();
  for (const p of catalog) {
    const list = out.get(p.area) ?? [];
    list.push(p);
    out.set(p.area, list);
  }
  return [...out.entries()];
}

function PermissionPicker({
  catalog,
  value,
  onChange,
  disabled,
  allowed,
}: {
  catalog: GroupPermissionInfo[];
  value: Set<string>;
  onChange: (next: Set<string>) => void;
  disabled: boolean;
  /** What this viewer may tick; anything else shows but can't be changed. */
  allowed: Set<string> | null;
}) {
  const areas = useMemo(() => byArea(catalog), [catalog]);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {areas.map(([area, perms]) => (
        <fieldset key={area} className="min-w-0">
          <legend className="text-osrs-parchment-dark/60 mb-1 text-xs font-semibold uppercase tracking-wide">
            {area}
          </legend>
          {perms.map((p) => {
            const locked = disabled || (allowed !== null && !allowed.has(p.key));
            return (
              <label
                key={p.key}
                className={`flex items-start gap-2 py-0.5 text-sm ${locked ? "opacity-60" : "cursor-pointer"}`}
                title={p.help}
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={value.has(p.key)}
                  disabled={locked}
                  onChange={(e) => {
                    const next = new Set(value);
                    if (e.target.checked) next.add(p.key);
                    else next.delete(p.key);
                    onChange(next);
                  }}
                />
                <span className="min-w-0">
                  <span className="block">{p.label}</span>
                  <span className="text-osrs-parchment-dark/50 block text-xs">{p.help}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((x) => b.has(x));
}

function RoleCard({
  groupId,
  role,
  catalog,
  allowed,
  index,
  count,
  busy,
  run,
  onMove,
  discordRoles,
}: {
  groupId: number;
  role: GroupRole;
  discordRoles: GroupRolesResponse["discord_links"]["roles"];
  catalog: GroupPermissionInfo[];
  allowed: Set<string> | null;
  index: number;
  count: number;
  busy: boolean;
  run: (fn: () => Promise<GroupRolesResponse>, ok?: string) => void;
  onMove: (delta: -1 | 1) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const linkedName = role.discord_role_id
    ? (discordRoles.find((d) => d.id === role.discord_role_id)?.name ?? role.discord_role_id)
    : null;
  const saved = useMemo(() => new Set(role.permissions), [role.permissions]);
  const [perms, setPerms] = useState<Set<string>>(saved);
  const [name, setName] = useState(role.name);
  const [color, setColor] = useState(role.color ?? DEFAULT_COLOR);
  const [who, setWho] = useState("");
  const custom = role.system_key === null;
  const dirty =
    !sameSet(perms, saved) || (custom && name.trim() !== role.name) || (role.color ?? DEFAULT_COLOR) !== color;
  const isAdmin = role.system_key === "admin";

  const save = () =>
    run(
      () =>
        updateRole(groupId, role.id, {
          ...(custom ? { name: name.trim() } : {}),
          color,
          ...(isAdmin ? {} : { permissions: [...perms] }),
        }),
      t("Saved."),
    );

  return (
    <li className="border-osrs-bronze/20 rounded border">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-w-0 items-center gap-2 text-left"
          aria-expanded={open}
        >
          <span
            className="inline-block h-3 w-3 shrink-0 rounded-full"
            style={{ backgroundColor: role.color ?? DEFAULT_COLOR }}
            aria-hidden
          />
          <span className="truncate font-medium">{role.name}</span>
          {!custom && <Badge variant="neutral">{t("built-in")}</Badge>}
          {linkedName && <Badge variant="sky">{t("Discord: {name}", { name: linkedName })}</Badge>}
          <span className="text-osrs-parchment-dark/60 text-xs">
            {isAdmin
              ? t("every permission")
              : t.plural(role.permissions.length, "{count} permission", "{count} permissions")}
            {" · "}
            {t.plural(role.members.length, "{count} member", "{count} members")}
          </span>
        </button>
        <div className="flex items-center gap-1">
          {!isAdmin && (
            <>
              <button
                type="button"
                className="hover:bg-osrs-bronze/20 rounded px-2 py-1 text-xs disabled:opacity-40"
                onClick={() => onMove(-1)}
                disabled={busy || index <= 1}
                aria-label={t("Move up")}
              >
                ▲
              </button>
              <button
                type="button"
                className="hover:bg-osrs-bronze/20 rounded px-2 py-1 text-xs disabled:opacity-40"
                onClick={() => onMove(1)}
                disabled={busy || index >= count - 1}
                aria-label={t("Move down")}
              >
                ▼
              </button>
            </>
          )}
          <button
            type="button"
            className="hover:bg-osrs-bronze/20 rounded px-2 py-1 text-xs"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? t("Close") : t("Open")}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-osrs-bronze/20 space-y-4 border-t px-3 py-3">
          {isAdmin ? (
            <p className="text-osrs-parchment-dark/70 text-sm">
              {t(
                "Admin always holds every permission. The owner adds and removes admins on the Ownership & access tab.",
              )}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3">
                {custom && (
                  <label className="text-sm">
                    <span className="text-osrs-parchment-dark/60 block text-xs">{t("Name")}</span>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={64}
                      disabled={!role.can_edit || busy}
                      className={`${fieldInputClass} w-56`}
                    />
                  </label>
                )}
                <label className="text-sm">
                  <span className="text-osrs-parchment-dark/60 block text-xs">{t("Colour")}</span>
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    disabled={!role.can_edit || busy}
                    className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
              </div>
              <PermissionPicker
                catalog={catalog}
                value={perms}
                onChange={setPerms}
                disabled={!role.can_edit || busy}
                allowed={allowed}
              />
              {!role.can_edit && (
                <p className="text-osrs-parchment-dark/60 text-xs">
                  {t("Only the owner, or someone who holds all of this role's permissions, can change it.")}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {role.can_edit && (
                  <Button type="button" variant="secondary" disabled={busy || !dirty} onClick={save}>
                    {t("Save role")}
                  </Button>
                )}
                {dirty && (
                  <button
                    type="button"
                    className="text-osrs-parchment-dark/70 text-xs underline"
                    onClick={() => {
                      setPerms(saved);
                      setName(role.name);
                      setColor(role.color ?? DEFAULT_COLOR);
                    }}
                  >
                    {t("Undo changes")}
                  </button>
                )}
                {role.can_delete && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          t("Delete the {name} role? Everyone holding it loses its permissions.", {
                            name: role.name,
                          }),
                        )
                      )
                        return;
                      run(() => deleteRole(groupId, role.id), t("Role deleted."));
                    }}
                    className="text-osrs-red hover:bg-osrs-red/10 ml-auto rounded px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    {t("Delete role")}
                  </button>
                )}
              </div>
            </>
          )}

          {(role.can_link || role.discord_role_id) && discordRoles.length > 0 && (
            <label className="block text-sm">
              <span className="text-osrs-parchment-dark/60 block text-xs">{t("Linked Discord role")}</span>
              <select
                className={`${fieldInputClass} w-64`}
                value={role.discord_role_id ?? ""}
                disabled={!role.can_link || busy}
                onChange={(e) =>
                  run(
                    () => setDiscordLinks(groupId, { links: { [String(role.id)]: e.target.value || null } }),
                    t("Saved."),
                  )
                }
              >
                <option value="">{t("Not linked")}</option>
                {discordRoles.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div>
            <h4 className="text-osrs-parchment-dark/70 mb-1 text-xs font-semibold uppercase tracking-wide">
              {t("Members")}
            </h4>
            <ul className="divide-osrs-bronze/20 border-osrs-bronze/20 divide-y rounded border">
              {role.members.map((h) => (
                <li
                  key={`${h.user_id ?? "d"}-${h.discord_id ?? ""}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <NameTile name={holderName(h, t)} size="sm" />
                    <span className="truncate text-sm">{holderName(h, t)}</span>
                    {h.pending && (
                      <span title={t("Added by Discord ID. Their role starts working on the site once they sign in.")}>
                        <Badge variant="sky">{t("not signed in yet")}</Badge>
                      </span>
                    )}
                  </div>
                  {role.can_assign && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          !window.confirm(
                            t("Take the {role} role from {name}?", { role: role.name, name: holderName(h, t) }),
                          )
                        )
                          return;
                        run(
                          () =>
                            removeRoleMember(groupId, role.id, {
                              user_id: h.user_id,
                              discord_id: h.discord_id,
                            }),
                          t("Removed."),
                        );
                      }}
                      className="text-osrs-red hover:bg-osrs-red/10 rounded px-3 py-1 text-xs disabled:opacity-50"
                    >
                      {t("Remove")}
                    </button>
                  )}
                </li>
              ))}
              {role.members.length === 0 && (
                <li className="text-osrs-parchment-dark/60 px-3 py-3 text-sm">{t("Nobody holds this role yet.")}</li>
              )}
            </ul>
            {role.can_assign && (
              <form
                className="mt-2 flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = who.trim();
                  if (!value) return;
                  run(async () => {
                    const out = await addRoleMember(groupId, role.id, value);
                    setWho("");
                    return out;
                  }, t("Added."));
                }}
              >
                <input
                  value={who}
                  onChange={(e) => setWho(e.target.value)}
                  placeholder={t("Discord ID or DropTracker username")}
                  aria-label={t("Discord ID or DropTracker username")}
                  className={`${fieldInputClass} w-72 max-w-full`}
                />
                <Button type="submit" variant="secondary" disabled={busy || !who.trim()}>
                  {t("Give role")}
                </Button>
              </form>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function GroupRolesManager({ groupId, initial }: { groupId: number; initial: GroupRolesResponse }) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [busy, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(DEFAULT_COLOR);
  const [newPerms, setNewPerms] = useState<Set<string>>(new Set());

  // The owner may tick anything; anyone else only what they hold, and never
  // "Manage roles" (mirrors group_roles.can_assign).
  const allowed = useMemo<Set<string> | null>(
    () =>
      data.viewer.is_owner ? null : new Set(data.viewer.permissions.filter((p) => p !== "roles.manage")),
    [data.viewer],
  );
  const customCount = data.roles.filter((r) => r.system_key === null).length;

  const run = (fn: () => Promise<GroupRolesResponse>, ok?: string) => {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        setData(await fn());
        if (ok) {
          setNotice(ok);
          setTimeout(() => setNotice(null), 2500);
        }
      } catch (err) {
        setError(getErrorMessage(err, t("That didn't work. Please try again.")));
      }
    });
  };

  const move = (index: number, delta: -1 | 1) => {
    const ids = data.roles.filter((r) => r.system_key !== "admin").map((r) => r.id);
    const i = index - 1; // Admin is always row 0
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    run(() => reorderRoles(groupId, ids));
  };

  return (
    <div className="space-y-4">
      {error && <Alert variant="error">{error}</Alert>}
      {notice && <p className="text-osrs-green text-sm">{notice}</p>}

      <section className="border-osrs-bronze/20 space-y-1 rounded border px-3 py-2.5">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={data.discord_links.enabled}
            disabled={busy || !data.discord_links.can_toggle}
            onChange={(e) => run(() => setDiscordLinks(groupId, { enabled: e.target.checked }), t("Saved."))}
          />
          {t("Link Discord roles to these roles")}
        </label>
        <p className="text-osrs-parchment-dark/60 text-xs">
          {t(
            "When on, anyone with a linked role in your Discord server can use that role's bot commands, such as adding clan points. It only affects the bot: website access still comes from the roles given here. Pick the Discord role on each role below.",
          )}
        </p>
        {data.discord_links.stale && (
          <p className="text-osrs-parchment-dark/60 text-xs">
            {t("Loading your server's roles. Refresh in a few seconds to pick one.")}
          </p>
        )}
      </section>

      <ul className="space-y-2">
        {data.roles.map((role, index) => (
          <RoleCard
            key={`${role.id}-${role.permissions.join(",")}-${role.name}-${role.color ?? ""}`}
            groupId={groupId}
            role={role}
            catalog={data.catalog}
            allowed={allowed}
            index={index}
            count={data.roles.length}
            busy={busy}
            run={run}
            onMove={(d) => move(index, d)}
            discordRoles={data.discord_links.roles}
          />
        ))}
      </ul>

      {creating ? (
        <form
          className="border-osrs-bronze/30 space-y-3 rounded border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            run(async () => {
              const out = await createRole(groupId, {
                name: newName.trim(),
                color: newColor,
                permissions: [...newPerms],
              });
              setCreating(false);
              setNewName("");
              setNewPerms(new Set());
              return out;
            }, t("Role created."));
          }}
        >
          <h3 className="text-osrs-gold font-semibold">{t("New role")}</h3>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="text-osrs-parchment-dark/60 block text-xs">{t("Name")}</span>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={64}
                placeholder={t("e.g. Bank helper")}
                className={`${fieldInputClass} w-56`}
              />
            </label>
            <label className="text-sm">
              <span className="text-osrs-parchment-dark/60 block text-xs">{t("Colour")}</span>
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="h-9 w-12 cursor-pointer rounded border-0 bg-transparent"
              />
            </label>
          </div>
          <PermissionPicker
            catalog={data.catalog}
            value={newPerms}
            onChange={setNewPerms}
            disabled={busy}
            allowed={allowed}
          />
          <div className="flex gap-2">
            <Button type="submit" variant="secondary" disabled={busy || !newName.trim()}>
              {t("Create role")}
            </Button>
            <button type="button" className="text-xs underline" onClick={() => setCreating(false)}>
              {t("Cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            disabled={busy || customCount >= data.max_custom_roles}
            onClick={() => setCreating(true)}
          >
            {t("New role")}
          </Button>
          <span className="text-osrs-parchment-dark/60 text-xs">
            {t("{count} of {max} custom roles", { count: customCount, max: data.max_custom_roles })}
          </span>
        </div>
      )}
    </div>
  );
}
