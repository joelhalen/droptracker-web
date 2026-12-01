/**
 * Internal dev tracker — shared types and Zod schemas (the contract).
 *
 * Backs the superadmin project/task board at `/admin/projects`: a lightweight
 * in-house Trello for tracking features (planned / in progress / done) with
 * per-task subtask checklists and Markdown notes. Codebase agents write the
 * same tables through the backend repo's `scripts/project_tracker.py` instead
 * of this UI, so anything rendered here may have been created outside it.
 *
 * See `web_api/routes/dev_tracker.py` for the backend contract.
 */
import { z } from "zod";

export const PROJECT_STATUSES = ["active", "completed", "archived"] as const;
export const TASK_STATUSES = ["planned", "in_progress", "blocked", "done"] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const DevSubtaskSchema = z.object({
  id: z.number().int(),
  task_id: z.number().int(),
  title: z.string(),
  done: z.boolean(),
  note: z.string().nullable(),
  order: z.number().int(),
  created_at: z.string().nullable(),
  completed_at: z.string().nullable(),
});
export type DevSubtask = z.infer<typeof DevSubtaskSchema>;

export const DevNoteSchema = z.object({
  id: z.number().int(),
  project_id: z.number().int(),
  task_id: z.number().int().nullable(),
  body_md: z.string(),
  author: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
});
export type DevNote = z.infer<typeof DevNoteSchema>;

export const DevTaskSchema = z.object({
  id: z.number().int(),
  project_id: z.number().int(),
  title: z.string(),
  body_md: z.string().nullable(),
  status: z.enum(TASK_STATUSES),
  completion_note: z.string().nullable(),
  order: z.number().int(),
  author: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  subtasks: DevSubtaskSchema.array(),
  notes: DevNoteSchema.array(),
});
export type DevTask = z.infer<typeof DevTaskSchema>;

const projectBase = {
  id: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.enum(PROJECT_STATUSES),
  completion_note: z.string().nullable(),
  order: z.number().int(),
  author: z.string().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  completed_at: z.string().nullable(),
};

/** List row: project fields + child counts, no tree. */
export const DevProjectSummarySchema = z.object({
  ...projectBase,
  counts: z.object({
    tasks_total: z.number().int(),
    tasks_done: z.number().int(),
    subtasks_total: z.number().int(),
    subtasks_done: z.number().int(),
    notes: z.number().int(),
  }),
});
export type DevProjectSummary = z.infer<typeof DevProjectSummarySchema>;

/** Detail: full tree. `notes` here are project-level only (task notes ride
 * inside their task). */
export const DevProjectDetailSchema = z.object({
  ...projectBase,
  tasks: DevTaskSchema.array(),
  notes: DevNoteSchema.array(),
});
export type DevProjectDetail = z.infer<typeof DevProjectDetailSchema>;

// --- Inbox: community reports tracked until dealt with AND answered -------
// State rules live in the backend's services/dev_inbox.py; the signals are
// filled in by a background sync, so nothing here is curated by hand.

export const INBOX_KINDS = ["ticket", "bug", "suggestion"] as const;
/** Ordered most-urgent first; the page renders its sections in this order. */
export const INBOX_STATES = [
  "awaiting_reply",
  "fixed_unannounced",
  "needs_decision",
  "in_progress",
  "waiting_on_reporter",
  "resolved",
] as const;
export const INBOX_RESOLUTIONS = ["done", "wontfix", "no_action"] as const;

export type InboxKind = (typeof INBOX_KINDS)[number];
export type InboxState = (typeof INBOX_STATES)[number];
export type InboxResolution = (typeof INBOX_RESOLUTIONS)[number];

