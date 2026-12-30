"use client";

/**
 * A group's notification designs: one page for both message formats.
 *
 * Pick a notification type, then a format. The format on screen decides the
 * whole editor: an embed gets the embed form and embed preview, components get
 * the block builder and its preview. Which format members *receive* is a
 * separate, always visible fact with its own button, so either one can be
 * prepared while the other is still being sent (rules in
 * lib/message-format.ts).
 *
 * Both editors stay mounted and keep their unsaved edits per type, so moving
 * between formats and types loses nothing; leaving the page asks first.
 */
import { useCallback, useMemo, useState, useTransition } from "react";
import type {
  EmbedType,
  FooterType,
  GroupEmbedsResponse,
  NotificationFooters,
  NotificationLayoutEntry,
  NotificationLayoutMeta,
  NotificationLayoutTypeMeta,
  PlainTextChoice,
} from "@droptracker/api-types";
import { EMBED_TYPE_LABELS, isPlainTextEmbedType } from "@droptracker/api-types";
import { saveGroupNotificationLayoutAction } from "@/app/(site)/(admin)/groups/[id]/embeds/notification-layout-actions";
import {
  DiscordPreview,
  EMPTY_DRAFT,
  EmbedEditor,
  type EmbedDraft,
} from "@/components/embed-editor";
import { DeliveryStatus, FormatTabs } from "@/components/message-style";
import { NotificationLayoutEditor } from "@/components/notification-layout-editor";
import { Alert, Card } from "@/components/ui";
import { getErrorMessage } from "@/lib/errors";
import { useT } from "@/lib/i18n/areas/groups";
import {
  deliveryFor,
  editorTypeGroups,
  isEmbedType,
  type MessageFormat,
} from "@/lib/message-format";
import { resolveFooter } from "@/lib/notification-footers";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";

