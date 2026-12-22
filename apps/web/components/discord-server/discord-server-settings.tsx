"use client";

/**
 * The clan admin "Discord server" tab: every GuildTracker feature on the
 * clan's server, with built-in forms for some and a link to GuildTracker for
 * the rest. Who may change what is decided by the backend on every call.
 *
 * Wording rule: describe features only. Nothing here says API, app, key,
 * webhook or developer, and no em-dashes.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import type { DiscordServer, DiscordServerModule } from "@droptracker/api-types";
import { Alert, Badge, Button, buttonVariants, EmptyState } from "@/components/ui";
import { changedSettings, friendlyError } from "@/lib/discord-server";
import { useT } from "@/lib/i18n/areas/groups";
import {
  loadDiscordServer,
  saveDiscordServer,
} from "@/app/(site)/(admin)/groups/[id]/discord-server/actions";
import { BlockedRolesNote, OptionChecks, SettingField, type FieldContext } from "./fields";

export function DiscordServerSettings({
  groupId,
  initial,
}: {
  groupId: number;
  initial: DiscordServer;
}) {
  const t = useT();
  const [server, setServer] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reload = () =>
    start(async () => {
      setError(null);
      const next = await loadDiscordServer(groupId).catch(() => null);
      if (next?.available) setServer(next);
      else setError(t("That didn't work. Please try again."));
    });
  const update = (key: string, patch: Partial<DiscordServerModule>) =>
    setServer((s) => ({
      ...s,
      modules: s.modules.map((m) => (m.key === key ? { ...m, ...patch } : m)),
    }));
  const moduleUrl = (key: string) =>
    server.dashboard_url ? `${server.dashboard_url}/m/${key}` : null;

  if (server.state !== "ready")
    return (
      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <NotReady groupId={groupId} server={server} busy={pending} onRetry={reload} />
      </div>
    );

  const current = server.modules.find((m) => m.key === open && m.editable);
  if (current)
    return (
      <ModuleForm
        // A reload after somebody else's change starts the form over.
        key={`${current.key}:${current.version}`}
        groupId={groupId}
        module={current}
        server={server}
        moreUrl={moduleUrl(current.key)}
        reloading={pending}
        onReload={reload}
        onBack={() => setOpen(null)}
        onSaved={(patch) => {
          update(current.key, patch);
          setSaved(current.label);
        }}
      />
    );

  const toggle = (m: DiscordServerModule) =>
    start(async () => {
      setError(null);
      setSaved(null);
      const res = await saveDiscordServer(groupId, m.key, {
        enabled: !m.enabled,
        version: m.version,
      });
      if (res.ok) update(m.key, res.saved);
      else setError(res.message);
    });

  const here = server.modules.filter((m) => m.editable);
  const there = server.modules.filter((m) => !m.editable);
  return (
    <div className="space-y-8">
      <p className="text-osrs-parchment-dark/70 text-sm">
        {t(
          "What GuildTracker does on your Discord server. Changes apply straight away for everyone on the server.",
        )}
      </p>
      {error && <Alert>{error}</Alert>}
      {saved && <Alert variant="success">{t("{name} saved.", { name: saved })}</Alert>}
      <section>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Set up here")}</h2>
        <ul className="divide-osrs-bronze/20 border-osrs-bronze/30 mt-3 divide-y rounded-lg border">
          {here.map((m) => (
            <Row key={m.key} module={m}>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                disabled={pending}
                onClick={() => toggle(m)}
                aria-label={
                  m.enabled
                    ? t("Turn off {name}", { name: m.label })
                    : t("Turn on {name}", { name: m.label })
                }
              >
                {m.enabled ? t("Turn off") : t("Turn on")}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                type="button"
                disabled={pending}
                onClick={() => {
                  setError(null);
                  setSaved(null);
                  setOpen(m.key);
                }}
                aria-label={t("Set up {name}", { name: m.label })}
              >
                {t("Set up")}
              </Button>
            </Row>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("Set up on GuildTracker")}</h2>
        <p className="text-osrs-parchment-dark/60 mt-1 text-sm">
          {t("These open on guildtracker.app. Sign in there with the same Discord account.")}
        </p>
        <ul className="divide-osrs-bronze/20 border-osrs-bronze/30 mt-3 divide-y rounded-lg border">
          {there.map((m) => (
            <Row key={m.key} module={m}>
              {moduleUrl(m.key) && (
                <a
                  href={moduleUrl(m.key)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                  aria-label={t("Open {name} on GuildTracker", { name: m.label })}
                >
                  {t("Open")} ↗
                </a>
              )}
            </Row>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Row({ module: m, children }: { module: DiscordServerModule; children: React.ReactNode }) {
  const t = useT();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
      <div className="min-w-0 flex-1 basis-60">
        <div className="flex items-center gap-2">
          <span className="text-osrs-parchment font-medium">{m.label}</span>
          <Badge variant={m.enabled ? "green" : "neutral"} size="sm">
            {m.always_on ? t("Always on") : m.enabled ? t("On") : t("Off")}
          </Badge>
        </div>
        <p className="text-osrs-parchment-dark/60 mt-0.5 text-sm">{m.description}</p>
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </li>
  );
}

function ModuleForm({
  groupId,
  module: m,
  server,
  moreUrl,
  reloading,
  onReload,
  onBack,
  onSaved,
}: {
  groupId: number;
  module: DiscordServerModule;
  server: DiscordServer;
  moreUrl: string | null;
  reloading: boolean;
  onReload: () => void;
  onBack: () => void;
  onSaved: (patch: Partial<DiscordServerModule>) => void;
}) {
  const t = useT();
  const [data, setData] = useState(m.data);
  const [error, setError] = useState<{ message: string; stale: boolean } | null>(null);
  const [pending, start] = useTransition();
  const changed = useMemo(() => changedSettings(m.fields, m.data, data), [m, data]);
  const dirty = Object.keys(changed).length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const ctx: FieldContext = {
    channels: server.channels,
    roles: server.roles,
    disabled: pending || reloading,
    moreUrl,
  };
  const set = (key: string) => (v: unknown) => setData((d) => ({ ...d, [key]: v }));
  const save = (alsoTurnOn: boolean) =>
    start(async () => {
      setError(null);
      const res = await saveDiscordServer(groupId, m.key, {
        ...(dirty ? { data: changed } : {}),
        ...(alsoTurnOn ? { enabled: true } : {}),
        version: m.version,
      });
      if (res.ok) {
        onSaved(res.saved);
        onBack();
      } else
        setError({ message: friendlyError(m.fields, res.message), stale: res.code === "stale" });
    });
  const back = () => {
    if (!dirty || window.confirm(t("Leave without saving your changes?"))) onBack();
  };

  // Some features split one long list of tick boxes over cards.
  const sectionKeys = new Set(m.sections.map((s) => s.key));
  const sectioned = (f: (typeof m.fields)[number]) =>
    (f.section && sectionKeys.has(f.section)) ||
    f.options?.some((o) => o.section && sectionKeys.has(o.section));
  const rest = m.fields.filter((f) => !sectioned(f));

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={back}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          ← {t("All features")}
        </button>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="text-osrs-gold text-lg font-semibold">{m.label}</h2>
          <Badge variant={m.enabled ? "green" : "neutral"} size="sm">
            {m.enabled ? t("On") : t("Off")}
          </Badge>
        </div>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">{m.description}</p>
      </div>

      <BlockedRolesNote fields={m.fields} roles={server.roles} />
      {m.sections.map((s) => (
        <fieldset key={s.key} className="border-osrs-bronze/30 space-y-4 rounded-lg border p-4">
          <legend className="text-osrs-gold px-1.5 text-sm font-semibold">{s.label}</legend>
          {s.description && <p className="text-osrs-parchment-dark/60 text-xs">{s.description}</p>}
          {m.fields.map((f) => {
            if (f.section === s.key)
              return (
                <SettingField
                  key={f.key}
                  field={f}
                  value={data[f.key]}
                  onChange={set(f.key)}
                  ctx={ctx}
                />
              );
            const options = f.options?.filter((o) => o.section === s.key) ?? [];
            return options.length > 0 ? (
              <OptionChecks
                key={f.key}
                options={options}
                value={data[f.key]}
                onChange={set(f.key)}
                ctx={ctx}
              />
            ) : null;
          })}
        </fieldset>
      ))}
      {rest.map((f) => (
        <SettingField key={f.key} field={f} value={data[f.key]} onChange={set(f.key)} ctx={ctx} />
      ))}

      {error && (
        <Alert>
          {error.message}{" "}
          {error.stale && (
            <button type="button" className="underline" disabled={reloading} onClick={onReload}>
              {t("Load the latest")}
            </button>
          )}
        </Alert>
      )}
      <div className="border-osrs-bronze/20 flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" disabled={!dirty || ctx.disabled} onClick={() => save(false)}>
          {pending ? t("Saving…") : t("Save")}
        </Button>
        {!m.enabled && (
          <Button
            type="button"
            variant="secondary"
            disabled={ctx.disabled}
            onClick={() => save(true)}
          >
            {dirty ? t("Save and turn on") : t("Turn on")}
          </Button>
        )}
        {moreUrl && (
          <a
            href={moreUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright ml-auto text-xs underline"
          >
            {t("Open on GuildTracker")}
          </a>
        )}
      </div>
    </div>
  );
}

/** Why the settings can't be shown yet and what to do about it. Shared with the
 * "Applications" tab. */
