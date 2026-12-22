"use client";

/** Form controls for GuildTracker settings, drawn from the field list the
 * server sends (packages/api-types/src/discord-server.ts). */
import { useRef, useState } from "react";
import type {
  DiscordServerChannel,
  DiscordServerField,
  DiscordServerRole,
} from "@droptracker/api-types";
import { Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { blankRow, channelsFor, DURATION_UNITS, durationUnit } from "@/lib/discord-server";
import { useT } from "@/lib/i18n/areas/groups";

export interface FieldContext {
  channels: DiscordServerChannel[];
  roles: DiscordServerRole[];
  disabled: boolean;
  /** Where a setting that isn't offered here is changed instead. */
  moreUrl: string | null;
}

interface ControlProps {
  field: DiscordServerField;
  value: unknown;
  onChange: (v: unknown) => void;
  ctx: FieldContext;
}

type Aria = { id?: string; "aria-describedby"?: string; "aria-label"?: string };
type Option = { id: string; label: string; group?: string | null; blocked?: string | null };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const rows = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** One setting: its label, help text and control. */
export function SettingField({ field, value, onChange, ctx }: ControlProps) {
  const t = useT();
  if (field.type === "bool")
    return (
      <label className="flex items-start gap-2.5 text-sm">
        <Checkbox
          className="mt-0.5 shrink-0"
          checked={Boolean(value)}
          disabled={ctx.disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>
          <span className="text-osrs-parchment font-medium">{field.label}</span>
          {field.help && (
            <span className="text-osrs-parchment-dark/60 block text-xs">{field.help}</span>
          )}
        </span>
      </label>
    );
  if (field.type === "group") {
    const obj = (value ?? {}) as Record<string, unknown>;
    // A message that is off only needs its switch.
    const off = field.fields?.some((f) => f.key === "enabled") && !obj.enabled;
    return (
      <fieldset className="border-osrs-bronze/30 space-y-4 rounded-lg border p-4">
        <legend className="text-osrs-gold px-1.5 text-sm font-semibold">{field.label}</legend>
        {(field.fields ?? [])
          .filter((f) => !off || f.key === "enabled")
          .filter((f) => f.type !== "embed" || obj.use_embed !== false)
          .map((f) => (
            <SettingField
              key={f.key}
              field={f}
              value={obj[f.key]}
              ctx={ctx}
              onChange={(v) => onChange({ ...obj, [f.key]: v })}
            />
          ))}
      </fieldset>
    );
  }
  if (field.type === "list" || field.type === "multiselect")
    return (
      <fieldset>
        <legend className="text-osrs-parchment text-sm font-medium">{field.label}</legend>
        {field.help && <p className="text-osrs-parchment-dark/60 text-xs">{field.help}</p>}
        <div className="mt-2">
          {field.type === "list" ? (
            <ListControl field={field} value={value} onChange={onChange} ctx={ctx} />
          ) : (
            <OptionChecks
              options={field.options ?? []}
              value={value}
              onChange={onChange}
              ctx={ctx}
            />
          )}
        </div>
      </fieldset>
    );
  if (!KNOWN.has(field.type))
    return (
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("{setting} is changed on GuildTracker.", { setting: field.label })}{" "}
        {ctx.moreUrl && (
          <a
            href={ctx.moreUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-osrs-gold underline"
          >
            {t("Open it there")}
          </a>
        )}
      </p>
    );
  return (
    <Field label={field.label} hint={field.help}>
      {(aria) => (
        <Control
          field={field}
          value={value}
          onChange={onChange}
          ctx={ctx}
          aria={{ id: aria.id, "aria-describedby": aria["aria-describedby"] }}
        />
      )}
    </Field>
  );
}

const KNOWN = new Set([
  "int",
  "float",
  "duration",
  "str",
  "text",
  "color",
  "select",
  "channel",
  "channels",
  "role",
  "roles",
]);

function Control({ field, value, onChange, ctx, aria }: ControlProps & { aria: Aria }) {
  const t = useT();
  const { disabled } = ctx;
  switch (field.type) {
    case "int":
    case "float":
      return (
        <Input
          {...aria}
          type="number"
          className="w-32"
          min={field.min}
          max={field.max}
          step={field.type === "float" ? "any" : 1}
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        />
      );
    case "duration":
      return <DurationControl value={value} onChange={onChange} disabled={disabled} aria={aria} />;
    case "color":
      return (
        <input
          {...aria}
          type="color"
          className="border-osrs-bronze/40 h-9 w-16 cursor-pointer rounded border bg-transparent"
          value={`#${Number(value ?? 0)
            .toString(16)
            .padStart(6, "0")}`}
          disabled={disabled}
          onChange={(e) => onChange(parseInt(e.target.value.slice(1), 16))}
        />
      );
    case "select":
      return (
        <Select
          {...aria}
          value={String(value ?? "")}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          {(field.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      );
    case "str":
    case "text":
      return (
        <TextControl
          field={field}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria={aria}
        />
      );
    default: {
      const isRole = field.type.startsWith("role");
      const options = isRole
        ? roleOptions(ctx.roles, field.grants)
        : channelsFor(ctx.channels, field.channel_kind, { any: field.type === "channels" }).map(
            (c) => ({ id: c.id, label: c.label, group: c.category }),
          );
      const empty = isRole ? t("No role") : t("No channel");
      if (field.type === "role" || field.type === "channel")
        return (
          <OneOf
            options={options}
            value={value === null || value === undefined ? "" : String(value)}
            empty={empty}
            onChange={(v) => onChange(v || null)}
            disabled={disabled}
            aria={aria}
          />
        );
      return (
        <ManyOf
          options={options}
          value={strings(value)}
          max={field.max_items}
          add={isRole ? t("Add a role") : t("Add a channel")}
          onChange={onChange}
          disabled={disabled}
          aria={aria}
        />
      );
    }
  }
}

export function roleOptions(roles: DiscordServerRole[], grants?: boolean): Option[] {
  return [...roles]
    .sort((a, b) => (b.position ?? 0) - (a.position ?? 0))
    .map((r) => ({
      id: r.id,
      label: `@${r.name ?? r.id}`,
      blocked: grants ? r.blocked : null,
    }));
}

function OptionList({ options }: { options: Option[] }) {
  const groups = new Map<string, Option[]>();
  for (const o of options) groups.set(o.group ?? "", [...(groups.get(o.group ?? "") ?? []), o]);
  const item = (o: Option) => (
    <option key={o.id} value={o.id} disabled={Boolean(o.blocked)} title={o.blocked ?? undefined}>
      {o.label}
    </option>
  );
  return (
    <>
      {[...groups].map(([name, list]) =>
        name ? (
          <optgroup key={name} label={name}>
            {list.map(item)}
          </optgroup>
        ) : (
          list.map(item)
        ),
      )}
    </>
  );
}

export function OneOf({
  options,
  value,
  empty,
  onChange,
  disabled,
  aria,
}: {
  options: Option[];
  value: string;
  empty: string;
  onChange: (v: string) => void;
  disabled: boolean;
  aria: Aria;
}) {
  const t = useT();
  return (
    <Select
      {...aria}
      className="w-full max-w-md"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{empty}</option>
      {value && !options.some((o) => o.id === value) && (
        <option value={value}>{t("No longer on the server")}</option>
      )}
      <OptionList options={options} />
    </Select>
  );
}

export function ManyOf({
  options,
  value,
  max,
  add,
  onChange,
  disabled,
  aria,
}: {
  options: Option[];
  value: string[];
  max?: number;
  add: string;
  onChange: (v: string[]) => void;
  disabled: boolean;
  aria: Aria;
}) {
  const t = useT();
  const full = max !== undefined && value.length >= max;
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((id) => {
            const label = options.find((o) => o.id === id)?.label ?? t("No longer on the server");
            return (
              <li
                key={id}
                className="border-osrs-bronze/40 flex max-w-full items-center gap-1.5 rounded border px-2 py-1 text-xs"
              >
                <span className="truncate">{label}</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(value.filter((x) => x !== id))}
                  aria-label={t("Remove {name}", { name: label })}
                  className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright disabled:opacity-50"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Select
        {...aria}
        className="w-full max-w-md"
        value=""
        disabled={disabled || full}
        onChange={(e) => e.target.value && onChange([...value, e.target.value])}
      >
        <option value="">{full ? t("That's the most you can add") : add}</option>
        <OptionList options={options.filter((o) => !value.includes(o.id))} />
      </Select>
    </div>
  );
}

const grantsRoles = (fields: DiscordServerField[]): boolean =>
  fields.some((f) => f.grants || grantsRoles(f.fields ?? []));

/** Said once per form, not under every role box. */
export function BlockedRolesNote({
  fields,
  roles,
}: {
  fields: DiscordServerField[];
  roles: DiscordServerRole[];
}) {
  const t = useT();
  if (!grantsRoles(fields) || !roles.some((r) => r.blocked)) return null;
  return (
    <p className="text-osrs-parchment-dark/60 text-xs">
      {t(
        "Greyed out roles can't be handed out: they're above GuildTracker's role, belong to a bot, or have moderator permissions only an Administrator can give.",
      )}
    </p>
  );
}

function DurationControl({
  value,
  onChange,
  disabled,
  aria,
}: {
  value: unknown;
  onChange: (v: unknown) => void;
  disabled: boolean;
  aria: Aria;
}) {
  const t = useT();
  const [unit, setUnit] = useState(() => durationUnit(Number(value ?? 0)));
  const label = (s: number) =>
    s === 86400 ? t("days") : s === 3600 ? t("hours") : s === 60 ? t("minutes") : t("seconds");
  return (
    <div className="flex gap-2">
      <Input
        {...aria}
        type="number"
        min={0}
        step="any"
        className="w-28"
        value={value === "" ? "" : String(Number(value ?? 0) / unit)}
        disabled={disabled}
        onChange={(e) =>
          onChange(e.target.value === "" ? "" : Math.round(Number(e.target.value) * unit))
        }
      />
      <Select
        aria-label={t("Unit")}
        value={unit}
        disabled={disabled}
        onChange={(e) => {
          const next = Number(e.target.value);
          // "10 minutes" switched to hours means 10 hours, not 0.17.
          if (value !== "") onChange(Math.round((Number(value ?? 0) / unit) * next));
          setUnit(next);
        }}
      >
        {DURATION_UNITS.map((u) => (
          <option key={u.seconds} value={u.seconds}>
            {label(u.seconds)}
          </option>
        ))}
      </Select>
    </div>
  );
}

function TextControl({
  field,
  value,
  onChange,
  disabled,
  aria,
}: {
  field: DiscordServerField;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled: boolean;
  aria: Aria;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const text = String(value ?? "");
  const insert = (token: string) => {
    const at = ref.current?.selectionStart ?? text.length;
    const end = ref.current?.selectionEnd ?? at;
    onChange((text.slice(0, at) + token + text.slice(end)).slice(0, field.max_length));
    ref.current?.focus();
  };
  const shared = {
    ...aria,
    ref,
    value: text,
    maxLength: field.max_length,
    disabled,
    className: "w-full",
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return (
    <div className="space-y-2">
      {field.type === "text" ? (
        <Textarea rows={3} {...shared} />
      ) : (
        <Input type="text" {...shared} />
      )}
      {field.vars && field.vars.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {field.vars.map((v) => (
            <button
              key={v.token}
              type="button"
              title={v.desc}
              disabled={disabled}
              onClick={() => insert(v.token)}
              className="border-osrs-bronze/40 hover:border-osrs-gold rounded border px-1.5 py-0.5 font-mono text-[11px] disabled:opacity-50"
            >
              {v.token}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Tick boxes for a set of options. Section cards pass only their own, and the
 * ones that aren't shown are left as they are. */
export function OptionChecks({
  options,
  value,
  onChange,
  ctx,
}: {
  options: { value: string; label: string }[];
  value: unknown;
  onChange: (v: unknown) => void;
  ctx: FieldContext;
}) {
  const chosen = strings(value);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => (
        <label key={o.value} className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={chosen.includes(o.value)}
            disabled={ctx.disabled}
            onChange={(e) =>
              onChange(
                e.target.checked ? [...chosen, o.value] : chosen.filter((x) => x !== o.value),
              )
            }
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

/** XP multipliers keep their role or channel in a plain text setting next to
 * a "Type" choice; show the matching picker instead of an id box. */
function rowField(f: DiscordServerField, row: Record<string, unknown>): DiscordServerField {
  if (f.key !== "target_id" || f.type !== "str") return f;
  return row.kind === "channel"
    ? { ...f, type: "channel", label: "Channel", channel_kind: "any" }
    : { ...f, type: "role", label: "Role" };
}

function ListControl({ field, value, onChange, ctx }: ControlProps) {
  const t = useT();
  const list = rows(value);
  const fields = field.fields ?? [];
  const full = field.max_items !== undefined && list.length >= field.max_items;
  return (
    <div className="space-y-3">
      {list.map((row, i) => (
        <div
          key={i}
          className="border-osrs-bronze/30 flex flex-wrap items-end gap-3 rounded-lg border p-3"
        >
          {fields.map((raw) => {
            const f = rowField(raw, row);
            return (
              <div key={f.key} className="min-w-36 flex-1">
                <SettingField
                  field={f}
                  value={row[f.key]}
                  ctx={ctx}
                  onChange={(v) => {
                    const next = { ...row, [f.key]: v ?? (raw.type === "str" ? "" : null) };
                    if (f.key === "kind" && "target_id" in row) next.target_id = "";
                    onChange(list.map((r, j) => (j === i ? next : r)));
                  }}
                />
              </div>
            );
          })}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={ctx.disabled}
            onClick={() => onChange(list.filter((_, j) => j !== i))}
          >
            {t("Remove")}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={ctx.disabled || full}
        onClick={() => onChange([...list, blankRow(fields)])}
      >
        {full ? t("That's the most you can add") : t("Add")}
      </Button>
    </div>
  );
}
