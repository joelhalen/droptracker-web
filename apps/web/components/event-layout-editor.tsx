"use client";

/**
 * Event message-layout editor (web66a, custom_embeds entitlement) — the
 * Components-V2 analogue of embed-editor.tsx. Edits the block DSL rendered
 * by the bot for event Discord messages (backend
 * services/event_message_layouts.py): text / section / separator /
 * standings / buttons blocks with `{token}` substitution.
 *
 * Three scopes share this editor:
 *  - group:  the group's default layouts (groups/[id]/embeds, Event
 *    messages tab) — saved rows apply to every event the group runs.
 *  - event:  one event's overrides (Discord settings, "Message layouts")
 *    — seeded from the group's effective layout, reverting returns to it.
 *  - defaults:  the site-wide layouts (staff, /admin/embeds) every group
 *    without its own is sent — reverting returns to the code default.
 *
 * The preview mirrors the renderer's per-line token-drop rule: with sample
 * data on, a line whose token has no sample vanishes exactly like a line
 * with a None context value does in production. In the event scope the values
 * come from the event itself (GET /events/{id}/layouts/preview), and only what
 * isn't known yet is made up, marked "example".
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import type {
  EventLayoutBlock,
  EventLayoutButton,
  EventLayoutMeta,
  EventLayoutTypeMeta,
  EventMessageLayout,
  EventMessageLayoutInput,
  EventMessagePreview,
} from "@droptracker/api-types";
import {
  getEventLayoutMetaAction,
  getEventLayoutsAction,
  getEventMessagePreviewAction,
  resetEventLayoutAction,
  resetGroupEventLayoutAction,
  saveEventLayoutAction,
  saveGroupEventLayoutAction,
} from "@/app/(site)/(admin)/groups/[id]/embeds/event-layout-actions";
import {
  resetEventLayoutDefaultAction,
  saveEventLayoutDefaultAction,
} from "@/app/(site)/(admin)/admin/embeds/actions";
import { getErrorMessage } from "@/lib/errors";
import { previewLines, standingsRows, tokenValues } from "@/lib/event-message-preview";
import { defaultReach, type DefaultUsage } from "@/lib/notification-defaults";
import {
  DiscordMessageFrame,
  EVENT_TOKEN_RE,
  HiddenOnError,
  PreviewLine,
  PreviewLines,
  resolveLines,
} from "@/components/components-v2-preview";
import { Alert, Button, Card, fieldInputClass } from "@/components/ui";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/events";

/* ------------------------------------------------------------------ */
/* Scope + entry model                                                  */
/* ------------------------------------------------------------------ */
export type LayoutScope =
  | { kind: "group"; groupId: number }
  | { kind: "event"; groupId: number | null; eventId: number }
  | { kind: "defaults"; usage: Record<string, DefaultUsage> };

/** One message type's state: the saved custom layout (group row or event
 * override) and the base it falls back to (system default / group layout). */
export type LayoutEntry = {
  message_type: string;
  saved: EventMessageLayout | null;
  base: EventMessageLayout;
};

type ButtonDraft = { label: string; url: string; launch: boolean; view: string };
type BlockDraft = {
  type: EventLayoutBlock["type"];
  content: string;
  thumbnail: string;
  title: string;
  limit: number;
  buttons: ButtonDraft[];
};
type Draft = { accent: string; blocks: BlockDraft[] };

/** Unsaved layouts of one event, by message type. The event Discord form owns
 * these, so its one save button covers them and closing the section or picking
 * another message keeps them. */
export type LayoutEdits = Record<string, Draft>;

/** Save every edited layout of an event. Returns the ones that failed, with
 * why; the caller keeps those as unsaved. */
export async function saveLayoutEdits(
  groupId: number | null,
  eventId: number,
  edits: LayoutEdits,
): Promise<{ failed: LayoutEdits; error: string | null }> {
  const failed: LayoutEdits = {};
  let error: string | null = null;
  for (const [type, draft] of Object.entries(edits)) {
    try {
      const res = await saveEventLayoutAction(groupId, eventId, type, toInput(draft));
      if (res.ok) continue;
      error ??= res.error;
    } catch (err) {
      error ??= getErrorMessage(err);
    }
    failed[type] = draft;
  }
  return { failed, error };
}

