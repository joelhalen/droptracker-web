"use client";

/**
 * Task import/export (spreadsheet CSV). Leaders move tasks between events, or
 * build them in Google Sheets / Excel, one task per row. The format is the
 * backend's (disc web_api/event_task_io.py); the guide below is read from it,
 * so the help text always matches what the import accepts.
 *
 * Import is two steps: choose a file and see every row checked (add /
 * already in the event / problem, with the reason), then add the rows that
 * passed. Nothing is written until the leader confirms.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import type { TaskImportFormat, TaskImportResult } from "@droptracker/api-types";
import { Alert, Button } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import {
  exportEventTasks,
  fetchTaskImportFormat,
  importEventTasks,
} from "@/app/(site)/(admin)/groups/[id]/events/actions";

/** Save text as a file in the browser. */
export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The "Export" button: the event's tasks as a CSV file. */
export function EventTaskExportButton({
  groupId,
  eventId,
  className,
}: {
  groupId: number | null;
  eventId: number;
  className?: string;
}) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={className}
        title={t("Download this event's tasks as a spreadsheet (CSV)")}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await exportEventTasks(groupId, eventId);
            if (res.ok) downloadText(res.file.filename, res.file.csv);
            else setError(res.error);
          })
        }
      >
        {pending ? t("Exporting…") : t("Export")}
      </button>
      {error && <span className="text-xs text-red-300">{error}</span>}
    </>
  );
}

/** The byte-order mark the backend puts first so Excel reads UTF-8. */
const BOM = new RegExp("^\\uFEFF");

const STATUS_STYLE: Record<string, string> = {
  ok: "bg-green-900/40 text-green-200",
  duplicate: "bg-osrs-surface-3 text-osrs-parchment-dark/80",
  error: "bg-red-900/40 text-red-200",
};

