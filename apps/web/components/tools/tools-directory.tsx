"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/account";
import { TOOL_SECTIONS, type ToolListing, type ToolSection } from "@/lib/tools-directory";
import { ListingEditor } from "./listing-editor";
import { ToolCard } from "./tool-card";

type Editing = { id: number } | { newIn: ToolSection } | null;

const byOrder = (a: ToolListing, b: ToolListing) => a.sort_order - b.sort_order || a.id - b.id;

/** Case-insensitive match on the text a visitor would search by. */
function matches(tool: ToolListing, q: string): boolean {
  if (!q) return true;
  const hay = [tool.name, tool.summary, tool.fit_label ?? "", ...tool.tags].join(" ").toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

export function ToolsDirectory({
  initialListings,
  canAdmin,
}: {
  initialListings: ToolListing[];
  canAdmin: boolean;
}) {
  const t = useT();
  const [listings, setListings] = useState(initialListings);
  const [editing, setEditing] = useState<Editing>(null);
  const [query, setQuery] = useState("");
  const q = query.trim();

  const bySection = useMemo(() => {
    const out = new Map<ToolSection, ToolListing[]>();
    for (const section of TOOL_SECTIONS) {
      out.set(
        section.id,
        listings.filter((l) => l.section === section.id && matches(l, q)).sort(byOrder),
      );
    }
    return out;
  }, [listings, q]);
  const shownSections = TOOL_SECTIONS.filter(
    (s) => (bySection.get(s.id)?.length ?? 0) > 0 || (canAdmin && !q),
  );

  const saved = (listing: ToolListing) => {
    setListings((prev) =>
      prev.some((l) => l.id === listing.id)
        ? prev.map((l) => (l.id === listing.id ? listing : l))
        : [...prev, listing],
    );
    // Adding or removing a maintainer saves too, but keeps the editor open.
    setEditing((cur) => (cur && "id" in cur && cur.id === listing.id ? cur : null));
  };
  const closeEditor = () => setEditing(null);

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label={t("Sections")} className="flex flex-wrap gap-1.5">
          {shownSections.map((section) => (
            <a
              key={section.id}
              href={`#tools-${section.id}`}
              className="border-osrs-bronze/35 text-osrs-parchment-dark/80 hover:border-osrs-gold/50 hover:text-osrs-gold-bright flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors"
            >
              {t(section.title)}
              <span className="text-osrs-parchment-dark/50 tabular-nums">
                {bySection.get(section.id)?.length ?? 0}
              </span>
            </a>
          ))}
        </nav>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Filter tools")}
          aria-label={t("Filter tools")}
          className="border-osrs-bronze/40 bg-osrs-surface-1 placeholder:text-osrs-parchment-dark/50 focus:border-osrs-gold/60 h-9 w-full rounded-lg border px-3 text-sm outline-none sm:w-56"
        />
      </div>

      {q && shownSections.length === 0 && (
        <p className="text-osrs-parchment-dark/60 text-sm">{t("Nothing matches that.")}</p>
      )}

      {shownSections.map((section) => {
        const entries = bySection.get(section.id) ?? [];
        const addingHere = editing != null && "newIn" in editing && editing.newIn === section.id;
        return (
          <section
            key={section.id}
            id={`tools-${section.id}`}
            aria-labelledby={`tools-${section.id}-title`}
            className="scroll-mt-32 space-y-4"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h3 id={`tools-${section.id}-title`} className="text-osrs-parchment text-lg font-semibold">
                  {t(section.title)}
                </h3>
                <p className="text-osrs-parchment-dark/70 text-sm">{t(section.blurb)}</p>
              </div>
              {canAdmin && !addingHere && !q && (
                <Button variant="ghost" size="xs" onClick={() => setEditing({ newIn: section.id })}>
                  Add listing
                </Button>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {entries.map((tool) =>
                editing && "id" in editing && editing.id === tool.id ? (
                  <div key={tool.id} className="md:col-span-2 lg:col-span-3">
                  <ListingEditor
                    listing={tool}
                    canAdmin={canAdmin}
                    onSaved={saved}
                    onDeleted={(id) => {
                      setListings((prev) => prev.filter((l) => l.id !== id));
                      closeEditor();
                    }}
                    onCancel={closeEditor}
                  />
                  </div>
                ) : (
                  <ToolCard
                    key={tool.id}
                    tool={tool}
                    onEdit={tool.can_edit ? () => setEditing({ id: tool.id }) : undefined}
                  />
                ),
              )}
              {addingHere && (
                <div className="md:col-span-2 lg:col-span-3">
                <ListingEditor
                  canAdmin={canAdmin}
                  defaultSection={section.id}
                  onSaved={saved}
                  onDeleted={closeEditor}
                  onCancel={closeEditor}
                />
                </div>
              )}
              {entries.length === 0 && !addingHere && (
                <p className="text-osrs-parchment-dark/50 text-sm">Nothing here yet.</p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