function blockDraft(block: EventLayoutBlock): BlockDraft {
  return {
    type: block.type,
    content: "content" in block ? (block.content ?? "") : "",
    thumbnail: block.type === "section" ? (block.thumbnail ?? "") : "",
    title: block.type === "standings" ? (block.title ?? "") : "",
    limit: block.type === "standings" ? (block.limit ?? 5) : 5,
    buttons:
      block.type === "buttons"
        ? block.buttons.map((b) => ({
            label: b.label,
            url: b.url ?? "",
            launch: Boolean(b.launch),
            view: b.view ?? "",
          }))
        : [],
  };
}

function draftFrom(layout: EventMessageLayout | null | undefined): Draft {
  if (!layout) return { accent: "", blocks: [] };
  return { accent: layout.accent_color ?? "", blocks: layout.blocks.map(blockDraft) };
}

function emptyBlock(type: EventLayoutBlock["type"]): BlockDraft {
  return {
    type,
    content: "",
    thumbnail: "",
    title: type === "standings" ? "**Standings**" : "",
    limit: 5,
    buttons:
      type === "buttons"
        ? [{ label: "View event", url: "{event_url}", launch: false, view: "" }]
        : [],
  };
}

function toInput(draft: Draft): EventMessageLayoutInput {
  const blocks: EventLayoutBlock[] = draft.blocks.map((b) => {
    switch (b.type) {
      case "text":
        return { type: "text", content: b.content };
      case "section":
        return {
          type: "section",
          content: b.content,
          thumbnail: b.thumbnail.trim() || null,
        };
      case "separator":
        return { type: "separator" };
      case "standings":
        return {
          type: "standings",
          limit: b.limit,
          title: b.title.trim() || null,
        };
      case "buttons":
        return {
          type: "buttons",
          buttons: b.buttons
            .filter((btn) => btn.label.trim())
            .map((btn): EventLayoutButton => {
              if (btn.launch) {
                return {
                  label: btn.label.trim(),
                  launch: true,
                  ...(btn.view.trim() ? { view: btn.view.trim() } : {}),
                };
              }
              return { label: btn.label.trim(), url: btn.url.trim() };
            }),
        };
    }
  });
  return {
    accent_color: /^#[0-9a-fA-F]{6}$/.test(draft.accent) ? draft.accent : null,
    blocks,
  };
}

/* ------------------------------------------------------------------ */
/* Preview                                                              */
/* ------------------------------------------------------------------ */
const MEDALS = ["🥇", "🥈", "🥉"];