export function EventTaskImportPanel({
  groupId,
  eventId,
  onImported,
  onClose,
}: {
  groupId: number | null;
  eventId: number;
  /** Called after tasks were added, so the manager re-reads the event. */
  onImported: (created: number) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [format, setFormat] = useState<TaskImportFormat | null>(null);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<TaskImportResult | null>(null);
  const [done, setDone] = useState<TaskImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(true);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    fetchTaskImportFormat(groupId).then((res) => {
      if (!live) return;
      if (res.ok) setFormat(res.format);
      else setError(res.error);
    });
    return () => {
      live = false;
    };
  }, [groupId]);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setDone(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const check = (name: string, text: string) => {
    setFile({ name, text });
    setPreview(null);
    setDone(null);
    setError(null);
    start(async () => {
      const res = await importEventTasks(groupId, eventId, text, false);
      if (res.ok) {
        setPreview(res.result);
        setShowGuide(false);
      } else setError(res.error);
    });
  };

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    if (format && picked.size > format.max_bytes) {
      setError(t("That file is too large. Keep it under {kb} KB.", { kb: Math.floor(format.max_bytes / 1000) }));
      return;
    }
    if (/\.(xlsx|xls|ods|numbers)$/i.test(picked.name)) {
      setError(t("Save the spreadsheet as CSV first (File → Download → CSV in Google Sheets, or Save As → CSV UTF-8 in Excel)."));
      return;
    }
    check(picked.name, await picked.text());
  };

  const apply = () => {
    if (!file) return;
    start(async () => {
      const res = await importEventTasks(groupId, eventId, file.text, true);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDone(res.result);
      setPreview(null);
      if (res.result.created) onImported(res.result.created);
    });
  };

  const typeNames = format?.types.map((x) => x.name).join(", ");

  return (
    <div className="border-osrs-gold/30 bg-osrs-brown-dark/30 grid gap-4 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h4 className="text-osrs-gold text-sm font-semibold">{t("Import tasks from a spreadsheet")}</h4>
        <button type="button" onClick={onClose} className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm">
          {t("Close")}
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      {done ? (
        <div className="space-y-3">
          <Alert variant="success">
            {done.created === 1
              ? t("Added 1 task to the event.")
              : t("Added {count} tasks to the event.", { count: done.created })}
            {done.summary.duplicate + done.summary.error > 0 &&
              " " +
                t("{count} rows were skipped.", { count: done.summary.duplicate + done.summary.error })}
          </Alert>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={reset}>
              {t("Import another file")}
            </Button>
            <Button size="sm" variant="secondary" onClick={onClose}>
              {t("Done")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <ol className="text-osrs-parchment-dark/85 list-decimal space-y-1 pl-5 text-sm">
            <li>
              {t("Download the template, or export tasks from another event.")}{" "}
              {format && (
                <button
                  type="button"
                  className="text-osrs-gold-bright underline"
                  onClick={() => downloadText("droptracker-tasks-template.csv", format.template_csv)}
                >
                  {t("Download template")}
                </button>
              )}
            </li>
            <li>{t("Fill in one task per row in Google Sheets or Excel, then save it as CSV.")}</li>
            <li>{t("Choose the file here. You'll see every row checked before anything is added.")}</li>
          </ol>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv,.tsv,text/tab-separated-values,.txt"
              className="hidden"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            <Button size="sm" variant="secondary" onClick={() => inputRef.current?.click()} loading={pending && !preview}>
              {file ? t("Choose another file") : t("Choose CSV file")}
            </Button>
            {file && <span className="text-osrs-parchment-dark/70 text-sm">{file.name}</span>}
          </div>

          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-1 ${STATUS_STYLE.ok}`}>
                  {t("{count} ready to add", { count: preview.summary.ok })}
                </span>
                {preview.summary.duplicate > 0 && (
                  <span className={`rounded-full px-2.5 py-1 ${STATUS_STYLE.duplicate}`}>
                    {t("{count} already in the event", { count: preview.summary.duplicate })}
                  </span>
                )}
                {preview.summary.error > 0 && (
                  <span className={`rounded-full px-2.5 py-1 ${STATUS_STYLE.error}`}>
                    {t("{count} with problems", { count: preview.summary.error })}
                  </span>
                )}
              </div>
              {preview.ignored_columns.length > 0 && (
                <p className="text-osrs-parchment-dark/60 text-xs">
                  {t("Ignored columns we don't use: {names}.", { names: preview.ignored_columns.join(", ") })}
                </p>
              )}
              <div className="border-osrs-bronze/25 max-h-96 overflow-auto rounded border">
                <table className="w-full text-sm">
                  <thead className="bg-osrs-surface-2 text-osrs-parchment-dark/70 sticky top-0 text-left text-xs">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">{t("Line")}</th>
                      <th className="px-2 py-1.5 font-medium">{t("Task")}</th>
                      <th className="px-2 py-1.5 font-medium">{t("Type")}</th>
                      <th className="px-2 py-1.5 font-medium">{t("Result")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row) => (
                      <tr key={row.line} className="border-osrs-bronze/15 border-t align-top">
                        <td className="text-osrs-parchment-dark/60 px-2 py-1.5 tabular-nums">{row.line}</td>
                        <td className="px-2 py-1.5">{row.label || <em className="opacity-60">{t("(no label)")}</em>}</td>
                        <td className="text-osrs-parchment-dark/70 px-2 py-1.5 text-xs">{row.type}</td>
                        <td className="px-2 py-1.5">
                          <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS_STYLE[row.status]}`}>
                            {row.status === "ok" ? t("Will add") : row.status === "duplicate" ? t("Already in event") : t("Problem")}
                          </span>
                          {row.message && <div className="text-osrs-parchment-dark/75 mt-1 text-xs">{row.message}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" onClick={apply} loading={pending} disabled={preview.summary.ok === 0}>
                  {preview.summary.ok === 1 ? t("Add 1 task") : t("Add {count} tasks", { count: preview.summary.ok })}
                </Button>
                {preview.summary.error > 0 && preview.summary.ok > 0 && (
                  <span className="text-osrs-parchment-dark/60 text-xs">
                    {t("Rows with problems are skipped. Fix them in the file and import it again to add them.")}
                  </span>
                )}
              </div>
            </div>
          )}

          <div>
            <button
              type="button"
              className="text-osrs-gold-bright text-sm underline"
              onClick={() => setShowGuide((v) => !v)}
            >
              {showGuide ? t("Hide the file format") : t("Show the file format")}
            </button>
            {showGuide && format && (
              <div className="mt-3 space-y-3">
                <p className="text-osrs-parchment-dark/75 text-sm">
                  {t("The first row holds the column names. Only label and type are required; leave any other cell empty when it doesn't apply. Up to {max} tasks per file.", { max: format.max_rows })}
                </p>
                <div className="border-osrs-bronze/25 overflow-x-auto rounded border">
                  <table className="w-full text-sm">
                    <thead className="bg-osrs-surface-2 text-osrs-parchment-dark/70 text-left text-xs">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">{t("Column")}</th>
                        <th className="px-2 py-1.5 font-medium">{t("What goes in it")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {format.columns.map((col) => (
                        <tr key={col.key} className="border-osrs-bronze/15 border-t align-top">
                          <td className="px-2 py-1.5 font-mono text-xs whitespace-nowrap">
                            {col.key}
                            {col.required && <span className="text-osrs-gold-bright"> *</span>}
                          </td>
                          <td className="text-osrs-parchment-dark/85 px-2 py-1.5">{col.help}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {typeNames && (
                  <p className="text-osrs-parchment-dark/70 text-xs">
                    {t("Task types: {names}.", { names: typeNames })}
                  </p>
                )}
                <div>
                  <div className="text-osrs-parchment-dark/70 mb-1 text-xs">{t("Example rows")}</div>
                  <pre className="bg-osrs-surface-1 border-osrs-bronze/25 overflow-x-auto rounded border p-2 text-xs leading-relaxed">
                    {format.template_csv.replace(BOM, "")}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
