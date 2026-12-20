"use client";
/**
 * Task tabs editor (web187a), in the event manager's Tasks section: name the
 * tabs the event page splits its tasks into (a difficulty ladder in one
 * click, or anything else), order them, and switch them on. Each task picks
 * its tab in the task form.
 */
import { useState, useTransition } from "react";
import { EVENT_TASK_TAB_LIMITS, type EventDetail, type EventTaskTabs } from "@droptracker/api-types";
import { Alert, Button, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/events";
import { saveEventTaskTabs } from "@/app/(site)/(admin)/groups/[id]/events/actions";

type Draft = { key?: string; label: string };

const PRESET: Draft[] = [
  { key: "easy", label: "Easy" },
  { key: "medium", label: "Medium" },
  { key: "hard", label: "Hard" },
  { key: "elite", label: "Elite" },
];

export function EventTaskTabsEditor({
  groupId,
  eventId,
  initial,
  taskCountByTab,
  onSaved,
}: {
  groupId: number | null;
  eventId: number;
  initial: EventTaskTabs | undefined;
  /** How many tasks sit in each tab, keyed by tab key ("" = no tab). */
  taskCountByTab: Map<string, number>;
  onSaved: (event: EventDetail) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [tabs, setTabs] = useState<Draft[]>(initial?.tabs ?? []);
  const [newLabel, setNewLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const savedTabs = initial?.tabs ?? [];
  const dirty =
    enabled !== (initial?.enabled ?? false) ||
    JSON.stringify(tabs.map((tab) => [tab.key ?? null, tab.label.trim()])) !==
      JSON.stringify(savedTabs.map((tab) => [tab.key, tab.label]));
  const full = tabs.length >= EVENT_TASK_TAB_LIMITS.maxTabs;

  const move = (i: number, by: number) =>
    setTabs((prev) => {
      const next = [...prev];
      const j = i + by;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const add = () => {
    const label = newLabel.trim();
    if (!label || full) return;
    setTabs((prev) => [...prev, { label }]);
    setNewLabel("");
  };
  const remove = (i: number) => {
    const tab = tabs[i]!;
    const count = tab.key ? (taskCountByTab.get(tab.key) ?? 0) : 0;
    if (
      count > 0 &&
      !window.confirm(
        t("Remove “{label}”? Its {count} tasks move to Other when you save.", { label: tab.label, count }),
      )
    )
      return;
    setTabs((prev) => prev.filter((_, k) => k !== i));
  };
  const save = () => {
    setError(null);
    setNotice(null);
    const cleaned = tabs.map((tab) => ({ ...tab, label: tab.label.trim() }));
    if (cleaned.some((tab) => !tab.label)) {
      setError(t("Every tab needs a name."));
      return;
    }
    start(async () => {
      const res = await saveEventTaskTabs(groupId, eventId, {
        tabs: cleaned,
        enabled: enabled && cleaned.length > 0,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      const saved = res.event.task_tabs ?? { enabled: false, tabs: [] };
      setTabs(saved.tabs);
      setEnabled(saved.enabled);
      setNotice(t("Saved."));
      onSaved(res.event);
    });
  };

  const summary = initial?.enabled
    ? t("On: {tabs}", { tabs: savedTabs.map((tab) => tab.label).join(" · ") })
    : t("Off");

  return (
    <div className="border-osrs-bronze/30 mb-4 rounded-lg border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm"
        aria-expanded={open}
      >
        <span>
          <span className="font-medium">{t("Task tabs")}</span>
          <span className="text-osrs-parchment-dark/60 ml-2 text-xs">{summary}</span>
        </span>
        <span className="text-osrs-parchment-dark/60 text-xs">{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="border-osrs-bronze/20 space-y-3 border-t p-3">
          <p className="text-osrs-parchment-dark/70 text-xs">
            {t(
              "Split the event page's task list into tabs, like Easy, Medium and Hard, or areas like Raids and Bonus. Pick each task's tab in its settings; tasks without one show under Other.",
            )}
          </p>
          {error && <Alert>{error}</Alert>}
          {notice && !dirty && <Alert variant="success">{notice}</Alert>}

          {tabs.length === 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setTabs(PRESET)}>
                {t("Use Easy / Medium / Hard / Elite")}
              </Button>
              <span className="text-osrs-parchment-dark/60 text-xs">{t("or add your own below.")}</span>
            </div>
          ) : (
            <ol className="space-y-1.5">
              {tabs.map((tab, i) => (
                <li key={tab.key ?? `new-${i}`} className="flex items-center gap-2">
                  <span className="text-osrs-parchment-dark/50 w-5 text-right text-xs tabular-nums">{i + 1}</span>
                  <Input
                    value={tab.label}
                    maxLength={EVENT_TASK_TAB_LIMITS.labelMax}
                    onChange={(e) =>
                      setTabs((prev) => prev.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))
                    }
                    className="w-56"
                    aria-label={t("Tab name")}
                  />
                  <span className="text-osrs-parchment-dark/55 w-16 text-xs tabular-nums">
                    {tab.key ? t.plural(taskCountByTab.get(tab.key) ?? 0, "{count} task", "{count} tasks") : t("new")}
                  </span>
                  <button
                    type="button"
                    onClick={() => move(i, -1)}
                    disabled={i === 0}
                    className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright px-1 disabled:opacity-30"
                    aria-label={t("Move up")}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => move(i, 1)}
                    disabled={i === tabs.length - 1}
                    className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright px-1 disabled:opacity-30"
                    aria-label={t("Move down")}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="text-osrs-parchment-dark/60 px-1 text-xs hover:text-red-300"
                  >
                    {t("Remove")}
                  </button>
                </li>
              ))}
            </ol>
          )}

          <div className="flex items-center gap-2">
            <Input
              value={newLabel}
              maxLength={EVENT_TASK_TAB_LIMITS.labelMax}
              placeholder={full ? t("Tab limit reached") : t("New tab, e.g. Raids")}
              disabled={full}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
              className="w-56"
            />
            <Button size="sm" variant="ghost" onClick={add} disabled={!newLabel.trim() || full}>
              {t("Add tab")}
            </Button>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              disabled={tabs.length === 0}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            {t("Show tasks in tabs on the event page")}
          </label>
          {(taskCountByTab.get("") ?? 0) > 0 && tabs.length > 0 && (
            <p className="text-osrs-parchment-dark/60 text-xs">
              {t.plural(
                taskCountByTab.get("") ?? 0,
                "{count} task has no tab yet and will show under Other.",
                "{count} tasks have no tab yet and will show under Other.",
              )}
            </p>
          )}

          <div className="flex justify-end">
            <Button size="sm" onClick={save} loading={pending} disabled={!dirty}>
              {t("Save tabs")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
