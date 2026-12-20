"use client";

/**
 * Event settings search: Ctrl/Cmd+K or "/" anywhere on the event manager (or
 * the search field in its tab strip) opens a palette over every setting,
 * section, action and related page (lib/event-settings-search.ts). Picking one
 * switches to its tab, opens its collapsible section, scrolls to it and makes
 * it glow; a page result navigates.
 *
 * While the manager is mounted its shortcut wins over the header's site
 * search (header-search.tsx skips a keydown already handled); the palette's
 * last row hands the query over to the site search instead.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/areas/events";
import {
  buildEventSettingsIndex,
  searchEventSettings,
  type EventSearchContext,
  type EventSearchEntry,
} from "@/lib/event-settings-search";

function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT"
  );
}

function SearchGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M12.8 12.8L17 17" strokeLinecap="round" />
    </svg>
  );
}

const KIND_GLYPH: Record<EventSearchEntry["kind"], string> = {
  tab: "▤",
  section: "§",
  setting: "⚙",
  action: "▶",
  page: "↗",
};

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** Waits (a few frames, up to `ms`) for an element: a tab switch, a section
 * opening or a panel that loads its data all render a beat later. */
async function waitFor(selector: string, ms = 1500): Promise<HTMLElement | null> {
  const until = performance.now() + ms;
  for (;;) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && el.offsetParent !== null) return el;
    if (performance.now() > until) return el;
    await nextFrame();
  }
}

/** The DOM event a CollapsibleSection with a `revealKey` opens on. */
export const REVEAL_EVENT = "dt:reveal-setting";

/**
 * Brings a setting into view once its tab is showing: opens its collapsible
 * section, scrolls to it, focuses its first control and flashes it. Falls
 * back to the section, then the tab, when the setting itself isn't rendered
 * (it only shows in some states, e.g. a Discord option before a server is set).
 */
export async function revealSetting(entry: Pick<EventSearchEntry, "id" | "reveal" | "tab" | "kind">) {
  await nextFrame();
  if (entry.reveal) {
    const section = await waitFor(`[data-setting-reveal="${entry.reveal}"]`, 800);
    section?.dispatchEvent(new CustomEvent(REVEAL_EVENT));
  }
  const el =
    (entry.kind === "tab"
      ? null
      : await waitFor(`[data-setting="${entry.id}"], [data-setting-reveal="${entry.id}"]`)) ??
    (entry.reveal ? document.querySelector<HTMLElement>(`[data-setting-reveal="${entry.reveal}"]`) : null) ??
    // Discord sections below the server picker only render once a server is set.
    (entry.tab === "discord" ? document.querySelector<HTMLElement>(`[data-setting="discord-server"]`) : null) ??
    (entry.tab ? document.querySelector<HTMLElement>(`[data-setting-tab="${entry.tab}"]:not(.hidden)`) : null) ??
    document.querySelector<HTMLElement>("[data-setting-tabs]");
  if (!el) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: entry.kind === "tab" ? "start" : "center", behavior: reduce ? "auto" : "smooth" });
  if (entry.kind === "setting") {
    el.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, button[role=switch]")?.focus({
      preventScroll: true,
    });
  } else if (entry.kind === "action" && el.matches("button, a")) {
    el.focus({ preventScroll: true });
  }
  if (entry.kind !== "tab") {
    el.classList.remove("setting-flash");
    // Restart the animation when the same setting is picked twice.
    void el.offsetWidth;
    el.classList.add("setting-flash");
    window.setTimeout(() => el.classList.remove("setting-flash"), 2600);
  }
}

/** Ctrl/Cmd+K or "/" (outside a text field) opens the palette. Registered in
 * the capture phase so it answers before the header's site search. */
function useSettingsHotkey(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditable(e.target);
      const cmdK = e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
      if (slash || cmdK) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [open]);
}

