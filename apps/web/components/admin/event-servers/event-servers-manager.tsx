"use client";

/**
 * /admin/event-servers (web184a): Discord servers the staff run for global
 * events, like the DropTracker Invitational. No group owns them. "Use for an
 * event" points a global event's Discord settings at the server and gives every
 * team a role and a private channel there; the roles follow each team's roster.
 */
import { useState, useTransition } from "react";
import { Alert, Badge, Button, Card, EmptyState, Input, Select } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import {
  EVENT_SERVER_CHANNEL_KEYS,
  type EventServer,
  type EventServerChannelKey,
  type EventServersListing,
} from "@/lib/event-servers";
import {
  applyEventServer,
  removeEventServer,
  saveEventServer,
} from "@/app/(site)/(admin)/admin/event-servers/actions";

const LABELS: Record<EventServerChannelKey, { label: string; hint: string }> = {
  welcome: { label: "Welcome", hint: "Rules and the role button" },
  news: { label: "News", hint: "Your own posts" },
  announcements: { label: "Event announcements", hint: "Start, end and big moments" },
  leaderboard: { label: "Standings", hint: "The live standings message" },
  completions: { label: "Drop feed", hint: "Drops and tasks that count" },
  admin: { label: "Staff channel", hint: "Reviews and sync problems" },
  team_category: { label: "Team category", hint: "Where each team's private channel goes" },
  register: { label: "Registration", hint: "Clan leaders ask to join here" },
  clan_staff: { label: "Clan staff", hint: "Every clan's Staff role and Event Staff can see it" },
};

