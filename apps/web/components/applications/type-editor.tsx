"use client";

/** One button of a panel: what it asks, who handles it, what happens then. */
import { useEffect, useRef, useState } from "react";
import type { Applications, PanelQuestion, PanelButton } from "@droptracker/api-types";
import { Alert, Badge, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { ManyOf, OneOf, roleOptions } from "@/components/discord-server/fields";
import { copySettings, DM_LIMITS, limitsOf, moved, type Problem } from "@/lib/applications";
import { channelsFor } from "@/lib/discord-server";
import { useT } from "@/lib/i18n/areas/groups";
import { IconButton } from "./panel-editor";
import { StatPicker } from "./stat-picker";

type RoleKey =
  | "staff_role_ids"
  | "view_role_ids"
  | "close_role_ids"
  | "ping_role_ids"
  | "accept_role_ids"
  | "accept_remove_role_ids";

const WAITS = [
  [15, "15 minutes"],
  [30, "30 minutes"],
  [60, "1 hour"],
  [180, "3 hours"],
  [720, "12 hours"],
  [1440, "1 day"],
  [4320, "3 days"],
  [10080, "1 week"],
] as const;

export function TypeEditor({
  groupId,
  type,
  others,
  dropdown,
  server,
  problems,
  onChange: set,
  onBack,
}: {
  groupId: number;
  type: PanelButton;
  others: PanelButton[];
  dropdown: boolean;
  server: Applications;
  problems: Problem[];
  onChange: (patch: Partial<PanelButton>) => void;
  onBack: () => void;
}) {
  const t = useT();
  const top = useRef<HTMLDivElement>(null);
  // In braces: newer browsers return a promise, which React would call as a cleanup.
  useEffect(() => {
    void top.current?.scrollIntoView();
  }, []);
  const dm = type.ask_in === "dm";
  const limits = limitsOf(type);
  const review = type.destination === "review";
  const setQ = (i: number, patch: Partial<PanelQuestion>) =>
    set({ questions: type.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });

  const channel = (
    key: "review_channel_id" | "category_id" | "transcript_channel_id",
    label: string,
    empty: string,
    hint?: string,
  ) => (
    <Field label={label} hint={hint}>
      {(aria) => (
        <OneOf
          options={channelsFor(
            server.channels,
            key === "category_id" ? "category" : undefined,
          ).map((c) => ({ id: c.id, label: c.label, group: c.category }))}
          value={type[key] ?? ""}
          empty={empty}
          onChange={(v) => set({ [key]: v || null })}
          disabled={false}
          aria={aria}
        />
      )}
    </Field>
  );
  const roles = (key: RoleKey, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      {(aria) => (
        <ManyOf
          options={roleOptions(server.roles, key.startsWith("accept"))}
          value={type[key]}
          max={25}
          add={t("Add a role")}
          onChange={(v) => set({ [key]: v })}
          disabled={false}
          aria={aria}
        />
      )}
    </Field>
  );
  const text = (
    key: "welcome_message" | "accept_message" | "deny_message",
    label: string,
    max: number,
    hint?: string,
  ) => (
    <Field label={label} hint={hint}>
      {(aria) => (
        <Textarea
          {...aria}
          className="w-full"
          rows={2}
          maxLength={max}
          value={type[key]}
          onChange={(e) => set({ [key]: e.target.value })}
        />
      )}
    </Field>
  );
  const tick = (
    key: "ping_staff" | "opener_can_close" | "use_threads" | "decisions",
    label: string,
    hint?: string,
  ) => (
    <label className="flex items-start gap-2.5 text-sm">
      <Checkbox
        className="mt-0.5 shrink-0"
        checked={type[key]}
        onChange={(e) => set({ [key]: e.target.checked })}
      />
      <span>
        <span className="text-osrs-parchment font-medium">{label}</span>
        {hint && <span className="text-osrs-parchment-dark/60 block text-xs">{hint}</span>}
      </span>
    </label>
  );

  const waits: (readonly [number, string])[] = WAITS.some(([m]) => m === type.dm_wait_minutes)
    ? [...WAITS]
    : [[type.dm_wait_minutes, `${type.dm_wait_minutes} minutes`], ...WAITS];
  const account = type.questions.some((q) => q.stat);
  const full = type.questions.length >= limits.questions;

  return (
    <div ref={top} className="scroll-mt-24 space-y-6">
      <div>
        <button
          type="button"
          onClick={onBack}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-sm"
        >
          ← {t("Back to the panel")}
        </button>
        <h2 className="text-osrs-gold mt-2 text-lg font-semibold">
          {type.label || t("No name")}
        </h2>
      </div>
      {problems.length > 0 && <Alert>{problems.map((x) => t(x.message)).join(" ")}</Alert>}

      <Card title={dropdown ? t("The choice") : t("The button")}>
        <div className="flex flex-wrap gap-4">
          <Field label={t("Name")} className="min-w-0 flex-1 basis-52">
            {(aria) => (
              <Input
                {...aria}
                className="w-full"
                maxLength={80}
                value={type.label}
                onChange={(e) => set({ label: e.target.value })}
              />
            )}
          </Field>
          <Field label={t("Emoji")}>
            {(aria) => (
              <Input
                {...aria}
                className="w-24"
                maxLength={100}
                value={type.emoji ?? ""}
                onChange={(e) => set({ emoji: e.target.value || null })}
              />
            )}
          </Field>
          {!dropdown && (
            <Field label={t("Color")}>
              {(aria) => (
                <Select
                  {...aria}
                  value={type.style}
                  onChange={(e) => set({ style: e.target.value as PanelButton["style"] })}
                >
                  <option value="primary">{t("Blue")}</option>
                  <option value="secondary">{t("Grey")}</option>
                  <option value="success">{t("Green")}</option>
                  <option value="danger">{t("Red")}</option>
                </Select>
              )}
            </Field>
          )}
        </div>
        {dropdown && (
          <Field label={t("Description")} hint={t("Shown under the name in the dropdown.")}>
            {(aria) => (
              <Input
                {...aria}
                className="w-full"
                maxLength={100}
                value={type.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            )}
          </Field>
        )}
        {others.length > 0 && (
          <Field
            label={t("Copy settings from")}
            hint={t("Everything except the name, emoji and description.")}
          >
            {(aria) => (
              <Select
                {...aria}
                className="w-full max-w-md"
                value=""
                onChange={(e) => {
                  const from = others[Number(e.target.value)];
                  if (e.target.value !== "" && from) set(copySettings(from, type));
                }}
              >
                <option value="">{t("Pick one")}</option>
                {others.map((o, i) => (
                  <option key={i} value={i}>
                    {o.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </Card>

      <Card
        title={t("Questions")}
        aside={`${type.questions.length}/${limits.questions}`}
      >
        <Field label={t("How to ask")}>
          {(aria) => (
            <Select
              {...aria}
              className="w-full max-w-md"
              value={type.ask_in}
              onChange={(e) => set({ ask_in: e.target.value as PanelButton["ask_in"] })}
            >
              <option value="dm">{t("In a DM, one at a time")}</option>
              <option value="form">{t("In a pop-up, all at once")}</option>
            </Select>
          )}
        </Field>
        {dm && (
          <Field
            label={t("If they stop answering, open a ticket after")}
            hint={t(
              "They're pinged in a private ticket and answer the rest there. This also happens right away if their DMs are closed.",
            )}
          >
            {(aria) => (
              <Select
                {...aria}
                value={type.dm_wait_minutes}
                onChange={(e) => set({ dm_wait_minutes: Number(e.target.value) })}
              >
                {waits.map(([m, label]) => (
                  <option key={m} value={m}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {account && dm && (
          <p className="text-osrs-parchment-dark/70 text-xs">
            {t(
              "We ask for their in-game name first, then fill in what we know. If something is missing, they can set up The DropTracker and check again, or answer it themselves.",
            )}
          </p>
        )}
        {account && !dm && (
          <p className="text-osrs-red text-xs">
            {t("Questions about their account only work when asked in DMs.")}
          </p>
        )}
        {!dm &&
          (type.questions.length > limits.questions ||
            type.questions.some((q) => q.label.length > limits.label)) && (
            <p className="text-osrs-red text-xs">
              {t(
                "A pop-up can have 5 questions of up to 45 characters. Shorten them, or ask in DMs.",
              )}
            </p>
          )}
        {type.questions.length > 0 && (
          <ol className="space-y-2">
            {type.questions.map((q, i) => (
              <li
                key={i}
                className="border-osrs-bronze/30 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-2.5"
              >
                <Input
                  className="min-w-0 flex-1 basis-60"
                  aria-label={t("Question {n}", { n: i + 1 })}
                  placeholder={t("Your question")}
                  maxLength={Math.max(limits.label, q.label.length)}
                  value={q.label}
                  onChange={(e) => setQ(i, { label: e.target.value })}
                />
                {q.stat && (
                  <Badge variant="green" size="sm">
                    {t("Filled in if we can")}
                  </Badge>
                )}
                {!dm && (
                  <Select
                    aria-label={t("Size of answer {n}", { n: i + 1 })}
                    value={q.style}
                    onChange={(e) => setQ(i, { style: e.target.value as PanelQuestion["style"] })}
                  >
                    <option value="short">{t("Short")}</option>
                    <option value="paragraph">{t("Long")}</option>
                  </Select>
                )}
                <label className="flex items-center gap-1.5 text-xs">
                  <Checkbox
                    checked={q.required}
                    onChange={(e) => setQ(i, { required: e.target.checked })}
                  />
                  {t("Required")}
                </label>
                <span className="flex">
                  <IconButton
                    label={t("Move question {n} up", { n: i + 1 })}
                    disabled={i === 0}
                    onClick={() => set({ questions: moved(type.questions, i, -1) })}
                  >
                    ↑
                  </IconButton>
                  <IconButton
                    label={t("Move question {n} down", { n: i + 1 })}
                    disabled={i === type.questions.length - 1}
                    onClick={() => set({ questions: moved(type.questions, i, 1) })}
                  >
                    ↓
                  </IconButton>
                  <IconButton
                    label={t("Remove question {n}", { n: i + 1 })}
                    onClick={() => set({ questions: type.questions.filter((_, j) => j !== i) })}
                  >
                    ×
                  </IconButton>
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={full}
            onClick={() =>
              set({ questions: [...type.questions, { label: "", style: "short", required: true }] })
            }
          >
            {t("Add a question")}
          </Button>
          {server.account_questions && (
            <StatPicker
              groupId={groupId}
              used={type.questions.flatMap((q) => q.stat ?? [])}
              disabled={type.questions.length >= DM_LIMITS.questions}
              onPick={(s) =>
                // Looking an account up takes a conversation, so it needs DMs.
                set({
                  ask_in: "dm",
                  questions: [
                    ...type.questions,
                    { label: s.question, style: "short", required: true, stat: s.key },
                  ],
                })
              }
            />
          )}
        </div>
      </Card>

      <Card title={t("What happens next")}>
        <Field
          label={t("When someone finishes")}
          hint={review ? t("Staff claim it there and can open a private ticket from it.") : undefined}
        >
          {(aria) => (
            <Select
              {...aria}
              className="w-full max-w-md"
              value={type.destination}
              onChange={(e) => set({ destination: e.target.value as PanelButton["destination"] })}
            >
              <option value="review">{t("Post it in a staff channel")}</option>
              <option value="ticket">{t("Open a private ticket right away")}</option>
            </Select>
          )}
        </Field>
        {review &&
          channel(
            "review_channel_id",
            t("Staff channel"),
            t("Pick a staff channel"),
            t("Everyone who can see this channel can read the requests."),
          )}
        {tick(
          "decisions",
          t("Accept and Deny buttons"),
          t("For applications. The member is told the answer, with your reason."),
        )}
        {type.decisions && (
          <>
            {roles("accept_role_ids", t("Roles to give when accepted"))}
            {roles("accept_remove_role_ids", t("Roles to take away when accepted"))}
            {server.roles.some((r) => r.blocked) && (
              <p className="text-osrs-parchment-dark/60 text-xs">
                {t(
                  "Greyed out roles can't be handed out: they're above GuildTracker's role, belong to a bot, or have moderator permissions only an Administrator can give.",
                )}
              </p>
            )}
            {text(
              "accept_message",
              t("Message when accepted"),
              1000,
              t("Leave it empty for a short standard message."),
            )}
            {text(
              "deny_message",
              t("Message when denied"),
              1000,
              t("Leave it empty for a short standard message."),
            )}
            <NumberField
              label={t("Days before they can try again")}
              hint={t("After being denied. 0 means right away.")}
              min={0}
              max={365}
              value={Math.round(type.reapply_hours / 24)}
              onChange={(v) => set({ reapply_hours: v * 24 })}
            />
          </>
        )}
      </Card>

      <Card title={t("Who handles it")}>
        {roles("staff_role_ids", t("Staff roles"), t("They can see, claim and answer."))}
        {tick("ping_staff", t("Ping staff for a new one"))}
        {type.ping_staff &&
          roles("ping_role_ids", t("Roles to ping"), t("Empty means the staff roles."))}
        {roles(
          "view_role_ids",
          t("Can also read"),
          t("They see the ticket but can't write in it."),
        )}
        {roles(
          "close_role_ids",
          type.decisions ? t("Can close, accept and deny") : t("Can close"),
          t("Empty means the staff roles. People with Manage Channels always can."),
        )}
      </Card>

      <details className="border-osrs-bronze/30 rounded-lg border">
        <summary className="text-osrs-gold cursor-pointer p-4 text-sm font-semibold">
          {t("The private ticket")}
        </summary>
        <div className="space-y-4 px-4 pb-4">
          {tick(
            "use_threads",
            t("Use private threads"),
            t("Instead of a new channel for every ticket."),
          )}
          {!type.use_threads &&
            channel("category_id", t("Make ticket channels in"), t("No category"))}
          {text("welcome_message", t("First message"), 2000, t("{user.mention} becomes a ping."))}
          <Field
            label={t("Ticket name")}
            hint={t("You can use {number} and {user}.")}
          >
            {(aria) => (
              <Input
                {...aria}
                className="w-full max-w-md"
                maxLength={64}
                value={type.name_template}
                onChange={(e) => set({ name_template: e.target.value })}
              />
            )}
          </Field>
          {channel(
            "transcript_channel_id",
            t("Send a copy of closed tickets to"),
            t("The server's default"),
          )}
          {tick("opener_can_close", t("Members can close their own ticket"))}
          <NumberField
            label={t("How many a member can have open at once")}
            min={1}
            max={10}
            value={type.max_open_per_user}
            onChange={(v) => set({ max_open_per_user: v })}
          />
        </div>
      </details>

      <div className="border-osrs-bronze/20 flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" onClick={onBack}>
          {t("Done")}
        </Button>
        <span className="text-osrs-parchment-dark/60 text-xs">
          {t("Nothing is saved until you save the panel.")}
        </span>
      </div>
    </div>
  );
}

function Card({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-osrs-bronze/30 space-y-4 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-osrs-gold text-sm font-semibold">{title}</h3>
        {aside && <span className="text-osrs-parchment-dark/60 text-xs tabular-nums">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** Keeps what is being typed, so the box can be emptied on the way to "12". */
function NumberField({
  label,
  hint,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={label} hint={hint}>
      {(aria) => (
        <Input
          {...aria}
          type="number"
          className="w-28"
          min={min}
          max={max}
          value={draft ?? String(value)}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Math.round(Number(e.target.value));
            if (e.target.value !== "" && Number.isFinite(n))
              onChange(Math.min(max, Math.max(min, n)));
          }}
          onBlur={() => setDraft(null)}
        />
      )}
    </Field>
  );
}