export function EventSettingsSearch({
  eventId,
  context,
  onPick,
}: {
  eventId: number;
  context: EventSearchContext;
  /** A manager entry (not a page link) was picked: switch to it. */
  onPick: (entry: EventSearchEntry) => void;
}) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);

  const { kind, status, groupId, solo, individualRace, siteHref } = context;
  const index = useMemo(
    () => buildEventSettingsIndex(eventId, { kind, status, groupId, solo, individualRace, siteHref }),
    [eventId, kind, status, groupId, solo, individualRace, siteHref],
  );
  const results = useMemo(() => searchEventSettings(index, q, t), [index, q, t]);
  const query = q.trim();
  // The last row hands the query to the site-wide search.
  const rowCount = results.length + (query ? 1 : 0);

  const openPalette = useCallback(() => setOpen(true), []);
  useSettingsHotkey(openPalette);

  useEffect(() => {
    if (!open) {
      setQ("");
      setActive(0);
    }
  }, [open]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const go = (i: number) => {
    if (i === results.length && query) {
      close(false);
      router.push(`/search?q=${encodeURIComponent(query)}` as Route);
      return;
    }
    const entry = results[i];
    if (!entry) return;
    close(false);
    if (entry.url) router.push(entry.url as Route);
    else onPick(entry);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, rowCount - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Home" && rowCount) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === "End" && rowCount) {
      e.preventDefault();
      setActive(rowCount - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  const shortcut = mac ? "⌘K" : "Ctrl K";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPalette}
        aria-keyshortcuts="/ Control+K Meta+K"
        aria-haspopup="dialog"
        className="border-osrs-bronze/40 text-osrs-parchment-dark/70 hover:border-osrs-gold/60 hover:text-osrs-parchment flex h-8 w-full cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-left text-sm transition-colors sm:w-64"
      >
        <SearchGlyph className="size-4 shrink-0" />
        <span className="flex-1 truncate">{t("Search event settings")}</span>
        <kbd className="border-osrs-bronze/40 text-osrs-parchment-dark/60 hidden rounded border px-1.5 font-sans text-[10px] leading-4 sm:inline">
          {shortcut}
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 px-3 pt-[12vh]"
          onMouseDown={() => close()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("Search event settings")}
            className="card-pop menu-in w-full max-w-xl overflow-hidden"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="border-osrs-bronze/30 flex items-center gap-2.5 border-b px-4">
              <SearchGlyph className="text-osrs-parchment-dark/60 size-4 shrink-0" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKey}
                placeholder={t("Search settings, sections and actions")}
                className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-osrs-parchment-dark/50"
                role="combobox"
                aria-expanded={rowCount > 0}
                aria-controls="event-settings-results"
                aria-activedescendant={rowCount ? `event-settings-r-${active}` : undefined}
                aria-autocomplete="list"
              />
              <kbd className="border-osrs-bronze/40 text-osrs-parchment-dark/60 rounded border px-1.5 py-0.5 font-sans text-[10px]">
                Esc
              </kbd>
            </div>
            <div
              ref={listRef}
              id="event-settings-results"
              role="listbox"
              aria-label={t("Results")}
              className="max-h-[55vh] overflow-y-auto overscroll-contain p-1.5"
            >
              {!query && (
                <p className="text-osrs-parchment-dark/60 px-3 py-6 text-center text-sm">
                  {t("Try “sign-ups”, “private”, “channel”, “pings” or “import”.")}
                </p>
              )}
              {query && !results.length && (
                <p className="text-osrs-parchment-dark/60 px-3 pt-4 pb-2 text-center text-sm">
                  {t("No event setting matches “{query}”.", { query })}
                </p>
              )}
              {results.map((r, i) => {
                const where = [r.tabLabel ? t(r.tabLabel) : null, r.section ? t(r.section) : null]
                  .filter(Boolean)
                  .join(" › ");
                const hint =
                  r.kind === "page"
                    ? t("Opens another page")
                    : r.kind === "tab"
                      ? t("Tab")
                      : r.tab == null
                        ? t("Event header")
                        : where;
                return (
                  <button
                    key={r.id}
                    id={`event-settings-r-${i}`}
                    data-i={i}
                    type="button"
                    role="option"
                    aria-selected={i === active}
                    onMouseMove={() => setActive(i)}
                    onClick={() => go(i)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left ${
                      i === active ? "bg-osrs-bronze/25" : "hover:bg-osrs-bronze/15"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`w-4 shrink-0 text-center text-sm ${
                        i === active ? "text-osrs-gold-bright" : "text-osrs-parchment-dark/50"
                      }`}
                    >
                      {KIND_GLYPH[r.kind]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{t(r.title)}</span>
                      <span className="text-osrs-parchment-dark/60 block truncate text-xs">{hint}</span>
                    </span>
                    {i === active && (
                      <span aria-hidden className="text-osrs-parchment-dark/60 shrink-0 text-xs">
                        ↵
                      </span>
                    )}
                  </button>
                );
              })}
              {query && (
                <button
                  id={`event-settings-r-${results.length}`}
                  data-i={results.length}
                  type="button"
                  role="option"
                  aria-selected={active === results.length}
                  onMouseMove={() => setActive(results.length)}
                  onClick={() => go(results.length)}
                  className={`border-osrs-bronze/20 mt-1 flex w-full items-center gap-3 rounded-md border-t px-3 py-2 text-left ${
                    active === results.length ? "bg-osrs-bronze/25" : "hover:bg-osrs-bronze/15"
                  }`}
                >
                  <SearchGlyph className="text-osrs-parchment-dark/50 size-4 shrink-0" />
                  <span className="text-osrs-parchment-dark/80 min-w-0 flex-1 truncate text-sm">
                    {t("Search the whole site for “{query}”", { query })}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
