"use client";

/**
 * Choosing between the two ways Discord can carry a notification.
 *
 * Group leaders are not Discord developers: "embed" and "components" mean
 * nothing to most of them, and the choice is invisible until members see the
 * result. So the explainer shows the same notification drawn both ways rather
 * than describing them.
 *
 * The per-type control keeps two questions apart. `FormatTabs` picks the
 * format being edited, and with it the editor on screen; `DeliveryStatus` says
 * which one members receive and holds the button that changes it. So either
 * format can be prepared while members still get the other.
 *
 * The illustration is static and deliberately not driven by the group's own
 * layout: it answers "what are these two things", which has to be answerable
 * before you have authored anything.
 */
import { useState } from "react";
import { Button, Card } from "@/components/ui";
import type { MessageFormat } from "@/lib/message-format";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

const ITEM_ICON = "https://www.droptracker.io/img/itemdb/4151.png";

/* ------------------------------------------------------------------ */
/* Static side-by-side illustration                                     */
/* ------------------------------------------------------------------ */

function MiniFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-[#313338] p-3 font-sans">
      <div className="flex items-start gap-2">
        <div className="bg-osrs-gold/90 flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
          <img src="/images/logo.png" alt="" className="h-5 w-5" />
        </div>
        <div className="min-w-0 grow">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[13px] font-medium text-white">DropTracker</span>
            <span className="rounded bg-[#5865f2] px-1 text-[9px] font-semibold text-white">
              APP
            </span>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** The classic bordered card: one thumbnail top-right, fields in columns. */
function EmbedExample() {
  return (
    <MiniFrame>
      <div className="mt-0.5 text-[13px] text-[#dbdee1]">
        <span className="font-semibold">RuneLite Ron</span> received a drop:
      </div>
      <div
        className="mt-1 rounded border-l-4 bg-[#2b2d31] py-2.5 pr-3 pl-3"
        style={{ borderLeftColor: "#c8aa6e" }}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 grow">
            <div className="text-[13px] font-semibold text-[#00a8fc]">Abyssal whip</div>
            <div className="mt-0.5 text-[13px] text-[#dbdee1]">
              G/E Value: <code className="rounded bg-black/40 px-1">1,624,461</code>
            </div>
            <div className="mt-2 flex gap-5">
              <div>
                <div className="text-[11px] font-semibold text-[#f2f3f5]">Player Stats</div>
                <div className="text-[12px] text-[#dbdee1]">August total: 48.2M</div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-[#f2f3f5]">Group Stats</div>
                <div className="text-[12px] text-[#dbdee1]">Tracked: 86</div>
              </div>
            </div>
          </div>
          <img src={ITEM_ICON} alt="" className="h-10 w-10 shrink-0 object-contain" />
        </div>
        <div className="mt-2 h-14 rounded bg-[#1e1f22]" />
        <div className="mt-1.5 text-[11px] text-[#949ba4]">Powered by DropTracker</div>
      </div>
    </MiniFrame>
  );
}

/** Components: image beside a chosen line, stacked images, link buttons. */
function ComponentsExample() {
  return (
    <MiniFrame>
      <div
        className="mt-1 rounded border-l-4 bg-[#2b2d31] py-2.5 pr-3 pl-3"
        style={{ borderLeftColor: "#c8aa6e" }}
      >
        <div className="text-[13px] text-[#dbdee1]">
          <span className="font-semibold">RuneLite Ron</span> received a drop:
        </div>
        <hr className="my-2 border-[#3f4147]" />
        <div className="flex items-start gap-3">
          <div className="min-w-0 grow">
            <div className="text-[15px] font-bold text-white">Abyssal whip</div>
            <div className="text-[13px] text-[#dbdee1]">
              G/E Value: <code className="rounded bg-black/40 px-1">1,624,461</code>
            </div>
            <div className="text-[13px] text-[#dbdee1]">
              from <span className="font-semibold">Abyssal demon</span>
            </div>
          </div>
          <img src={ITEM_ICON} alt="" className="h-12 w-12 shrink-0 object-contain" />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1">
          <div className="h-12 rounded bg-[#1e1f22]" />
          <div className="h-12 rounded bg-[#1e1f22]" />
        </div>
        <div className="mt-2 flex gap-1.5">
          <span className="rounded bg-[#4e5058] px-2 py-1 text-[11px] text-white">
            View profile <span className="opacity-70">↗</span>
          </span>
          <span className="rounded bg-[#4e5058] px-2 py-1 text-[11px] text-white">
            Wiki <span className="opacity-70">↗</span>
          </span>
        </div>
      </div>
    </MiniFrame>
  );
}

const EMBED_POINTS = [
  msg("The classic bordered card: a title, a description and fields in columns."),
  msg("One small picture in the corner, screenshot underneath."),
  msg("Nothing to build — edit the template and you're done."),
  msg("Discord doesn't allow dividers, link buttons or image galleries in an embed."),
];

const COMPONENT_POINTS = [
  msg(
    "Put a picture beside a line instead of under it — including a personal best next to the player's character.",
  ),
  msg("Show more than one screenshot at once."),
  msg("Add link buttons, headings and dividers."),
  msg("You arrange the message yourself, block by block."),
];

/**
 * The "what am I even choosing between" panel. Folded away: the format tabs
 * under it say the short version, and the editor is what people came for.
 */
export function MessageStyleExplainer() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <Card padding="p-5" className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-osrs-gold text-sm font-semibold">
            {t("Embeds and components — what's the difference?")}
          </h3>
          <p className="text-osrs-parchment-dark/70 mt-1 text-xs">
            {t(
              "Two ways Discord can carry the same notification. Every type is one or the other — Discord won't allow both in a single message — and you pick per type below.",
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright shrink-0 text-xs"
          aria-expanded={open}
        >
          {open ? t("Hide examples") : t("Show examples")}
        </button>
      </div>

      {open && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-osrs-parchment text-sm font-semibold">{t("Embed")}</span>
            </div>
            <EmbedExample />
            <ul className="text-osrs-parchment-dark/70 space-y-1 text-xs">
              {EMBED_POINTS.map((p) => (
                <li key={p} className="flex gap-1.5">
                  <span aria-hidden>•</span>
                  <span>{t(p)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-osrs-parchment text-sm font-semibold">{t("Components")}</span>
              <span className="border-osrs-gold/40 text-osrs-gold-bright rounded border px-1.5 py-0.5 text-[10px]">
                {t("More control")}
              </span>
            </div>
            <ComponentsExample />
            <ul className="text-osrs-parchment-dark/70 space-y-1 text-xs">
              {COMPONENT_POINTS.map((p) => (
                <li key={p} className="flex gap-1.5">
                  <span aria-hidden>•</span>
                  <span>{t(p)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <p className="text-osrs-parchment-dark/50 text-xs">
        {t(
          "Not sure? Stay on the embed. Switching is instant and reversible, and your layout is kept either way.",
        )}
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Per-type format                                                      */
/* ------------------------------------------------------------------ */

function FormatTab({
  title,
  summary,
  editing,
  live,
  unsaved,
  disabled,
  onSelect,
}: {
  title: string;
  summary: string;
  editing: boolean;
  live: boolean;
  unsaved: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      role="tab"
      aria-selected={editing}
      onClick={onSelect}
      disabled={disabled}
      className={`rounded-lg border p-3 text-left transition-colors ${
        editing
          ? "border-osrs-gold bg-osrs-gold/10"
          : "border-osrs-bronze/35 hover:border-osrs-bronze hover:bg-osrs-bronze/15 disabled:cursor-not-allowed disabled:opacity-50"
      }`}
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-osrs-parchment text-base font-semibold">{title}</span>
        {editing && (
          <span className="text-osrs-gold-bright text-[11px] font-medium">{t("Editing")}</span>
        )}
        {unsaved && (
          <span className="text-osrs-parchment-dark/70 text-[11px]">{t("Unsaved changes")}</span>
        )}
        {live && (
          <span className="border-osrs-green/50 bg-osrs-green/10 text-osrs-green ml-auto rounded border px-1.5 py-0.5 text-[11px] font-medium">
            {t("Members get this")}
          </span>
        )}
      </span>
      <span className="text-osrs-parchment-dark/70 mt-1 block text-xs">{summary}</span>
    </button>
  );
}

/** Picks which format of one notification type is on screen. Changes nothing
 * for members. */
export function FormatTabs({
  typeLabel,
  editing,
  live,
  unsaved,
  componentsAvailable,
  onEdit,
}: {
  typeLabel: string;
  editing: MessageFormat;
  live: MessageFormat;
  unsaved: Record<MessageFormat, boolean>;
  /** False for the lootboard, which Discord only gets as an embed. */
  componentsAvailable: boolean;
  onEdit: (format: MessageFormat) => void;
}) {
  const t = useT();
  return (
    <div
      role="tablist"
      aria-label={t("Message format for {type}", { type: typeLabel })}
      className="grid gap-2 sm:grid-cols-2"
    >
      <FormatTab
        title={t("Embed")}
        summary={t("Title, description, fields and one large image.")}
        editing={editing === "embed"}
        live={live === "embed"}
        unsaved={unsaved.embed}
        onSelect={() => onEdit("embed")}
      />
      <FormatTab
        title={t("Components")}
        summary={
          componentsAvailable
            ? t("Blocks you arrange yourself: text, dividers, images and link buttons.")
            : t("Not available for this message. It is always sent as an embed.")
        }
        editing={editing === "components"}
        live={live === "components"}
        unsaved={unsaved.components}
        disabled={!componentsAvailable}
        onSelect={() => onEdit("components")}
      />
    </div>
  );
}

/**
 * What members receive, seen from the format being edited, with the button
 * that makes this format the one that is sent.
 */
export function DeliveryStatus({
  live,
  liveText,
  otherText,
  prepareText,
  sendLabel,
  disabled = false,
  onSend,
}: {
  live: boolean;
  liveText: string;
  /** What members receive instead. */
  otherText: string;
  prepareText?: string;
  sendLabel: string;
  disabled?: boolean;
  onSend: () => void;
}) {
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
        live ? "border-osrs-green/40 bg-osrs-green/5" : "border-osrs-gold/50 bg-osrs-gold/5"
      }`}
    >
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-osrs-parchment text-sm font-medium">{live ? liveText : otherText}</p>
        {!live && prepareText && (
          <p className="text-osrs-parchment-dark/70 mt-0.5 text-xs">{prepareText}</p>
        )}
      </div>
      {!live && (
        <Button type="button" onClick={onSend} disabled={disabled}>
          {sendLabel}
        </Button>
      )}
    </div>
  );
}
