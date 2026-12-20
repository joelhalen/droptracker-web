"use client";

import { useMemo, useState, useTransition } from "react";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/account";
import type { ToolListing, ToolSection, ToolSectionRow } from "@/lib/tools-directory";
import {
  createToolSection,
  deleteToolSection,
  updateToolSection,
} from "@/app/(site)/(public)/tools/actions";
import { ListingEditor } from "./listing-editor";
import { ToolCard } from "./tool-card";

// Staff-only controls below are plain English on purpose, like the listing
// editor: only staff ever see them.

type Editing = { id: number } | { newIn: ToolSection } | null;

const byOrder = (a: ToolListing, b: ToolListing) => a.sort_order - b.sort_order || a.id - b.id;
const sectionOrder = (a: ToolSectionRow, b: ToolSectionRow) =>
  a.sort_order - b.sort_order || a.id - b.id;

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

/** Title + description form for a new or existing section (staff). */
function SectionForm({
  section,
  onSaved,
  onCancel,
}: {
  section?: ToolSectionRow;
  onSaved: (row: ToolSectionRow) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(section?.title ?? "");
  const [blurb, setBlurb] = useState(section?.blurb ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      setError(null);
      const input = { title: title.trim(), blurb: blurb.trim() || null };
      const res = section
        ? await updateToolSection(section.id, input)
        : await createToolSection(input);
      if (res.ok) onSaved(res.value);
      else setError(res.error);
    });

  return (
    <Card className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Section title">
          {(p) => (
            <Input {...p} value={title} maxLength={60} autoFocus onChange={(e) => setTitle(e.target.value)} />
          )}
        </Field>
        <Field label="Description" hint="One short line under the title. Optional.">
          {(p) => <Input {...p} value={blurb} maxLength={200} onChange={(e) => setBlurb(e.target.value)} />}
        </Field>
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={pending || !title.trim()}>
          {pending ? "Saving…" : section ? "Save section" : "Add section"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

/** Move up / move down / edit / delete for one section (staff). */
function SectionControls({
  section,
  isFirst,
  isLast,
  count,
  busy,
  onMove,
  onEdit,
  onDelete,
}: {
  section: ToolSectionRow;
  isFirst: boolean;
  isLast: boolean;
  count: number;
  busy: boolean;
  onMove: (dir: -1 | 1) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const btn =
    "text-osrs-parchment-dark/70 hover:text-osrs-gold-bright hover:bg-osrs-bronze/25 rounded px-1.5 py-0.5 text-xs transition-colors disabled:pointer-events-none disabled:opacity-30";
  return (
    <div className="flex items-center gap-0.5" aria-label={`Manage ${section.title}`}>
      <button type="button" className={btn} disabled={busy || isFirst} onClick={() => onMove(-1)} title="Move up">
        ↑
      </button>
      <button type="button" className={btn} disabled={busy || isLast} onClick={() => onMove(1)} title="Move down">
        ↓
      </button>
      <button type="button" className={btn} disabled={busy} onClick={onEdit}>
        Rename
      </button>
      <button
        type="button"
        className={`${btn} hover:text-osrs-red`}
        disabled={busy}
        onClick={onDelete}
        title={count > 0 ? "Move or delete its listings first" : "Delete this section"}
      >
        Delete
      </button>
    </div>
  );
}

export function ToolsDirectory({
  initialListings,
  initialSections,
  canAdmin,
}: {
  initialListings: ToolListing[];
  initialSections: ToolSectionRow[];
  canAdmin: boolean;
}) {
  const t = useT();
  const [listings, setListings] = useState(initialListings);
  const [sections, setSections] = useState(() => [...initialSections].sort(sectionOrder));
  const [editing, setEditing] = useState<Editing>(null);
  const [editingSection, setEditingSection] = useState<number | "new" | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [sectionBusy, startSectionWork] = useTransition();
  const [query, setQuery] = useState("");
  const q = query.trim();

  const bySection = useMemo(() => {
    const out = new Map<ToolSection, ToolListing[]>();
    for (const section of sections) {
      out.set(
        section.slug,
        listings.filter((l) => l.section === section.slug && matches(l, q)).sort(byOrder),
      );
    }
    return out;
  }, [listings, sections, q]);
  const shownSections = sections.filter(
    (s) => (bySection.get(s.slug)?.length ?? 0) > 0 || (canAdmin && !q),
  );
  // Listings whose section is gone (only possible if the API predates the
  // delete guard): staff still see them, so they can be moved.
  const orphans = canAdmin
    ? listings.filter((l) => !sections.some((s) => s.slug === l.section)).sort(byOrder)
    : [];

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

  const sectionSaved = (row: ToolSectionRow) => {
    setSections((prev) =>
      (prev.some((s) => s.id === row.id) ? prev.map((s) => (s.id === row.id ? row : s)) : [...prev, row]).sort(
        sectionOrder,
      ),
    );
    setEditingSection(null);
  };

  // Swap places with the neighbour. Orders are renumbered 10, 20, 30… first,
  // so two sections that share an order still move.
  const moveSection = (index: number, dir: -1 | 1) =>
    startSectionWork(async () => {
      setSectionError(null);
      const next = sections.map((s, i) => ({ ...s, sort_order: (i + 1) * 10 }));
      const a = next[index];
      const b = next[index + dir];
      if (!a || !b) return;
      [a.sort_order, b.sort_order] = [b.sort_order, a.sort_order];
      const changed = next.filter((s) => s.sort_order !== sections.find((o) => o.id === s.id)?.sort_order);
      for (const s of changed) {
        const res = await updateToolSection(s.id, { sort_order: s.sort_order });
        if (!res.ok) {
          setSectionError(res.error);
          return;
        }
      }
      setSections(next.sort(sectionOrder));
    });

  const removeSection = (section: ToolSectionRow) => {
    const count = listings.filter((l) => l.section === section.slug).length;
    if (count > 0) {
      setSectionError(
        `"${section.title}" still has ${count} listing${count === 1 ? "" : "s"}. Move or delete ${
          count === 1 ? "it" : "them"
        } first.`,
      );
      return;
    }
    if (!window.confirm(`Delete the section "${section.title}"?`)) return;
    startSectionWork(async () => {
      setSectionError(null);
      const res = await deleteToolSection(section.id);
      if (res.ok) setSections((prev) => prev.filter((s) => s.id !== section.id));
      else setSectionError(res.error);
    });
  };

  const renderEditor = (tool: ToolListing) => (
    <div key={tool.id} className="md:col-span-2 lg:col-span-3">
      <ListingEditor
        listing={tool}
        canAdmin={canAdmin}
        sections={sections}
        onSaved={saved}
        onDeleted={(id) => {
          setListings((prev) => prev.filter((l) => l.id !== id));
          closeEditor();
        }}
        onCancel={closeEditor}
      />
    </div>
  );

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label={t("Sections")} className="flex flex-wrap gap-1.5">
          {shownSections.map((section) => (
            <a
              key={section.slug}
              href={`#tools-${section.slug}`}
              className="border-osrs-bronze/35 text-osrs-parchment-dark/80 hover:border-osrs-gold/50 hover:text-osrs-gold-bright flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors"
            >
              {t(section.title)}
              <span className="text-osrs-parchment-dark/50 tabular-nums">
                {bySection.get(section.slug)?.length ?? 0}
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

      {sectionError && <Alert>{sectionError}</Alert>}

      {q && shownSections.length === 0 && (
        <p className="text-osrs-parchment-dark/60 text-sm">{t("Nothing matches that.")}</p>
      )}

      {shownSections.map((section) => {
        const entries = bySection.get(section.slug) ?? [];
        const addingHere = editing != null && "newIn" in editing && editing.newIn === section.slug;
        const index = sections.indexOf(section);
        return (
          <section
            key={section.slug}
            id={`tools-${section.slug}`}
            aria-labelledby={`tools-${section.slug}-title`}
            className="scroll-mt-32 space-y-4"
          >
            {editingSection === section.id ? (
              <SectionForm section={section} onSaved={sectionSaved} onCancel={() => setEditingSection(null)} />
            ) : (
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 id={`tools-${section.slug}-title`} className="text-osrs-parchment text-lg font-semibold">
                    {t(section.title)}
                  </h3>
                  {section.blurb && (
                    <p className="text-osrs-parchment-dark/70 text-sm">{t(section.blurb)}</p>
                  )}
                </div>
                {canAdmin && !q && (
                  <div className="flex flex-wrap items-center gap-2">
                    <SectionControls
                      section={section}
                      isFirst={index === 0}
                      isLast={index === sections.length - 1}
                      count={listings.filter((l) => l.section === section.slug).length}
                      busy={sectionBusy}
                      onMove={(dir) => moveSection(index, dir)}
                      onEdit={() => setEditingSection(section.id)}
                      onDelete={() => removeSection(section)}
                    />
                    {!addingHere && (
                      <Button variant="ghost" size="xs" onClick={() => setEditing({ newIn: section.slug })}>
                        Add listing
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {entries.map((tool) =>
                editing && "id" in editing && editing.id === tool.id ? (
                  renderEditor(tool)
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
                    sections={sections}
                    defaultSection={section.slug}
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

      {orphans.length > 0 && !q && (
        <section className="space-y-4">
          <div>
            <h3 className="text-osrs-red text-lg font-semibold">No section</h3>
            <p className="text-osrs-parchment-dark/70 text-sm">
              These listings point at a section that no longer exists. Edit each one to move it.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {orphans.map((tool) =>
              editing && "id" in editing && editing.id === tool.id ? (
                renderEditor(tool)
              ) : (
                <ToolCard key={tool.id} tool={tool} onEdit={() => setEditing({ id: tool.id })} />
              ),
            )}
          </div>
        </section>
      )}

      {canAdmin &&
        !q &&
        (editingSection === "new" ? (
          <SectionForm onSaved={sectionSaved} onCancel={() => setEditingSection(null)} />
        ) : (
          <div className="border-osrs-bronze/30 rounded-xl border border-dashed p-4 text-center">
            <Button variant="ghost" size="sm" onClick={() => setEditingSection("new")}>
              + Add section
            </Button>
          </div>
        ))}
    </div>
  );
}