function ServerCard({
  server,
  events,
  onChange,
  onError,
}: {
  server: EventServer;
  events: EventServersListing["events"];
  onChange: (d: EventServersListing) => void;
  onError: (msg: string | null) => void;
}) {
  const [pending, start] = useTransition();
  const [name, setName] = useState(server.name);
  const [voice, setVoice] = useState(server.team_voice);
  const [staffRole, setStaffRole] = useState(server.staff_role_id ?? "");
  const [channels, setChannels] = useState<Record<string, string>>(
    Object.fromEntries(EVENT_SERVER_CHANNEL_KEYS.map((k) => [k, server.channels[k] ?? ""])),
  );
  const [eventId, setEventId] = useState<string>("");
  const [notice, setNotice] = useState<string | null>(null);

  const run = (fn: () => Promise<EventServersListing>, done?: string) =>
    start(async () => {
      try {
        onChange(await fn());
        onError(null);
        setNotice(done ?? null);
      } catch (err) {
        onError(getErrorMessage(err));
        setNotice(null);
      }
    });

  const save = () =>
    run(
      () =>
        saveEventServer(server.guild_id, {
          name: name.trim(),
          team_voice: voice,
          staff_role_id: staffRole.trim() || null,
          channels: Object.fromEntries(
            EVENT_SERVER_CHANNEL_KEYS.map((k) => [k, channels[k]?.trim() || null]),
          ),
        }),
      "Saved.",
    );

  const using = events.filter((e) => e.discord_guild_id === server.guild_id);
  const chosen = events.find((e) => String(e.id) === eventId);

  return (
    <Card
      header={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-osrs-gold font-semibold">{server.name}</span>
            {server.bot_in_guild ? (
              <Badge variant="green">Bot is in the server</Badge>
            ) : (
              <Badge variant="red">Bot not in the server</Badge>
            )}
          </div>
          <span className="text-osrs-parchment-dark/50 font-mono text-xs">{server.guild_id}</span>
        </div>
      }
    >
      <div className="space-y-5 text-sm">
        <div className="space-y-2">
          <h3 className="text-osrs-parchment font-medium">Use for an event</h3>
          <p className="text-osrs-parchment-dark/70">
            Points a global event&apos;s Discord messages at this server, and gives every team a role
            and a private channel in the team category. Players get their role once they&apos;re on
            their team&apos;s roster and in the server.
          </p>
          {using.length > 0 && (
            <p className="text-osrs-parchment-dark/70">
              Running here:{" "}
              {using.map((e) => (
                <span key={e.id} className="text-osrs-parchment mr-2">
                  {e.name} ({e.status})
                </span>
              ))}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              aria-label="Global event"
              className="w-72"
            >
              <option value="">Pick a global event…</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.status})
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              disabled={pending || !chosen}
              onClick={() => {
                if (!chosen) return;
                const ask =
                  chosen.discord_guild_id && chosen.discord_guild_id !== server.guild_id
                    ? `${chosen.name} already posts to another server. Move it to ${server.name}?`
                    : `Run ${chosen.name} in ${server.name}?`;
                if (window.confirm(ask))
                  run(
                    () => applyEventServer(server.guild_id, chosen.id),
                    `${chosen.name} now runs in ${server.name}. Team roles and channels appear within a minute.`,
                  );
              }}
            >
              Use for this event
            </Button>
          </div>
          {events.length === 0 && (
            <p className="text-osrs-parchment-dark/50 text-xs">
              No global events in draft or running. Create one under Events first.
            </p>
          )}
        </div>

        <div className="space-y-3">
          <h3 className="text-osrs-parchment font-medium">Channels</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {EVENT_SERVER_CHANNEL_KEYS.map((k) => (
              <label key={k} className="space-y-1">
                <span className="text-osrs-parchment-dark/60 block text-xs">
                  {LABELS[k].label}
                  {server.channel_names[k] ? (
                    <span className="text-osrs-parchment ml-1">#{server.channel_names[k]}</span>
                  ) : null}
                  <span className="text-osrs-parchment-dark/40 ml-1">· {LABELS[k].hint}</span>
                </span>
                <Input
                  value={channels[k] ?? ""}
                  onChange={(e) => setChannels({ ...channels, [k]: e.target.value })}
                  inputMode="numeric"
                  placeholder="Channel id"
                  className="font-mono"
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">Name</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} className="w-64" />
            </label>
            <label className="space-y-1">
              <span className="text-osrs-parchment-dark/60 block text-xs">
                Staff role
                {server.staff_role_name ? (
                  <span className="text-osrs-parchment ml-1">@{server.staff_role_name}</span>
                ) : null}
                <span className="text-osrs-parchment-dark/40 ml-1">· Approves clans that ask to join</span>
              </span>
              <Input
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value)}
                inputMode="numeric"
                placeholder="Role id"
                className="w-56 font-mono"
              />
            </label>
            <label className="text-osrs-parchment-dark/80 flex items-center gap-2 pb-2">
              <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
              Voice channel for each team too
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={save}>
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                if (window.confirm(`Forget ${server.name}? Events already running there keep their settings.`))
                  run(() => removeEventServer(server.guild_id));
              }}
            >
              Remove
            </Button>
          </div>
        </div>
        {notice && <Alert variant="success">{notice}</Alert>}
      </div>
    </Card>
  );
}

export function EventServersManager({ initial }: { initial: EventServersListing }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="min-w-0 space-y-6">
      <header className="max-w-2xl">
        <h2 className="text-osrs-gold text-xl font-semibold">Event servers</h2>
        <p className="text-osrs-parchment-dark/70 mt-1 text-sm">
          Discord servers we run for global events. They aren&apos;t groups: pick one for a global event
          and every team gets its own role and private channel there.
        </p>
      </header>
      {error && <Alert variant="error">{error}</Alert>}
      {data.servers.length === 0 ? (
        <EmptyState
          title="No event servers"
          hint="Set one up with scripts/setup_event_server.py, which lays out the channels and registers it here."
        />
      ) : (
        data.servers.map((s) => (
          <ServerCard key={s.guild_id} server={s} events={data.events} onChange={setData} onError={setError} />
        ))
      )}
    </div>
  );
}