export function NotReady({
  groupId,
  server,
  busy,
  onRetry,
}: {
  groupId: number;
  server: Pick<DiscordServer, "state" | "connect_url">;
  busy: boolean;
  onRetry: () => void;
}) {
  const t = useT();
  const link = (href: string | null, label: string, external = true) =>
    href && (
      <a
        href={href}
        className={buttonVariants({ variant: "primary", size: "sm" })}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {label}
      </a>
    );
  let title = "";
  let hint = "";
  let action: React.ReactNode = null;
  switch (server.state) {
    case "no_server":
      title = t("No Discord server set");
      hint = t("Set your clan's Discord server first, then come back here.");
      action = link(`/groups/${groupId}/settings`, t("Open settings"), false);
      break;
    case "not_connected":
      title = t("GuildTracker isn't connected");
      hint = t(
        "GuildTracker is a free Discord bot from the same team. Add it to your Discord server, then press Connect next to The DropTracker.",
      );
      action = link(server.connect_url, t("Connect GuildTracker"));
      break;
    case "bot_missing":
      title = t("GuildTracker is no longer in your Discord server");
      hint = t("Add it back to change its settings.");
      action = link(server.connect_url, t("Open GuildTracker"));
      break;
    case "not_allowed":
      title = t("Changing settings from here is off");
      hint = t(
        'On GuildTracker\'s Integrations page, turn on "Change settings from DropTracker" for this server.',
      );
      action = link(server.connect_url, t("Open GuildTracker"));
      break;
    case "not_manager":
      title = t("You need Manage Server on Discord");
      hint = t(
        "Only people with the Manage Server permission in this clan's Discord server can see or change these settings.",
      );
      break;
    case "cannot_verify":
      title = t("Discord didn't answer");
      hint = t("We couldn't check your Discord permissions. Try again in a moment.");
      break;
    default:
      title = t("GuildTracker isn't answering right now");
      hint = t("Your server's settings are unchanged. Try again in a moment.");
  }
  return (
    <EmptyState
      title={title}
      hint={hint}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {action}
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onRetry}>
            {t("Check again")}
          </Button>
        </div>
      }
    />
  );
}