export const DevInboxItemSchema = z.object({
  id: z.number().int(),
  source: z.string(),
  ref_id: z.number().int(),
  kind: z.enum(INBOX_KINDS),
  title: z.string(),
  reporter: z.string().nullable(),
  state: z.enum(INBOX_STATES),
  resolution: z.enum(INBOX_RESOLUTIONS).nullable(),
  resolution_note: z.string().nullable(),
  resolved_at: z.string().nullable(),
  fix_ref: z.string().nullable(),
  fixed_at: z.string().nullable(),
  acked_at: z.string().nullable(),
  opened_at: z.string().nullable(),
  last_reporter_at: z.string().nullable(),
  last_staff_at: z.string().nullable(),
  source_open: z.boolean(),
  message_count: z.number().int(),
  synced_at: z.string().nullable(),
  task: z
    .object({
      id: z.number().int(),
      title: z.string(),
      status: z.enum(TASK_STATUSES),
      project_id: z.number().int(),
      project_name: z.string().nullable(),
    })
    .nullable(),
});
export type DevInboxItem = z.infer<typeof DevInboxItemSchema>;

export const DevInboxSchema = z.object({
  items: DevInboxItemSchema.array(),
  counts: z.record(z.string(), z.number().int()),
  last_sync: z.string().nullable(),
});
export type DevInbox = z.infer<typeof DevInboxSchema>;

export type DevInboxAction =
  | { action: "ack" | "reopen" | "unlink" }
  | { action: "resolve"; resolution: InboxResolution; note?: string | null }
  | { action: "link"; task_id: number }
  | { action: "fixed"; fix_ref?: string | null }
  | { action: "promote"; project_id: number; title?: string | null };

export const INBOX_STATE_LABELS: Record<InboxState, string> = {
  awaiting_reply: "Awaiting your reply",
  fixed_unannounced: "Fixed, reporter not told",
  needs_decision: "Answered, nothing on record",
  in_progress: "In progress",
  waiting_on_reporter: "Waiting on the reporter",
  resolved: "Resolved",
};

export const INBOX_STATE_HINTS: Record<InboxState, string> = {
  awaiting_reply: "The reporter spoke last. Reply in the thread, or mark it as needing no reply.",
  fixed_unannounced:
    "A fix is on record (a commit citing it, or its task is done) and nobody has told the reporter since.",
  needs_decision:
    "You replied, but there is no fix, task or verdict. Make it a task, record the fix, or close it.",
  in_progress: "Linked to a task that is not done yet.",
  waiting_on_reporter: "Open tickets where staff spoke last.",
  resolved: "Nothing owed.",
};

/** Where the report lives on the site. */
export function inboxItemHref(item: Pick<DevInboxItem, "kind" | "ref_id">): string {
  return item.kind === "ticket" ? `/admin/tickets/${item.ref_id}` : `/suggestions/${item.ref_id}`;
}

/** Whole days since an ISO timestamp (0 for today or the future). */
export function daysSince(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  return Math.max(0, Math.floor((now.getTime() - then) / 86_400_000));
}

/** The timestamp an item has been waiting since, per state. */
export function inboxWaitingSince(item: DevInboxItem): string | null {
  if (item.state === "fixed_unannounced") return item.fixed_at;
  if (item.state === "waiting_on_reporter" || item.state === "needs_decision") {
    return item.last_staff_at ?? item.opened_at;
  }
  return item.last_reporter_at ?? item.opened_at;
}

// --- What the admin forms submit -----------------------------------------

export type DevProjectInput = {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
  completion_note?: string | null;
  order?: number;
};

export type DevTaskInput = {
  title?: string;
  body_md?: string | null;
  status?: TaskStatus;
  completion_note?: string | null;
  order?: number;
};

export type DevSubtaskInput = {
  title?: string;
  done?: boolean;
  note?: string | null;
  order?: number;
};

export type DevNoteInput = {
  body_md?: string;
  /** Create only: attach the note to a task within the project. */
  task_id?: number;
};

// --- Small display helpers (pure; safe anywhere) --------------------------

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  blocked: "Blocked",
  done: "Done",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};
