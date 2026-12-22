"use client";

/** One panel: the message on Discord and the buttons under it. */
import { useEffect, useRef, useState, useTransition } from "react";
import type { Applications, TicketPanel, PanelButton } from "@droptracker/api-types";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { OneOf } from "@/components/discord-server/fields";
import {
  blankType,
  duplicateType,
  MAX_TYPES,
  moved,
  problemsOf,
  setReviewChannel,
  sharedReviewChannel,
} from "@/lib/applications";
import { channelsFor } from "@/lib/discord-server";
import { useT } from "@/lib/i18n/areas/groups";
import { TypeEditor } from "./type-editor";

const DEFAULT_COLOR = 0x5865f2;
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function PanelEditor({
  groupId,
  initial,
  server,
  onSave,
  onBack,
}: {
  groupId: number;
  initial: TicketPanel;
  server: Applications;
  onSave: (panel: TicketPanel, alsoPost: boolean) => Promise<string | null>;
  onBack: () => void;
}) {
  const t = useT();
  const [panel, setPanel] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [pending, start] = useTransition();
  const top = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(panel) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Coming from a button further down the page.
  // In braces: newer browsers return a promise, which React would call as a cleanup.
  useEffect(() => {
    void top.current?.scrollIntoView();
  }, [open]);

  const set = (patch: Partial<TicketPanel>) => setPanel((p) => ({ ...p, ...patch }));
  const setType = (i: number, patch: Partial<PanelButton>) =>
    setPanel((p) => ({ ...p, types: p.types.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const add = (type: PanelButton) => {
    set({ types: [...panel.types, type] });
    setOpen(panel.types.length);
  };

  const current = open === null ? undefined : panel.types[open];
  if (open !== null && current)
    return (
      <TypeEditor
        groupId={groupId}
        type={current}
        others={panel.types.filter((_, i) => i !== open)}
        dropdown={panel.kind === "select"}
        server={server}
        problems={tried ? problemsOf(panel).filter((x) => x.type === open) : []}
        onChange={(patch) => setType(open, patch)}
        onBack={() => setOpen(null)}
      />
    );

  const channels = channelsFor(server.channels, undefined).map((c) => ({
    id: c.id,
    label: c.label,
    group: c.category,
  }));
  const problems = problemsOf(panel);
  const review = sharedReviewChannel(panel);
  const save = (alsoPost: boolean) => {
    setTried(true);
    setError(null);
    if (problems.length > 0) return;
    start(async () => setError(await onSave(panel, alsoPost)));
  };
  const back = () => {
    if (!dirty || window.confirm(t("Leave without saving your changes?"))) onBack();
  };

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <div>
        <button
          type="button"
          onClick={back}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          ← {t("All panels")}
        </button>
        <h2 className="text-osrs-gold mt-2 text-lg font-semibold">
          {initial.id ? t("Edit panel") : t("New panel")}
        </h2>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Field label={t("Post it in")} hint={t("Where members see the buttons.")}>
            {(aria) => (
              <OneOf
                options={channels}
                value={panel.channel_id ?? ""}
                empty={t("Pick a channel")}
                onChange={(v) => set({ channel_id: v || null })}
                disabled={pending}
                aria={aria}
              />
            )}
          </Field>
          {review !== undefined && (
            <Field
              label={t("Send requests to")}
              hint={t(
                "Staff read, claim and answer them here. Everyone who can see this channel can read them.",
              )}
            >
              {(aria) => (
                <OneOf
                  options={channels}
                  value={review ?? ""}
                  empty={t("Pick a staff channel")}
                  onChange={(v) => setPanel((p) => setReviewChannel(p, v || null))}
                  disabled={pending}
                  aria={aria}
                />
              )}
            </Field>
          )}
          <Field label={t("Title")}>
            {(aria) => (
              <Input
                {...aria}
                className="w-full"
                maxLength={256}
                value={panel.title}
                disabled={pending}
                onChange={(e) => set({ title: e.target.value })}
              />
            )}
          </Field>
          <Field label={t("Text")}>
            {(aria) => (
              <Textarea
                {...aria}
                className="w-full"
                rows={4}
                maxLength={4000}
                value={panel.description}
                disabled={pending}
                onChange={(e) => set({ description: e.target.value })}
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-4">
            <Field label={t("Show as")}>
              {(aria) => (
                <Select
                  {...aria}
                  value={panel.kind}
                  disabled={pending}
                  onChange={(e) => set({ kind: e.target.value as TicketPanel["kind"] })}
                >
                  <option value="buttons">{t("Buttons")}</option>
                  <option value="select">{t("A dropdown menu")}</option>
                </Select>
              )}
            </Field>
            <Field label={t("Color")}>
              {(aria) => (
                <input
                  {...aria}
                  type="color"
                  className="border-osrs-bronze/40 block h-9 w-16 cursor-pointer rounded border bg-transparent"
                  value={hex(panel.color ?? DEFAULT_COLOR)}
                  disabled={pending}
                  onChange={(e) => set({ color: parseInt(e.target.value.slice(1), 16) })}
                />
              )}
            </Field>
          </div>
          {panel.kind === "select" && (
            <Field label={t("Text in the empty dropdown")}>
              {(aria) => (
                <Input
                  {...aria}
                  className="w-full"
                  maxLength={150}
                  placeholder={t("Choose one")}
                  value={panel.placeholder}
                  disabled={pending}
                  onChange={(e) => set({ placeholder: e.target.value })}
                />
              )}
            </Field>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-osrs-parchment mb-1 text-sm font-medium">{t("Preview")}</p>
          <PanelPreview panel={panel} />
        </div>
      </div>

      <section>
        <h3 className="text-osrs-gold font-semibold">
          {panel.kind === "select" ? t("Choices") : t("Buttons")}
        </h3>
        <p className="text-osrs-parchment-dark/60 mt-1 text-sm">
          {t("Each one has its own questions, staff roles and channel.")}
        </p>
        <ul className="divide-osrs-bronze/20 border-osrs-bronze/30 mt-3 divide-y rounded-lg border">
          {panel.types.map((type, i) => (
            <li key={type.id ?? `new-${i}`} className="flex flex-wrap items-center gap-3 p-3">
              <button
                type="button"
                className="min-w-0 flex-1 basis-52 text-left"
                disabled={pending}
                onClick={() => setOpen(i)}
              >
                <span className="text-osrs-parchment block truncate font-medium">
                  {emojiText(type.emoji)} {type.label || t("No name")}
                </span>
                <span className="text-osrs-parchment-dark/60 block truncate text-xs">
                  {type.destination === "review"
                    ? (channels.find((c) => c.id === type.review_channel_id)?.label ??
                      t("No staff channel yet"))
                    : t("Opens a private ticket")}
                  {" · "}
                  {t.plural(type.questions.length, "{count} question", "{count} questions")}
                </span>
                {tried && problems.some((x) => x.type === i) && (
                  <span className="text-osrs-red block text-xs">
                    {problems
                      .filter((x) => x.type === i)
                      .map((x) => t(x.message))
                      .join(" ")}
                  </span>
                )}
              </button>
              <div className="flex items-center gap-1">
                {panel.types.length > 1 && (
                  <>
                    <IconButton
                      label={t("Move {name} up", { name: type.label })}
                      disabled={pending || i === 0}
                      onClick={() => set({ types: moved(panel.types, i, -1) })}
                    >
                      ↑
                    </IconButton>
                    <IconButton
                      label={t("Move {name} down", { name: type.label })}
                      disabled={pending || i === panel.types.length - 1}
                      onClick={() => set({ types: moved(panel.types, i, 1) })}
                    >
                      ↓
                    </IconButton>
                    <IconButton
                      label={t("Remove {name}", { name: type.label })}
                      disabled={pending}
                      onClick={() => set({ types: panel.types.filter((_, j) => j !== i) })}
                    >
                      ×
                    </IconButton>
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending || panel.types.length >= MAX_TYPES}
                  onClick={() => add(duplicateType(type))}
                  aria-label={t("Copy {name}", { name: type.label })}
                >
                  {t("Copy")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pending}
                  onClick={() => setOpen(i)}
                  aria-label={t("Edit {name}", { name: type.label })}
                >
                  {t("Edit")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3"
          disabled={pending || panel.types.length >= MAX_TYPES}
          onClick={() => add(blankType({ label: t("New button"), review_channel_id: review ?? null }))}
        >
          {panel.types.length >= MAX_TYPES
            ? t("That's the most you can add")
            : panel.kind === "select"
              ? t("Add a choice")
              : t("Add a button")}
        </Button>
      </section>

      {tried && problems.length > 0 && (
        <Alert>
          {problems.map((x, i) => (
            <span key={i} className="block">
              {x.type !== null && `${panel.types[x.type]?.label || t("No name")}: `}
              {t(x.message)}
            </span>
          ))}
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}
      <div className="border-osrs-bronze/20 flex flex-wrap items-center gap-3 border-t pt-4">
        {initial.message_id ? (
          <Button type="button" disabled={!dirty || pending} onClick={() => save(false)}>
            {pending ? t("Saving…") : t("Save and update the message")}
          </Button>
        ) : (
          <>
            <Button type="button" disabled={pending} onClick={() => save(true)}>
              {pending ? t("Saving…") : t("Save and post")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending || (!dirty && Boolean(initial.id))}
              onClick={() => save(false)}
            >
              {t("Save for later")}
            </Button>
          </>
        )}
        {!server.enabled && (
          <span className="text-osrs-parchment-dark/60 text-xs">
            {t("Tickets are off, so the buttons won't do anything yet.")}
          </span>
        )}
      </div>
    </div>
  );
}

export function IconButton({
  label,
  children,
  ...rest
}: { label: string; children: React.ReactNode } & Pick<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "disabled" | "onClick"
>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className="text-osrs-parchment-dark/70 hover:text-osrs-gold-bright h-8 w-8 rounded text-base disabled:opacity-30"
    >
      {children}
    </button>
  );
}

/** A server's own emoji is text like <:name:123>; show its name. */
const emojiText = (emoji: string | null) => {
  const own = /^<a?:(\w+):\d+>$/.exec(emoji ?? "");
  return own ? `:${own[1]}:` : (emoji ?? "");
};

const BUTTON_COLORS: Record<PanelButton["style"], string> = {
  primary: "#5865f2",
  secondary: "#4e5058",
  success: "#248046",
  danger: "#da373c",
};

/** Roughly what Discord shows. */
function PanelPreview({ panel }: { panel: TicketPanel }) {
  const t = useT();
  return (
    <div className="rounded-lg bg-[#313338] p-4 text-sm text-[#dbdee1]">
      <div
        className="rounded border-l-4 bg-[#2b2d31] p-3"
        style={{ borderColor: hex(panel.color ?? DEFAULT_COLOR) }}
      >
        <p className="font-semibold break-words text-white">{panel.title}</p>
        <p className="mt-1 break-words whitespace-pre-wrap">{panel.description}</p>
      </div>
      {panel.kind === "select" ? (
        <div className="mt-2 rounded border border-[#1e1f22] bg-[#1e1f22]">
          <p className="flex justify-between px-3 py-2 text-[#949ba4]">
            {panel.placeholder || t("Choose one")} <span aria-hidden>▾</span>
          </p>
          <ul className="border-t border-[#313338]">
            {panel.types.map((x, i) => (
              <li key={i} className="px-3 py-1.5">
                <span className="text-white">
                  {emojiText(x.emoji)} {x.label}
                </span>
                {x.description && (
                  <span className="block text-xs text-[#949ba4]">{x.description}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {panel.types.map((x, i) => (
            <span
              key={i}
              className="max-w-full truncate rounded px-3 py-1.5 font-medium text-white"
              style={{ background: BUTTON_COLORS[x.style] }}
            >
              {emojiText(x.emoji)} {x.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