function ComponentsPreview({
  draft,
  typeMeta,
  meta,
  useSamples,
  own,
}: {
  draft: Draft;
  typeMeta: EventLayoutTypeMeta | undefined;
  meta: EventLayoutMeta;
  useSamples: boolean;
  /** The event's own details; absent in the clan-wide editor. */
  own?: EventMessagePreview;
}) {
  const t = useT();
  const ownType = own && typeMeta ? own.types[typeMeta.key] : undefined;
  const values = useMemo(() => tokenValues(typeMeta?.tokens ?? [], ownType), [typeMeta, ownType]);
  const { samples } = values;
  const exampleTag = (
    <span className="ml-1.5 inline-block rounded border border-[#4e5058] px-1 align-middle text-[10px] leading-4 text-[#949ba4]">
      {t("example")}
    </span>
  );

  const accent = /^#[0-9a-fA-F]{6}$/.test(draft.accent) ? draft.accent : "#1e1f22";

  const rendered: React.ReactNode[] = [];
  // Dividers left at the end, or doubled up, once empty lines have dropped are
  // taken out when the message is sent.
  let dividerPending: React.ReactNode = null;
  const add = (node: React.ReactNode) => {
    if (dividerPending && rendered.length) rendered.push(dividerPending);
    dividerPending = null;
    rendered.push(node);
  };
  draft.blocks.forEach((block, i) => {
    if (block.type === "separator") {
      const divider = <hr key={i} className="my-2 border-[#3f4147]" />;
      if (useSamples) dividerPending = divider;
      else rendered.push(divider);
      return;
    }
    if (block.type === "text" || block.type === "section") {
      const lines = useSamples
        ? previewLines(block.content, values)
        : block.content.split("\n").map((text) => ({ text, example: false }));
      if (useSamples && lines.every((l) => !l.text.trim())) return;
      const body = lines.map((l, j) => (
        <div key={j} className={l.example ? "[&>div:last-of-type]:inline-block" : undefined}>
          <PreviewLines text={l.text.replace(/^$/gm, "\u00a0")} keyPrefix={`b${i}-${j}`} />
          {l.example && exampleTag}
        </div>
      ));
      if (block.type === "section" && block.thumbnail.trim()) {
        const thumb = useSamples
          ? resolveLines(block.thumbnail, samples, true, EVENT_TOKEN_RE).join("")
          : "";
        add(
          <div key={i} className="flex items-start gap-3">
            <div className="min-w-0 grow space-y-0.5">{body}</div>
            {thumb ? (
              <HiddenOnError src={thumb} className="h-14 w-14 shrink-0 rounded object-contain" />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded bg-[#3f4147] text-lg">
                🖼️
              </div>
            )}
          </div>,
        );
      } else {
        add(
          <div key={i} className="space-y-0.5">
            {body}
          </div>,
        );
      }
      return;
    }
    if (block.type === "standings") {
      const real = useSamples ? ownType?.standings : null;
      const rows = meta.sample_standings.slice(0, block.limit);
      const worded = real ? standingsRows(real.text, real.limit ?? block.limit) : null;
      add(
        <div key={i} className="space-y-0.5">
          {block.title.trim() && (
            <div className={real?.example ? "[&>div]:inline-block" : undefined}>
              <PreviewLine line={block.title} keyPrefix={`b${i}t`} />
              {real?.example && exampleTag}
            </div>
          )}
          {worded?.table ? (
            <pre className="overflow-x-auto rounded bg-black/30 p-2 font-mono text-xs text-[#dbdee1]">
              {worded.lines.join("\n")}
            </pre>
          ) : worded ? (
            <PreviewLines text={worded.lines.join("\n")} keyPrefix={`b${i}s`} />
          ) : (
            rows.map((r, j) => (
              <div key={j} className="text-sm text-[#dbdee1]">
                {MEDALS[j] ?? `#${j + 1}`} <strong>{r.name}</strong> —{" "}
                <code className="rounded bg-black/40 px-1 text-[0.9em]">{r.score} pts</code>
              </div>
            ))
          )}
          {real?.example && !block.title.trim() && exampleTag}
          {!typeMeta?.supports_standings && (
            <div className="text-xs italic text-[#949ba4]">
              {t(
                'This message type doesn\'t receive standings — this block will show "No teams yet."',
              )}
            </div>
          )}
        </div>,
      );
      return;
    }
    if (block.type === "buttons") {
      const buttons = block.buttons.filter((b) => b.label.trim());
      if (!buttons.length) return;
      add(
        <div key={i} className="flex flex-wrap gap-2 pt-1">
          {buttons.map((b, j) => (
            <span
              key={j}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                b.launch ? "bg-[#5865f2] text-white" : "bg-[#4e5058] text-white"
              }`}
            >
              {resolveLines(b.label, samples, useSamples, EVENT_TOKEN_RE).join("") || b.label}
              {!b.launch && <span className="ml-1 opacity-70">↗</span>}
            </span>
          ))}
        </div>,
      );
    }
  });

  return (
    <DiscordMessageFrame accent={accent}>
      {useSamples && typeMeta?.key === "event_started" && own?.banner_url && (
        <HiddenOnError src={own.banner_url} className="max-h-60 w-full rounded object-cover" />
      )}
      {rendered.length ? (
        rendered
      ) : (
        <div className="text-sm italic text-[#949ba4]">
          {t("Add blocks to build this message.")}
        </div>
      )}
      <hr className="my-2 border-[#3f4147]" />
      {useSamples && own?.footer ? (
        <PreviewLine line={own.footer} keyPrefix="footer" />
      ) : (
        <div className="text-xs text-[#949ba4]">
          📅 {useSamples ? "Summer Loot Sweep" : "{event_name}"} •{" "}
          {t("the universal event footer is always appended")}
        </div>
      )}
    </DiscordMessageFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Block form                                                           */
/* ------------------------------------------------------------------ */
const BLOCK_LABELS: Record<EventLayoutBlock["type"], string> = {
  text: msg("Text"),
  section: msg("Text + thumbnail"),
  separator: msg("Divider"),
  standings: msg("Standings"),
  buttons: msg("Buttons"),
};

function BlockForm({
  block,
  index,
  count,
  maxTextLen,
  onChange,
  onMove,
  onRemove,
}: {
  block: BlockDraft;
  index: number;
  count: number;
  maxTextLen: number;
  onChange: (patch: Partial<BlockDraft>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const updateButton = (i: number, patch: Partial<ButtonDraft>) =>
    onChange({ buttons: block.buttons.map((b, j) => (j === i ? { ...b, ...patch } : b)) });

  return (
    <div className="border-osrs-bronze/25 rounded border p-2">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-osrs-gold-bright text-xs font-semibold">
          {t(BLOCK_LABELS[block.type])}
        </span>
        <span className="grow" />
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          className="text-osrs-parchment-dark/70 hover:text-osrs-parchment px-1 text-sm disabled:opacity-30"
          aria-label={t("Move block up")}
        >
          ↑
        </button>
        <button
          type="button"
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          className="text-osrs-parchment-dark/70 hover:text-osrs-parchment px-1 text-sm disabled:opacity-30"
          aria-label={t("Move block down")}
        >
          ↓
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="text-osrs-red/80 hover:text-osrs-red px-1 text-sm"
          aria-label={t("Remove block")}
        >
          ✕
        </button>
      </div>

      {(block.type === "text" || block.type === "section") && (
        <>
          <textarea
            value={block.content}
            maxLength={maxTextLen}
            rows={block.type === "section" ? 4 : 2}
            onChange={(e) => onChange({ content: e.target.value })}
            className={`${fieldInputClass} w-full`}
            placeholder={t(
              "## Heading, **markdown**, {tokens}…\nLines with an unfilled {token} are dropped.",
            )}
          />
          {block.type === "section" && (
            <input
              type="text"
              value={block.thumbnail}
              maxLength={500}
              onChange={(e) => onChange({ thumbnail: e.target.value })}
              className={`${fieldInputClass} mt-2 w-full`}
              placeholder={t("Thumbnail URL or token, e.g. {completion_icon}")}
            />
          )}
        </>
      )}

      {block.type === "standings" && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={block.title}
            maxLength={200}
            onChange={(e) => onChange({ title: e.target.value })}
            className={`${fieldInputClass} w-full`}
            placeholder={t("**Standings** (optional title)")}
          />
          <label className="text-osrs-parchment-dark/80 flex shrink-0 items-center gap-1 text-xs">
            {t("Top")}
            <select
              value={block.limit}
              onChange={(e) => onChange({ limit: Number(e.target.value) })}
              className={`${fieldInputClass} py-1`}
            >
              {[3, 5, 10, 15, 25].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {block.type === "buttons" && (
        <div className="space-y-2">
          {block.buttons.map((b, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={b.label}
                maxLength={80}
                onChange={(e) => updateButton(i, { label: e.target.value })}
                className={`${fieldInputClass} w-32 grow`}
                placeholder={t("Label")}
              />
              {!b.launch && (
                <input
                  type="text"
                  value={b.url}
                  maxLength={500}
                  onChange={(e) => updateButton(i, { url: e.target.value })}
                  className={`${fieldInputClass} w-40 grow-[2]`}
                  placeholder={t("https://… or {event_url}")}
                />
              )}
              <label
                className="text-osrs-parchment-dark/80 flex shrink-0 items-center gap-1 text-xs"
                title={t("Opens the DropTracker Discord Activity deep-linked to the event")}
              >
                <input
                  type="checkbox"
                  checked={b.launch}
                  onChange={(e) => updateButton(i, { launch: e.target.checked })}
                  className="accent-osrs-gold"
                />
                {t("Open in app")}
              </label>
              <button
                type="button"
                onClick={() => onChange({ buttons: block.buttons.filter((_, j) => j !== i) })}
                className="text-osrs-red/80 hover:text-osrs-red shrink-0 text-sm"
                aria-label={t("Remove button {n}", { n: i + 1 })}
              >
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={block.buttons.length >= 5}
            onClick={() =>
              onChange({
                buttons: [...block.buttons, { label: "", url: "", launch: false, view: "" }],
              })
            }
            className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs disabled:opacity-40"
          >
            {t("+ Add button")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                               */
/* ------------------------------------------------------------------ */
export function EventLayoutEditor({
  scope,
  entries: initialEntries,
  meta,
  own,
  edits,
  onEditsChange,
}: {
  scope: LayoutScope;
  entries: LayoutEntry[];
  meta: EventLayoutMeta;
  /** One event's own details for the preview (event scope only). */
  own?: EventMessagePreview;
  /** With `onEditsChange`: the host keeps the unsaved layouts and saves them. */
  edits?: LayoutEdits;
  onEditsChange?: (next: LayoutEdits) => void;
}) {
  const t = useT();
  const orderedTypes = useMemo(
    () => meta.types.filter((type) => initialEntries.some((e) => e.message_type === type.key)),
    [meta, initialEntries],
  );
  const groups = useMemo(() => {
    const out: { group: string; types: EventLayoutTypeMeta[] }[] = [];
    for (const type of orderedTypes) {
      const bucket = out.find((g) => g.group === type.group);
      if (bucket) bucket.types.push(type);
      else out.push({ group: type.group, types: [type] });
    }
    return out;
  }, [orderedTypes]);

  const [entries, setEntries] = useState<Map<string, LayoutEntry>>(
    () => new Map(initialEntries.map((e) => [e.message_type, e])),
  );
  const [selected, setSelected] = useState<string>(orderedTypes[0]?.key ?? "event_started");
  const hosted = onEditsChange != null;
  const [localDraft, setDraft] = useState<Draft>(() => {
    const e = initialEntries.find((x) => x.message_type === (orderedTypes[0]?.key ?? ""));
    return draftFrom(e?.saved ?? e?.base ?? null);
  });
  const [localDirty, setDirty] = useState(false);
  const draft = (hosted && edits?.[selected]) || localDraft;
  const dirty = hosted ? Boolean(edits?.[selected]) : localDirty;
  const dropEdit = (key: string) => {
    if (!edits?.[key]) return;
    const { [key]: _gone, ...rest } = edits;
    onEditsChange?.(rest);
  };
  const [useSamples, setUseSamples] = useState(true);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const entry = entries.get(selected);
  const hasSaved = Boolean(entry?.saved);
  const typeMeta = orderedTypes.find((type) => type.key === selected);
  const maxBlocks = meta.limits.max_blocks ?? 15;
  const maxTextLen = meta.limits.max_text_len ?? 2000;

  // Whole sentences per scope, so each language can phrase the nouns its own way.
  const usesSaved = {
    group: msg("This type uses your custom layout."),
    event: msg("This type uses your event override."),
    defaults: msg("This type uses your edited default."),
  }[scope.kind];
  const followsBase = {
    group: msg("This type currently follows the system default."),
    event: msg("This type currently follows the group layout."),
    defaults: msg("This type currently follows the built-in layout."),
  }[scope.kind];
  const confirmReset = {
    group: msg("Remove your custom layout and revert to the system default?"),
    event: msg("Remove your event override and revert to the group layout?"),
    defaults: msg("Remove your edited default and revert to the built-in layout?"),
  }[scope.kind];
  const revertedTo = {
    group: msg("Reverted to the system default."),
    event: msg("Reverted to the group layout."),
    defaults: msg("Reverted to the built-in layout."),
  }[scope.kind];
  const revertLabel = {
    group: msg("Revert to system default"),
    event: msg("Revert to group layout"),
    defaults: msg("Revert to built-in layout"),
  }[scope.kind];
  const typeLabel = typeMeta?.label.toLowerCase() ?? selected;

  const selectType = (key: string) => {
    if (!hosted && dirty && !window.confirm(t("Discard unsaved changes to this layout?"))) return;
    setSelected(key);
    const e = entries.get(key);
    setDraft(draftFrom(e?.saved ?? e?.base ?? null));
    setDirty(false);
    setMessage(null);
  };

  const update = (mutate: (d: Draft) => Draft) => {
    if (onEditsChange) {
      onEditsChange({ ...edits, [selected]: mutate(draft) });
      setMessage(null);
      return;
    }
    setDraft(mutate);
    setDirty(true);
  };

  const updateBlock = (i: number, patch: Partial<BlockDraft>) =>
    update((d) => ({ ...d, blocks: d.blocks.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));

  const moveBlock = (i: number, dir: -1 | 1) =>
    update((d) => {
      const blocks = [...d.blocks];
      const j = i + dir;
      const a = blocks[i];
      const b = blocks[j];
      if (a === undefined || b === undefined) return d;
      blocks[i] = b;
      blocks[j] = a;
      return { ...d, blocks };
    });

  const addBlock = (type: EventLayoutBlock["type"]) =>
    update((d) => ({ ...d, blocks: [...d.blocks, emptyBlock(type)] }));

  const save = () => {
    if (!draft.blocks.length) {
      setMessage({ tone: "error", text: t("The layout needs at least one block.") });
      return;
    }
    if (
      scope.kind === "defaults" &&
      !window.confirm(
        t(
          "Save this as the default {type} layout? Every group without its own is sent it from the next message.",
          { type: typeLabel },
        ),
      )
    )
      return;
    startTransition(async () => {
      try {
        const input = toInput(draft);
        const res =
          scope.kind === "group"
            ? await saveGroupEventLayoutAction(scope.groupId, selected, input)
            : scope.kind === "event"
              ? await saveEventLayoutAction(scope.groupId, scope.eventId, selected, input)
              : await saveEventLayoutDefaultAction(selected, input);
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        setEntries((m) => {
          const next = new Map(m);
          const cur = next.get(selected);
          if (cur) next.set(selected, { ...cur, saved: res.data });
          return next;
        });
        setDraft(draftFrom(res.data));
        setDirty(false);
        setMessage({
          tone: "success",
          text: t(
            {
              group: msg("Layout saved — it now applies to all of your events."),
              event: msg("Override saved — it applies to this event only."),
              defaults: msg(
                "Default saved — groups without their own layout get it from the next message.",
              ),
            }[scope.kind],
          ),
        });
      } catch (err) {
        setMessage({ tone: "error", text: getErrorMessage(err) });
      }
    });
  };

  const reset = () => {
    if (!window.confirm(t(confirmReset))) return;
    startTransition(async () => {
      try {
        const res =
          scope.kind === "group"
            ? await resetGroupEventLayoutAction(scope.groupId, selected)
            : scope.kind === "event"
              ? await resetEventLayoutAction(scope.groupId, scope.eventId, selected)
              : await resetEventLayoutDefaultAction(selected);
        if (!res.ok) {
          setMessage({ tone: "error", text: res.error });
          return;
        }
        setEntries((m) => {
          const next = new Map(m);
          const cur = next.get(selected);
          if (cur) next.set(selected, { ...cur, saved: null });
          return next;
        });
        setDraft(draftFrom(entry?.base ?? null));
        dropEdit(selected);
        setDirty(false);
        setMessage({ tone: "success", text: t(revertedTo) });
      } catch (err) {
        setMessage({ tone: "error", text: getErrorMessage(err) });
      }
    });
  };

  const copyToken = (token: string) => {
    void navigator.clipboard?.writeText(`{${token}}`);
  };

  const addableTypes: EventLayoutBlock["type"][] = [
    "text",
    "section",
    "separator",
    ...(typeMeta?.supports_standings ? (["standings"] as const) : []),
    "buttons",
  ];

  return (
    <div className="space-y-4">
      {/* Type selector, grouped */}
      <div className="space-y-2">
        {groups.map(({ group, types }) => (
          <div key={group} className="flex flex-wrap items-center gap-1">
            <span className="text-osrs-parchment-dark/50 w-24 shrink-0 text-[11px] tracking-wide uppercase">
              {group}
            </span>
            {types.map((type) => (
              <button
                key={type.key}
                type="button"
                onClick={() => selectType(type.key)}
                className={`rounded px-2.5 py-1 text-sm transition-colors ${
                  type.key === selected
                    ? "bg-osrs-bronze text-osrs-parchment"
                    : "hover:bg-osrs-bronze/30 text-osrs-parchment-dark/80"
                }`}
              >
                {type.label}
                {entries.get(type.key)?.saved ? (
                  <span className="text-osrs-gold-bright ml-1">•</span>
                ) : null}
                {hosted && edits?.[type.key] ? (
                  <span className="ml-1 text-xs opacity-80">{t("unsaved")}</span>
                ) : null}
              </button>
            ))}
          </div>
        ))}
      </div>

      <p className="text-osrs-parchment-dark/60 text-xs">
        {typeMeta?.description} {hasSaved ? t(usesSaved) : t(followsBase)}
        {scope.kind === "defaults" &&
          ` ${defaultReach(`${typeLabel} layout`, scope.usage[selected])}`}
      </p>
      {scope.kind === "defaults" && (
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t(
            "A gold • marks a type whose default was edited here; the others are sent the built-in layout.",
          )}
        </p>
      )}

      {message && <Alert variant={message.tone}>{message.text}</Alert>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Blocks form */}
        <Card padding="p-5" className="space-y-4">
          <div>
            <label className="text-osrs-parchment mb-1 block text-sm font-medium">
              {t("Accent color")}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(draft.accent) ? draft.accent : "#1e1f22"}
                onChange={(e) => update((d) => ({ ...d, accent: e.target.value }))}
                className="border-osrs-bronze/40 h-9 w-10 cursor-pointer rounded border bg-transparent"
                aria-label={t("Accent color")}
              />
              <input
                type="text"
                value={draft.accent}
                onChange={(e) => update((d) => ({ ...d, accent: e.target.value }))}
                className={`${fieldInputClass} w-full`}
                placeholder={t("#FFD700 (blank = none)")}
              />
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-osrs-parchment text-sm font-medium">
                {t("Blocks")}
                <span className="text-osrs-parchment-dark/50 ml-2 text-xs font-normal">
                  {draft.blocks.length}/{maxBlocks}
                </span>
              </span>
              <div className="flex flex-wrap gap-1">
                {addableTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    disabled={draft.blocks.length >= maxBlocks}
                    onClick={() => addBlock(type)}
                    className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 rounded border px-2 py-1 text-xs disabled:opacity-40"
                  >
                    + {t(BLOCK_LABELS[type])}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              {draft.blocks.map((b, i) => (
                <BlockForm
                  key={i}
                  block={b}
                  index={i}
                  count={draft.blocks.length}
                  maxTextLen={maxTextLen}
                  onChange={(patch) => updateBlock(i, patch)}
                  onMove={(dir) => moveBlock(i, dir)}
                  onRemove={() =>
                    update((d) => ({ ...d, blocks: d.blocks.filter((_, j) => j !== i) }))
                  }
                />
              ))}
              {draft.blocks.length === 0 && (
                <p className="text-osrs-parchment-dark/50 text-xs">
                  {t("No blocks yet — add a text block to get started.")}
                </p>
              )}
            </div>
          </div>

          <div className="border-osrs-bronze/25 flex items-center gap-3 border-t pt-4">
            {!hosted && (
              <Button variant="secondary" onClick={save} disabled={pending || !dirty}>
                {pending
                  ? t("Saving…")
                  : t(
                      {
                        group: msg("Save layout"),
                        event: msg("Save override"),
                        defaults: msg("Save default"),
                      }[scope.kind],
                    )}
              </Button>
            )}
            {hosted && dirty && (
              <button
                type="button"
                onClick={() => dropEdit(selected)}
                className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 rounded border px-4 py-2 text-sm"
              >
                {t("Undo changes")}
              </button>
            )}
            {hasSaved && (
              <button
                type="button"
                onClick={reset}
                disabled={pending}
                className="border-osrs-bronze/40 hover:bg-osrs-bronze/30 rounded border px-4 py-2 text-sm disabled:opacity-50"
              >
                {t(revertLabel)}
              </button>
            )}
            {dirty && (
              <span className="text-osrs-parchment-dark/60 text-xs">
                {hosted
                  ? t("Saved with the button at the bottom of the page.")
                  : t("Unsaved changes")}
              </span>
            )}
          </div>
        </Card>

        {/* Preview + tokens */}
        <div className="space-y-4">
          <Card padding="p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-osrs-gold text-sm font-semibold">{t("Live preview")}</h3>
              <label className="text-osrs-parchment-dark/80 flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={useSamples}
                  onChange={(e) => setUseSamples(e.target.checked)}
                  className="accent-osrs-gold"
                />
                {own ? t("Fill in this event's details") : t("Fill tokens with sample data")}
              </label>
            </div>
            <ComponentsPreview
              draft={draft}
              typeMeta={typeMeta}
              meta={meta}
              useSamples={useSamples}
              own={own}
            />
            {own && useSamples && (
              <p className="text-osrs-parchment-dark/70 mt-2 text-xs">
                {t(
                  'Filled in from this event as it is saved now, with times in your own time zone. Anything marked "example" isn\'t known until it happens.',
                )}
              </p>
            )}
            <p className="text-osrs-parchment-dark/50 mt-2 text-xs">
              {t(
                "Lines containing a token with no value are dropped when the real message is sent — use one token per line for clean fallbacks.",
              )}
            </p>
          </Card>

          <Card padding="p-5">
            <h3 className="text-osrs-gold mb-2 text-sm font-semibold">
              {t("Tokens for {type}", { type: typeMeta?.label.toLowerCase() ?? selected })}
            </h3>
            <p className="text-osrs-parchment-dark/60 mb-3 text-xs">
              {t(
                "Click a token to copy it, then paste it into any text, thumbnail, or button URL. It is replaced with live data when the message is sent.",
              )}
            </p>
            <div className="space-y-1.5">
              {(typeMeta?.tokens ?? []).map((d) => (
                <button
                  key={d.token}
                  type="button"
                  onClick={() => copyToken(d.token)}
                  title={t("Click to copy")}
                  className="hover:bg-osrs-bronze/20 flex w-full items-baseline gap-2 rounded px-1.5 py-0.5 text-left"
                >
                  <code className="text-osrs-gold-bright shrink-0 text-xs">{`{${d.token}}`}</code>
                  <span className="text-osrs-parchment-dark/70 truncate text-xs">{d.help}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Per-event wrapper: fetches overrides + meta on mount so the big     */
/* event-discord surface only mounts a one-liner.                      */
/* ------------------------------------------------------------------ */
export function EventLayoutOverrides({
  groupId,
  eventId,
  types,
  edits,
  onEditsChange,
}: {
  groupId: number | null;
  eventId: number;
  /** Only offer these message types (a race uses a handful of them). */
  types?: string[];
  edits: LayoutEdits;
  onEditsChange: (next: LayoutEdits) => void;
}) {
  const t = useT();
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "error"; error: string }
    | { phase: "ready"; entries: LayoutEntry[]; meta: EventLayoutMeta; own?: EventMessagePreview }
  >({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [layoutsRes, metaRes, previewRes] = await Promise.all([
          getEventLayoutsAction(groupId, eventId),
          getEventLayoutMetaAction(),
          getEventMessagePreviewAction(groupId, eventId),
        ]);
        if (cancelled) return;
        if (!layoutsRes.ok) return setState({ phase: "error", error: layoutsRes.error });
        if (!metaRes.ok) return setState({ phase: "error", error: metaRes.error });
        setState({
          phase: "ready",
          entries: layoutsRes.data.layouts.map((l) => ({
            message_type: l.message_type,
            saved: l.override,
            base: l.effective,
          })),
          meta: metaRes.data,
          // The editor works without it: the preview shows generic examples.
          own: previewRes.ok ? previewRes.data : undefined,
        });
      } catch (err) {
        if (!cancelled) setState({ phase: "error", error: getErrorMessage(err) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, eventId]);

  if (state.phase === "loading")
    return <p className="text-osrs-parchment-dark/60 text-sm">{t("Loading layouts…")}</p>;
  if (state.phase === "error") return <Alert variant="error">{state.error}</Alert>;
  const entries = types
    ? state.entries.filter((e) => types.includes(e.message_type))
    : state.entries;
  return (
    <EventLayoutEditor
      // A message switched on or off above changes which layouts are offered.
      key={types?.join()}
      scope={{ kind: "event", groupId, eventId }}
      entries={entries}
      meta={state.meta}
      own={state.own}
      edits={edits}
      onEditsChange={onEditsChange}
    />
  );
}
