"use client";

/**
 * "Saved templates" management card for the events index pages — rename,
 * flip public/private, and delete the group's own event templates
 * ("Saving/Rerunning Events"). Creating events FROM templates lives in the
 * create form (EventTemplatePicker); saving one lives in the EventManager
 * header (EventTemplateSaver).
 */

import { useState, useTransition } from "react";
import type { EventTemplateSummary } from "@droptracker/api-types";
import { deleteEventTemplate, updateEventTemplate } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold rounded border px-2 py-1 text-sm outline-none";

export function EventTemplatesManager({
  groupId,
  initial,
  showHeading = true,
}: {
  groupId: number | null;
  initial: EventTemplateSummary[];
  /** Off when the caller already titles the section (the staff overview puts
   * templates in a collapsible with its own summary line). */
  showHeading?: boolean;
}) {
  const [templates, setTemplates] = useState(initial);
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const t = useT();

  if (!templates.length) return null;

  const patch = (id: number, changes: Partial<EventTemplateSummary>) =>
    setTemplates((prev) => prev.map((tpl) => (tpl.id === id ? { ...tpl, ...changes } : tpl)));

  const onRename = (tmpl: EventTemplateSummary) => {
    const name = renameValue.trim();
    if (!name || name === tmpl.name) {
      setRenamingId(null);
      return;
    }
    setError(null);
    startTransition(async () => {
      const before = tmpl.name;
      patch(tmpl.id, { name }); // optimistic + rollback
      setRenamingId(null);
      try {
        await updateEventTemplate(groupId, tmpl.id, { name });
      } catch (err) {
        patch(tmpl.id, { name: before });
        setError(getErrorMessage(err, t("Couldn't rename the template.")));
      }
    });
  };

  const onToggleVisibility = (tmpl: EventTemplateSummary) => {
    const next = tmpl.visibility === "public" ? ("private" as const) : ("public" as const);
    setError(null);
    startTransition(async () => {
      const before = tmpl.visibility;
      patch(tmpl.id, { visibility: next });
      try {
        await updateEventTemplate(groupId, tmpl.id, { visibility: next });
      } catch (err) {
        patch(tmpl.id, { visibility: before });
        setError(getErrorMessage(err, t("Couldn't change the template's visibility.")));
      }
    });
  };

  const onDelete = (tmpl: EventTemplateSummary) => {
    setError(null);
    startTransition(async () => {
      const before = templates;
      setTemplates((prev) => prev.filter((tpl) => tpl.id !== tmpl.id));
      setConfirmingDeleteId(null);
      try {
        await deleteEventTemplate(groupId, tmpl.id);
      } catch (err) {
        setTemplates(before);
        setError(getErrorMessage(err, t("Couldn't delete the template.")));
      }
    });
  };

  return (
    <section>
      {showHeading && (
        <h2 className="heading-rule text-osrs-gold mb-4 pb-1 text-lg font-semibold">
          {t("Saved templates")}
        </h2>
      )}
      <p className="text-osrs-parchment-dark/60 mb-3 text-xs">
        {t(
          "Reusable event structures saved from past events. Start one from the “New event” form; deleting a template never touches events created from it.",
        )}
      </p>
      {error && <p className="text-osrs-red mb-2 text-xs">{error}</p>}
      <ul className="divide-osrs-bronze/20 divide-y">
        {templates.map((tmpl) => (
          <li key={tmpl.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
            {renamingId === tmpl.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onRename(tmpl);
                }}
                className="flex flex-1 items-center gap-2"
              >
                <input
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  maxLength={120}
                  autoFocus
                  className={`${field} flex-1`}
                />
                <button
                  type="submit"
                  disabled={pending || !renameValue.trim()}
                  className="text-osrs-gold-bright text-xs hover:underline disabled:opacity-50"
                >
                  {t("Save")}
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingId(null)}
                  className="text-osrs-parchment-dark/60 text-xs hover:underline"
                >
                  {t("Cancel")}
                </button>
              </form>
            ) : (
              <>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{tmpl.name}</span>
                  <span className="text-osrs-parchment-dark/60 block text-xs">
                    {t.plural(tmpl.task_count, "{count} task", "{count} tasks")}
                    {tmpl.has_bingo
                      ? ` · ${t("{size}×{size} board", { size: tmpl.board_size })}`
                      : ""}
                    {tmpl.times_used ? ` · ${t("used {count}×", { count: tmpl.times_used })}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onToggleVisibility(tmpl)}
                  disabled={pending}
                  className={`rounded border px-1.5 py-0.5 text-[10px] uppercase disabled:opacity-50 ${
                    tmpl.visibility === "private"
                      ? "border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-gold"
                      : "border-osrs-gold/40 text-osrs-gold/90 hover:border-osrs-bronze"
                  }`}
                  title={
                    tmpl.visibility === "private"
                      ? t("Private — click to share with every clan")
                      : t("Public — click to make it clan-only")
                  }
                >
                  {tmpl.visibility === "private" ? t("Private") : t("Public")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(tmpl.id);
                    setRenameValue(tmpl.name);
                    setConfirmingDeleteId(null);
                  }}
                  className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-xs"
                >
                  {t("Rename")}
                </button>
                {confirmingDeleteId === tmpl.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onDelete(tmpl)}
                      disabled={pending}
                      className="text-osrs-red text-xs font-semibold hover:underline disabled:opacity-50"
                    >
                      {t("Confirm delete")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingDeleteId(null)}
                      className="text-osrs-parchment-dark/60 text-xs hover:underline"
                    >
                      {t("Cancel")}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDeleteId(tmpl.id)}
                    className="text-osrs-red/70 hover:text-osrs-red text-xs"
                  >
                    {t("Delete")}
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
