"use client";

/**
 * Dev-tracker inbox: community reports grouped by what they still need.
 * Every action posts to the backend and swaps in the returned row; the
 * backend re-derives the state, so the row moves section on its own.
 */
import { useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { Alert, Badge, Button, EmptyState, Input, fieldInputClass } from "@/components/ui";
import {
  INBOX_STATES,
  INBOX_STATE_HINTS,
  INBOX_STATE_LABELS,
  daysSince,
  inboxItemHref,
  inboxWaitingSince,
  type DevInbox,
  type DevInboxAction,
  type DevInboxItem,
  type InboxState,
} from "@/lib/dev-tracker";
import { inboxAction, inboxProjectTasks } from "@/app/(site)/(admin)/admin/projects/actions";

type ProjectOption = { id: number; name: string };

const OPEN_STATES = INBOX_STATES.filter((s) => s !== "resolved");

const KIND_TONE = { ticket: "sky", bug: "red", suggestion: "gold" } as const;

function waitingLabel(item: DevInboxItem): string {
  const days = daysSince(inboxWaitingSince(item));
  if (days === null) return "";
  return days === 0 ? "today" : `${days}d`;
}

export function DevInboxView({ inbox, projects }: { inbox: DevInbox; projects: ProjectOption[] }) {
  const [items, setItems] = useState(inbox.items);
  // Rows resolved in this visit stay listed (collapsed, with Reopen) so a
  // misclick is recoverable without a trip to the database.
  const replace = (updated: DevInboxItem) =>
    setItems((list) => list.map((i) => (i.id === updated.id ? updated : i)));

  const open = items.filter((i) => i.state !== "resolved");
  const resolvedNow = items.filter((i) => i.state === "resolved");

  return (
    <div className="space-y-8">
      <div className="text-osrs-parchment-dark/60 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {OPEN_STATES.map((s) => (
          <span key={s}>
            {INBOX_STATE_LABELS[s]}:{" "}
            <span className="text-osrs-gold">{open.filter((i) => i.state === s).length}</span>
          </span>
        ))}
        {inbox.last_sync && (
          <span className="ml-auto">
            Synced {new Date(inbox.last_sync).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
          </span>
        )}
      </div>

      {open.length === 0 && (
        <EmptyState title="Inbox zero" hint="Nothing is waiting on a reply, a decision or a follow-up." />
      )}

      {OPEN_STATES.map((state) => {
        const rows = open
          .filter((i) => i.state === state)
          .sort((a, b) => (daysSince(inboxWaitingSince(b)) ?? 0) - (daysSince(inboxWaitingSince(a)) ?? 0));
        if (rows.length === 0) return null;
        return (
          <section key={state} className="space-y-2">
            <div>
              <h2 className="text-osrs-gold text-sm font-semibold">
                {INBOX_STATE_LABELS[state]} ({rows.length})
              </h2>
              <p className="text-osrs-parchment-dark/50 text-xs">{INBOX_STATE_HINTS[state]}</p>
            </div>
            <ul className="space-y-2">
              {rows.map((item) => (
                <InboxRow key={item.id} item={item} projects={projects} onChange={replace} />
              ))}
            </ul>
          </section>
        );
      })}

      {resolvedNow.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-osrs-parchment-dark/60 text-sm font-semibold">
            Resolved just now ({resolvedNow.length})
          </h2>
          <ul className="space-y-2">
            {resolvedNow.map((item) => (
              <InboxRow key={item.id} item={item} projects={projects} onChange={replace} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Panel = null | "promote" | "link" | "fixed" | "close";

function InboxRow({
  item,
  projects,
  onChange,
}: {
  item: DevInboxItem;
  projects: ProjectOption[];
  onChange: (updated: DevInboxItem) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [projectId, setProjectId] = useState<number | null>(projects[0]?.id ?? null);
  const [linkTasks, setLinkTasks] = useState<{ id: number; title: string; status: string }[] | null>(null);
  const [linkTaskId, setLinkTaskId] = useState<number | null>(null);
  const [fixRef, setFixRef] = useState("");
  const [note, setNote] = useState("");

  const run = (action: DevInboxAction) =>
    startTransition(async () => {
      setError(null);
      try {
        onChange(await inboxAction(item.id, action));
        setPanel(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "That didn't save.");
      }
    });

  const loadTasks = (pid: number) => {
    setProjectId(pid);
    setLinkTasks(null);
    setLinkTaskId(null);
    startTransition(async () => {
      try {
        const tasks = await inboxProjectTasks(pid);
        setLinkTasks(tasks);
        setLinkTaskId(tasks[0]?.id ?? null);
      } catch (err) {
        setLinkTasks([]);
        setError(err instanceof Error ? err.message : "Couldn't load that project's tasks.");
      }
    });
  };

  const state: InboxState = item.state;
  const resolved = state === "resolved";
  const toggle = (p: Exclude<Panel, null>) => setPanel((cur) => (cur === p ? null : p));

  return (
    <li className="border-osrs-bronze/30 bg-osrs-surface-1/60 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={KIND_TONE[item.kind]}>
          {item.kind} #{item.ref_id}
        </Badge>
        <Link
          href={inboxItemHref(item) as Route}
          target="_blank"
          className={`min-w-0 flex-1 truncate font-medium hover:underline ${
            resolved ? "text-osrs-parchment-dark/60" : "text-osrs-parchment"
          }`}
        >
          {item.title}
        </Link>
        {!resolved && <span className="text-osrs-parchment-dark/60 text-xs">{waitingLabel(item)}</span>}
      </div>

      <div className="text-osrs-parchment-dark/50 mt-1 flex flex-wrap gap-x-3 text-xs">
        {item.reporter && <span>from {item.reporter}</span>}
        {!item.source_open && <span>· {item.kind === "ticket" ? "ticket closed" : "thread archived"}</span>}
        {item.fix_ref && <span>· fix {item.fix_ref}</span>}
        {item.task && (
          <span>
            · task{" "}
            <Link
              href={`/admin/projects/${item.task.project_id}` as Route}
              className="text-osrs-gold hover:underline"
            >
              {item.task.title}
            </Link>{" "}
            ({item.task.status.replace("_", " ")})
          </span>
        )}
        {item.resolution && (
          <span>
            · closed as {item.resolution.replace("_", " ")}
            {item.resolution_note ? `: ${item.resolution_note}` : ""}
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {resolved ? (
          item.resolution && (
            <Button variant="secondary" size="sm" loading={pending} onClick={() => run({ action: "reopen" })}>
              Reopen
            </Button>
          )
        ) : (
          <>
            {(state === "awaiting_reply" || state === "fixed_unannounced") && (
              <Button
                variant="secondary"
                size="sm"
                loading={pending}
                onClick={() => run({ action: "ack" })}
                title="Nothing more to say to the reporter (e.g. their last message was a thank-you)"
              >
                No reply needed
              </Button>
            )}
            {!item.fixed_at && (
              <Button variant="secondary" size="sm" onClick={() => toggle("fixed")}>
                Mark fixed
              </Button>
            )}
            {!item.task && (
              <>
                <Button variant="secondary" size="sm" onClick={() => toggle("promote")}>
                  Make a task
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (panel !== "link" && projectId !== null) loadTasks(projectId);
                    toggle("link");
                  }}
                >
                  Link task
                </Button>
              </>
            )}
            {item.task && (
              <Button variant="secondary" size="sm" loading={pending} onClick={() => run({ action: "unlink" })}>
                Unlink task
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => toggle("close")}>
              Close…
            </Button>
          </>
        )}
      </div>

      {panel === "promote" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {projects.length === 0 ? (
            <span className="text-osrs-parchment-dark/60 text-xs">No active projects to add it to.</span>
          ) : (
            <>
              <select
                className={fieldInputClass}
                value={projectId ?? ""}
                onChange={(e) => setProjectId(Number(e.target.value))}
                aria-label="Project"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                loading={pending}
                disabled={projectId === null}
                onClick={() => projectId !== null && run({ action: "promote", project_id: projectId })}
              >
                Create task
              </Button>
            </>
          )}
        </div>
      )}

      {panel === "link" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {projects.length === 0 ? (
            <span className="text-osrs-parchment-dark/60 text-xs">No active projects.</span>
          ) : (
            <>
              <select
                className={fieldInputClass}
                value={projectId ?? ""}
                onChange={(e) => loadTasks(Number(e.target.value))}
                aria-label="Project"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {linkTasks === null ? (
                <span className="text-osrs-parchment-dark/60 text-xs">Loading tasks…</span>
              ) : linkTasks.length === 0 ? (
                <span className="text-osrs-parchment-dark/60 text-xs">This project has no tasks.</span>
              ) : (
                <>
                  <select
                    className={fieldInputClass}
                    value={linkTaskId ?? ""}
                    onChange={(e) => setLinkTaskId(Number(e.target.value))}
                    aria-label="Task"
                  >
                    {linkTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.status.replace("_", " ")})
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    loading={pending}
                    disabled={linkTaskId === null}
                    onClick={() => linkTaskId !== null && run({ action: "link", task_id: linkTaskId })}
                  >
                    Link
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {panel === "fixed" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input
            value={fixRef}
            onChange={(e) => setFixRef(e.target.value)}
            placeholder="Commit or note (optional)"
          />
          <Button
            size="sm"
            loading={pending}
            onClick={() => run({ action: "fixed", fix_ref: fixRef.trim() || null })}
          >
            Record fix
          </Button>
        </div>
      )}

      {panel === "close" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why (optional)" />
          {(
            [
              ["done", "Done"],
              ["wontfix", "Won't do"],
              ["no_action", "No action needed"],
            ] as const
          ).map(([resolution, label]) => (
            <Button
              key={resolution}
              size="sm"
              variant="secondary"
              loading={pending}
              onClick={() => run({ action: "resolve", resolution, note: note.trim() || null })}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      {error && (
        <div className="mt-2">
          <Alert variant="error">{error}</Alert>
        </div>
      )}
    </li>
  );
}