export function NotificationEditor({
  groupId,
  embeds,
  footers,
  plainText: initialPlainText,
  layouts,
  meta,
}: {
  groupId: number;
  embeds: GroupEmbedsResponse;
  footers: NotificationFooters | null;
  plainText: PlainTextChoice | null;
  layouts: NotificationLayoutEntry[];
  meta: NotificationLayoutMeta;
}) {
  const t = useT();
  const [entries, setEntries] = useState(
    () => new Map(layouts.map((l) => [l.notification_type, l])),
  );
  const [ownEmbeds, setOwnEmbeds] = useState<ReadonlySet<string>>(
    () => new Set(embeds.embeds.filter((e) => e.custom).map((e) => e.embed_type)),
  );
  const [plainText, setPlainText] = useState(initialPlainText);
  const [embedDirty, setEmbedDirty] = useState<string[]>([]);
  const [layoutDirty, setLayoutDirty] = useState<string[]>([]);

  const delivery = (type: string) =>
    deliveryFor(
      type,
      (key) => Boolean(entries.get(key)?.active),
      (key) => ownEmbeds.has(key),
    );

  const groups = useMemo(
    () =>
      editorTypeGroups(
        meta,
        layouts.map((l) => l.notification_type),
        (type) => t(EMBED_TYPE_LABELS[type]),
      ),
    [meta, layouts, t],
  );
  const [selected, setSelected] = useState<string>(groups[0]?.types[0]?.key ?? "drop");
  // The format on screen per type. It starts on what members receive and then
  // only moves when the leader moves it, never as a side effect of saving.
  const [views, setViews] = useState<Record<string, MessageFormat>>(() =>
    Object.fromEntries(
      groups.flatMap((g) => g.types.map((type) => [type.key, delivery(type.key).format])),
    ),
  );
  const view = views[selected] ?? "embed";
  const { format: liveFormat, via } = delivery(selected);

  useUnsavedChanges(
    embedDirty.length + layoutDirty.length > 0,
    t("You have unsaved changes that will be lost if you leave this page. Leave without saving?"),
  );

  const patchEntry = useCallback((type: string, patch: Partial<NotificationLayoutEntry>) => {
    setEntries((m) => {
      const cur = m.get(type);
      return cur ? new Map(m).set(type, { ...cur, ...patch }) : m;
    });
  }, []);

  /** Stop sending a type's layout. Writes the stored layout back unchanged, so
   * unsaved block edits stay unsaved. */
  const switchToEmbed = async (type: string): Promise<string | null> => {
    const entry = entries.get(type);
    if (!entry?.active || !entry.custom) return null;
    try {
      const res = await saveGroupNotificationLayoutAction(groupId, type, {
        ...entry.custom,
        active: false,
      });
      if (!res.ok) return res.error;
      patchEntry(type, { custom: res.data.layout, active: res.data.active });
      return null;
    } catch (err) {
      return getErrorMessage(err);
    }
  };

  const isPlain = (type: string) => isEmbedType(type) && isPlainTextEmbedType(type, plainText);
  const typeLabel =
    groups.flatMap((g) => g.types).find((type) => type.key === selected)?.label ?? selected;
  const typeMeta = meta.types.find((type) => type.key === selected);
  const componentsAvailable = entries.has(selected);

  const otherThanEmbed = via
    ? t("You're editing the embed, but duplicate pets are sent with your Pets components layout.")
    : t("You're editing the embed, but members receive the components layout.");
  const otherThanComponents = via
    ? t("You're editing the duplicate pet layout, but duplicates are sent with your Pets components layout.")
    : isPlain(selected)
      ? t("You're editing the components layout, but members receive this as text only.")
      : t("You're editing the components layout, but members receive the embed.");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {groups.map(({ group, types }) => (
          <div key={group} className="flex flex-wrap items-center gap-1">
            <span className="text-osrs-parchment-dark/50 w-24 shrink-0 text-[11px] tracking-wide uppercase">
              {group}
            </span>
            {types.map(({ key, label }) => {
              const sentAs =
                delivery(key).format === "components"
                  ? t("components")
                  : isPlain(key)
                    ? t("text only")
                    : null;
              const unsaved = embedDirty.includes(key) || layoutDirty.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={key === selected}
                  onClick={() => setSelected(key)}
                  className={`rounded px-2.5 py-1 text-sm transition-colors ${
                    key === selected
                      ? "bg-osrs-bronze text-osrs-parchment"
                      : "hover:bg-osrs-bronze/30 text-osrs-parchment-dark/80"
                  }`}
                >
                  {label}
                  {sentAs && (
                    <span className="text-osrs-green ml-1.5 text-[11px]">{sentAs}</span>
                  )}
                  {unsaved && (
                    <span className="text-osrs-gold-bright ml-1.5 text-[11px]">{t("unsaved")}</span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        <p className="text-osrs-parchment-dark/50 text-xs">
          {t("Types marked in green are sent as components or text only. The rest are sent as an embed.")}
        </p>
      </div>

      <FormatTabs
        typeLabel={typeLabel}
        editing={view}
        live={liveFormat}
        unsaved={{
          embed: embedDirty.includes(selected),
          components: layoutDirty.includes(selected),
        }}
        componentsAvailable={componentsAvailable}
        onEdit={(format) => setViews((v) => ({ ...v, [selected]: format }))}
      />

      {/* Both stay mounted: their unsaved edits live inside them. */}
      <div hidden={view !== "embed" || !isEmbedType(selected)}>
        <EmbedEditor
          scope={{ kind: "group", groupId }}
          initial={embeds}
          footers={footers}
          plainText={initialPlainText}
          embedded={{
            type: isEmbedType(selected) ? selected : "drop",
            live: liveFormat === "embed",
            needsOwnDesign: via !== null,
            liveNote: otherThanEmbed,
            switchToEmbed,
            onDirtyChange: setEmbedDirty,
            onCustomChange: (type: EmbedType, hasCustom) =>
              setOwnEmbeds((own) => {
                const next = new Set(own);
                if (hasCustom) next.add(type);
                else next.delete(type);
                return next;
              }),
            onPlainTextChange: setPlainText,
          }}
        />
      </div>
      {view === "embed" && !isEmbedType(selected) && (
        <BuiltInEmbed
          key={selected}
          type={selected}
          typeMeta={typeMeta}
          footers={footers}
          live={liveFormat === "embed"}
          liveNote={otherThanEmbed}
          onSend={() => switchToEmbed(selected)}
        />
      )}
      <div hidden={view !== "components"}>
        <NotificationLayoutEditor
          scope={{ kind: "group", groupId }}
          entries={layouts}
          meta={meta}
          embedded={{
            type: componentsAvailable ? selected : (layouts[0]?.notification_type ?? "drop"),
            entries,
            onEntryChange: patchEntry,
            liveNote: otherThanComponents,
            onDirtyChange: setLayoutDirty,
          }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Embeds without a template                                            */
/* ------------------------------------------------------------------ */

/** The embeds the bot builds in code for the two milestone types, mirroring
 * disc `_build_default_kc_embed` / `_build_default_rank_embed` and the line
 * sent above them. */
const BUILT_IN: Record<string, { footer: FooterType; draft: Partial<EmbedDraft> }> = {
  kc_milestone: {
    footer: "kc",
    draft: {
      content: "{player_name} reached {kc_achievement}!",
      title: "Kill Count Milestone",
      description: "{player_name} reached **{kc_achievement}**!",
      fields: [{ name: "Kill Count", value: "`{kill_count}`", inline: true }],
    },
  },
  rank_milestone: {
    footer: "rank",
    draft: {
      content: "{player_name} entered the top {rank_threshold} on {metric_label}!",
      title: "Hiscores Rank Milestone",
      description: "{player_name} entered the **top {rank_threshold}** on **{metric_label}**!",
      fields: [
        { name: "Rank", value: "`{rank}`", inline: true },
        { name: "Kill Count", value: "`{metric_value}`", inline: true },
      ],
    },
  },
};

/** The embed side of a type whose embed can't be edited: what it looks like,
 * and the same switch the editors have. */
function BuiltInEmbed({
  type,
  typeMeta,
  footers,
  live,
  liveNote,
  onSend,
}: {
  type: string;
  typeMeta: NotificationLayoutTypeMeta | undefined;
  footers: NotificationFooters | null;
  live: boolean;
  liveNote: string;
  onSend: () => Promise<string | null>;
}) {
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const builtIn = BUILT_IN[type];

  return (
    <div className="space-y-4">
      <DeliveryStatus
        live={live}
        liveText={t("Members receive this embed.")}
        otherText={liveNote}
        sendLabel={t("Send as embed")}
        disabled={pending}
        onSend={() =>
          startTransition(async () => {
            setError(await onSend());
          })
        }
      />
      {error && <Alert variant="error">{error}</Alert>}
      <Card padding="p-5" className="space-y-3">
        <p className="text-osrs-parchment-dark/80 text-sm">
          {t(
            "This embed is built in and can't be edited. To design this message yourself, use components.",
          )}
        </p>
        {builtIn && (
          <DiscordPreview
            draft={{ ...EMPTY_DRAFT, color: "#c8aa6e", ...builtIn.draft }}
            docs={(typeMeta?.tokens ?? []).map((d) => ({
              token: `{${d.token}}`,
              help: d.help,
              sample: d.sample,
            }))}
            useSamples
            showContent
            footer={resolveFooter(footers, builtIn.footer)}
          />
        )}
      </Card>
    </div>
  );
}
