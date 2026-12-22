"use client";

/**
 * The clan admin "Applications" tab: tickets and applications on the clan's
 * Discord server, run by GuildTracker and set up here. Who may change what is
 * decided by the backend on every call.
 *
 * Wording rule: describe features only. Nothing here says API, app, key,
 * webhook or developer, and no em-dashes.
 */
import { useState, useTransition } from "react";
import type { Applications, TicketPanel } from "@droptracker/api-types";
import { Alert, Badge, Button } from "@/components/ui";
import { NotReady } from "@/components/discord-server/discord-server-settings";
import { fromTemplate, MAX_PANELS, TEMPLATES } from "@/lib/applications";
import { channelsFor } from "@/lib/discord-server";
import { useT } from "@/lib/i18n/areas/groups";
import {
  deletePanel,
  loadApplications,
  publishPanel,
  savePanel,
  setTicketsEnabled,
} from "@/app/(site)/(admin)/groups/[id]/applications/actions";
import { PanelEditor } from "./panel-editor";

type Notice = { tone: "error" | "success" | "info"; text: string };

export function ApplicationsSettings({
  groupId,
  initial,
}: {
  groupId: number;
  initial: Applications;
}) {
  const t = useT();
  const [data, setData] = useState(initial);
  const [editing, setEditing] = useState<TicketPanel | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();

  const fail = (text: string) => setNotice({ tone: "error", text });
  const put = (panel: TicketPanel) =>
    setData((d) => ({
      ...d,
      panels: d.panels.some((p) => p.id === panel.id)
        ? d.panels.map((p) => (p.id === panel.id ? panel : p))
        : [...d.panels, panel],
    }));

  const reload = () =>
    start(async () => {
      setNotice(null);
      const next = await loadApplications(groupId).catch(() => null);
      if (next?.available) setData(next);
      else fail(t("That didn't work. Please try again."));
    });

  if (data.state !== "ready")
    return (
      <div className="space-y-4">
        {notice && <Alert variant={notice.tone}>{notice.text}</Alert>}
        <NotReady groupId={groupId} server={data} busy={pending} onRetry={reload} />
      </div>
    );

  /** Post a saved panel, and say how that went. */
  const post = async (panel: TicketPanel) => {
    const res = await publishPanel(groupId, panel.id!);
    if (!res.ok) return fail(t("Saved, but not posted: {reason}", { reason: res.message }));
    const { status, error, message_id } = res.value;
    if (message_id) put({ ...panel, message_id });
    if (status === "failed")
      fail(
        t("Saved, but not posted: {reason}", {
          reason: error ?? t("Discord refused it. Check that GuildTracker can write in the channel."),
        }),
      );
    else if (status === "pending")
      setNotice({
        tone: "info",
        text: t("Saved. It will show up on Discord in a moment."),
      });
    else setNotice({ tone: "success", text: t("Posted on Discord.") });
  };

  /** Returns what to show in the editor, or null once it is saved. */
  const save = async (panel: TicketPanel, alsoPost: boolean): Promise<string | null> => {
    setNotice(null);
    const res = await savePanel(groupId, panel);
    if (!res.ok) return res.message;
    put(res.value);
    // From here on it exists: back to the list, so a retry can't make another.
    setEditing(null);
    if (alsoPost) await post(res.value);
    else setNotice({ tone: "success", text: t("{name} saved.", { name: res.value.title }) });
    return null;
  };

  if (editing)
    return (
      <PanelEditor
        groupId={groupId}
        initial={editing}
        server={data}
        onSave={save}
        onBack={() => setEditing(null)}
      />
    );

  const toggle = () =>
    start(async () => {
      setNotice(null);
      const enabled = !data.enabled;
      const res = await setTicketsEnabled(groupId, enabled);
      if (res.ok) setData((d) => ({ ...d, enabled }));
      else fail(res.message);
    });
  const remove = (panel: TicketPanel) => {
    if (
      !window.confirm(
        t("Delete {name}? Its message on Discord goes too. Tickets that are already open stay.", {
          name: panel.title,
        }),
      )
    )
      return;
    start(async () => {
      setNotice(null);
      const res = await deletePanel(groupId, panel.id!);
      if (res.ok) setData((d) => ({ ...d, panels: d.panels.filter((p) => p.id !== panel.id) }));
      else fail(res.message);
    });
  };
  const open = (panel: TicketPanel) => {
    setNotice(null);
    setEditing(panel);
  };
  const channels = channelsFor(data.channels, undefined);

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <p className="text-osrs-parchment-dark/70 text-sm">
          {data.account_questions
            ? t(
                "Let members apply or ask for help with a button on Discord. You choose the questions, and we fill in the ones about their account when we can.",
              )
            : t(
                "Let members apply or ask for help with a button on Discord. You choose the questions.",
              )}
        </p>
        <div className="border-osrs-bronze/30 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border p-4">
          <div className="min-w-0 flex-1 basis-60">
            <div className="flex items-center gap-2">
              <span className="text-osrs-parchment font-medium">{t("Tickets")}</span>
              <Badge variant={data.enabled ? "green" : "neutral"} size="sm">
                {data.enabled ? t("On") : t("Off")}
              </Badge>
            </div>
            <p className="text-osrs-parchment-dark/60 mt-0.5 text-sm">
              {data.enabled
                ? t("Members can use the buttons you've posted.")
                : t("Buttons you post do nothing until you turn this on.")}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant={data.enabled ? "ghost" : "primary"}
            disabled={pending}
            onClick={toggle}
          >
            {data.enabled ? t("Turn off") : t("Turn on")}
          </Button>
        </div>
        {notice && <Alert variant={notice.tone}>{notice.text}</Alert>}
      </div>

      {data.panels.length > 0 && (
        <section>
          <h2 className="text-osrs-gold text-lg font-semibold">{t("Your panels")}</h2>
          <p className="text-osrs-parchment-dark/60 mt-1 text-sm">
            {t("A panel is a message with one or more buttons.")}
          </p>
          <ul className="divide-osrs-bronze/20 border-osrs-bronze/30 mt-3 divide-y rounded-lg border">
            {data.panels.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex items-center gap-2">
                    <span className="text-osrs-parchment min-w-0 truncate font-medium">
                      {p.title}
                    </span>
                    <Badge variant={p.message_id ? "green" : "neutral"} size="sm">
                      {p.message_id ? t("Posted") : t("Not posted")}
                    </Badge>
                  </div>
                  <p className="text-osrs-parchment-dark/60 mt-0.5 truncate text-sm">
                    {channels.find((c) => c.id === p.channel_id)?.label ?? t("No channel")}
                    {" · "}
                    {p.types.map((x) => x.label).join(", ")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => remove(p)}
                    aria-label={t("Delete {name}", { name: p.title })}
                  >
                    {t("Delete")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() => open(p)}
                    aria-label={t("Edit {name}", { name: p.title })}
                  >
                    {t("Edit")}
                  </Button>
                  {!p.message_id && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={pending}
                      onClick={() => start(() => post(p))}
                      aria-label={t("Post {name}", { name: p.title })}
                    >
                      {t("Post")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="text-osrs-gold text-lg font-semibold">{t("New panel")}</h2>
        <p className="text-osrs-parchment-dark/60 mt-1 text-sm">
          {data.panels.length >= MAX_PANELS
            ? t("That's the most you can add")
            : t("Start from an example. You can change everything before it's posted.")}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              disabled={pending || data.panels.length >= MAX_PANELS}
              onClick={() => open(fromTemplate(tpl.key, data.account_questions))}
              className="border-osrs-bronze/30 hover:border-osrs-gold rounded-lg border p-4 text-left disabled:opacity-50"
            >
              <span className="text-osrs-parchment block font-medium">{t(tpl.label)}</span>
              <span className="text-osrs-parchment-dark/60 mt-0.5 block text-sm">
                {t(tpl.description)}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
