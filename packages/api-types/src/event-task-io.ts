import { z } from "zod";

/**
 * Event task import/export (spreadsheet CSV) — mirrors the backend's
 * `web_api/event_task_io.py` (the format) and `routes/event_task_io.py`.
 */

/** `GET /event-tasks/import-format`: the import screen's guide. */
export const TaskImportFormatSchema = z.object({
  columns: z.array(
    z.object({
      key: z.string(),
      aliases: z.array(z.string()).default([]),
      help: z.string(),
      required: z.boolean().default(false),
    }),
  ),
  types: z.array(
    z.object({ type: z.string(), name: z.string(), aliases: z.array(z.string()).default([]) }),
  ),
  examples: z.array(z.record(z.string(), z.string())).default([]),
  template_csv: z.string(),
  max_rows: z.number().int(),
  max_bytes: z.number().int(),
});
export type TaskImportFormat = z.infer<typeof TaskImportFormatSchema>;

/** `GET /events/{id}/tasks/export`. */
export const TaskExportSchema = z.object({
  filename: z.string(),
  csv: z.string(),
  count: z.number().int(),
});
export type TaskExport = z.infer<typeof TaskExportSchema>;

export const TASK_IMPORT_ROW_STATUSES = ["ok", "duplicate", "error"] as const;

/** `POST /events/{id}/tasks/import`: a preview (`applied: false`) or the result. */
export const TaskImportResultSchema = z.object({
  rows: z.array(
    z.object({
      line: z.number().int(),
      label: z.string(),
      type: z.string(),
      status: z.enum(TASK_IMPORT_ROW_STATUSES),
      message: z.string().nullable(),
    }),
  ),
  summary: z.object({ ok: z.number().int(), duplicate: z.number().int(), error: z.number().int() }),
  created: z.number().int(),
  applied: z.boolean(),
  ignored_columns: z.array(z.string()).default([]),
});
export type TaskImportResult = z.infer<typeof TaskImportResultSchema>;
