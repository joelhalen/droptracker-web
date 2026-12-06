"use client";

/**
 * "Save as template" — snapshot an event's structure (config, tasks, bingo
 * layout, team names) as a reusable template, shared publicly or kept for
 * the clan ("Saving/Rerunning Events"). Inline expandable panel, rendered in
 * the EventManager header. Re-saving under the same name updates the
 * existing template (task-library upsert semantics).
 */

import { useState, useTransition } from "react";
import { saveEventTemplate } from "@/app/(site)/(admin)/groups/[id]/events/actions";
import { getErrorMessage } from "@/lib/errors";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";

const field =
  "border-osrs-bronze/40 bg-osrs-brown-dark/40 focus:border-osrs-gold w-full rounded border px-3 py-2 text-sm outline-none";

export function EventTemplateSaver({
  groupId,
  eventId,
  eventName,
}: {
  groupId: number | null;
  eventId: number;
  eventName: string;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(eventName);
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [includeTeams, setIncludeTeams] = useState(true);
  const [includeDiscord, setIncludeDiscord] = useState(false);
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const t = useT();

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveEventTemplate(groupId, eventId, {
          name: name.trim(),
          description: description.trim() || undefined,
          visibility,
          include_teams: includeTeams,
          include_discord: includeDiscord,
        });
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setSavedAs(name.trim());
        setOpen(false);
      } catch (err) {
        setError(getErrorMessage(err, t("Couldn't save the template. Please try again.")));
      }
    });
  };

  if (!open) {
    return (
      <span className="flex items-center gap-2">
        {savedAs && (
          <span className="text-osrs-gold-bright/80 text-xs" role="status">
            {t("Saved as “{name}” ✓", { name: savedAs })}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            setSavedAs(null);
            setOpen(true);
          }}
          className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright text-sm"
          title={t("Save this event's structure (tasks, board, team names) to reuse or share")}
        >
          {t("Save as template")}
        </button>
      </span>
    );
  }

  return (
    <form
      onSubmit={onSave}
      className="border-osrs-bronze/25 bg-osrs-brown-dark/30 grid w-full gap-3 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between">
        <h4 className="text-osrs-gold text-sm font-semibold">{t("Save as template")}</h4>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          {t("Close")}
        </button>
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t(
          "Saves the event's settings, tasks, bingo board and team names so it can be rerun later or shared. Dates, rosters and scores are never saved.",
        )}
      </p>
      {error && <p className="text-osrs-red text-xs">{error}</p>}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={120}
        placeholder={t("Template name")}
        className={field}
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        rows={2}
        maxLength={2000}
        placeholder={t("Description (optional — shown in the template picker)")}
        className={field}
      />
      <div className="grid gap-2">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="template-visibility"
            checked={visibility === "private"}
            onChange={() => setVisibility("private")}
            className="mt-0.5"
          />
          <span>
            {groupId == null
              ? t("Private — save for site staff only")
              : t("Private — save for this clan only")}
            <span className="text-osrs-parchment-dark/50 block text-xs">
              {groupId == null
                ? t("Only superadmins see it in the picker.")
                : t("Only your clan's admins see it in the picker.")}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="template-visibility"
            checked={visibility === "public"}
            onChange={() => setVisibility("public")}
            className="mt-0.5"
          />
          <span>
            {t("Public — any clan can run it")}
            <span className="text-osrs-parchment-dark/50 block text-xs">
              {t("Appears in every clan's template picker.")}
            </span>
          </span>
        </label>
      </div>
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeTeams}
          onChange={(e) => setIncludeTeams(e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          {t("Include team names")}
          <span className="text-osrs-parchment-dark/50 block text-xs">
            {t("Team names only — members are never saved.")}
          </span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeDiscord}
          onChange={(e) => setIncludeDiscord(e.target.checked)}
          className="mt-0.5 size-4"
        />
        <span>
          {t("Include Discord settings")}
          <span className="text-osrs-parchment-dark/50 block text-xs">
            {t(
              "The server, channels, ping roles and team channel settings. They only carry over when the new event posts to the same server.",
            )}
          </span>
        </span>
      </label>
      <div className="flex items-center gap-2">
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          loading={pending}
          loadingLabel={t("Saving…")}
          disabled={!name.trim()}
        >
          {t("Save template")}
        </Button>
        <span className="text-osrs-parchment-dark/50 text-xs">
          {t("Re-saving with the same name updates the existing template.")}
        </span>
      </div>
    </form>
  );
}
