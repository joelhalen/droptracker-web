"use client";

/**
 * List editor for the `<kind>_message_variants` config keys (type
 * "messagelist"): death, collection log, drop and personal best messages
 * (`kind`, see lib/message-kinds.ts). Add/remove message templates, one of
 * which the bot picks at random each time.
 * Stored as a JSON string array ("" = unset) — the same value the backend's
 * parse_death_variants reads (disc services/notification_service.py).
 *
 * The live preview mirrors the send path's two placements: the message as the
 * plain content line above the default death embed, or as the embed's
 * description (`death_message_as_embed_description`, threaded in as a prop so
 * the preview flips with the unsaved checkbox). Content mode substitutes the
 * plain-value samples because message content renders no markdown links.
 */
import { useMemo, useState } from "react";
import {
  MESSAGE_LIST_MAX_ENTRIES,
  MESSAGE_LIST_MAX_ENTRY_LENGTH,
  messageListIssue,
} from "@droptracker/api-types";
import type { MemberMessageType } from "@droptracker/api-types";
import type { PlaceholderDoc } from "@/lib/death-placeholders";
import { MESSAGE_KINDS, type MessageKindProfile } from "@/lib/message-kinds";
import { formatInline } from "@/components/components-v2-preview";
import { Button, Input } from "@/components/ui";
import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/groups";

/** Above this many rows the list gets a filter box and a "Remove all" button. */
const LONG_LIST_THRESHOLD = 10;

/** The empty-list note per kind: a whole sentence each, so Dutch can inflect the noun. */
const NO_CUSTOM_MESSAGES: Record<MemberMessageType, string> = {
  death: msg("No custom messages. The bot uses its default death message."),
  clog: msg("No custom messages. The bot uses its default collection log message."),
  drop: msg("No custom messages. The bot uses its default drop message."),
  pb: msg("No custom messages. The bot uses its default personal best message."),
};

function parseMessages(value: string): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((e): e is string => typeof e === "string") : [];
  } catch {
    return [];
  }
}

function unknownTokens(messages: string[], placeholders: PlaceholderDoc[]): string[] {
  const known = new Set(placeholders.map((d) => d.token));
  const out = new Set<string>();
  for (const message of messages) {
    for (const match of message.matchAll(/\{[a-z0-9_]+\}/gi)) {
      if (!known.has(match[0])) out.add(match[0]);
    }
  }
  return [...out];
}

function substituteSamples(
  text: string,
  placeholders: PlaceholderDoc[],
  overrides?: Record<string, string>,
): string {
  let out = text;
  for (const d of placeholders) {
    out = out.split(d.token).join(overrides?.[d.token] ?? d.sample);
  }
  return out;
}

export function DeathMessageListEditor({
  value,
  onChange,
  asEmbedDescription = false,
  disabled = false,
  kind = "death",
}: {
  value: string;
  onChange: (v: string) => void;
  asEmbedDescription?: boolean;
  disabled?: boolean;
  kind?: MemberMessageType;
}) {
  const t = useT();
  const profile = MESSAGE_KINDS[kind];
  const messages = useMemo(() => parseMessages(value), [value]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const commit = (list: string[]) => onChange(list.length ? JSON.stringify(list) : "");

  const issue = messageListIssue(value, t);
  const unknown = unknownTokens(messages, profile.placeholders);

  const previewMessage = messages[Math.min(previewIndex, Math.max(messages.length - 1, 0))];

  const longList = messages.length > LONG_LIST_THRESHOLD;
  const needle = longList ? filter.trim().toLowerCase() : "";
  // Keep each row's real index: edits and removals address the full list.
  const visible = messages
    .map((message, i) => ({ message, i }))
    .filter(({ message }) => !needle || message.toLowerCase().includes(needle));

  const addSuggested = () => {
    const existing = new Set(messages);
    const fresh = profile.suggested.filter((m) => !existing.has(m));
    commit([...messages, ...fresh].slice(0, MESSAGE_LIST_MAX_ENTRIES));
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(token);
      setTimeout(() => setCopied((c) => (c === token ? null : c)), 1200);
    } catch {
      /* clipboard unavailable — the token text is still visible to copy by hand */
    }
  };

  return (
    <div className="space-y-3">
      {longList && (
        <div className="flex items-center gap-2">
          <Input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            disabled={disabled}
            className="w-full disabled:cursor-not-allowed"
            placeholder={t("Filter {count} messages", { count: messages.length })}
            aria-label={t("Filter messages")}
          />
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="shrink-0"
            onClick={() => {
              if (!window.confirm(t("Remove all {count} messages?", { count: messages.length }))) return;
              commit([]);
              setFilter("");
              setPreviewIndex(0);
            }}
            disabled={disabled}
          >
            {t("Remove all")}
          </Button>
        </div>
      )}
      <div className="space-y-2">
        {visible.map(({ message, i }) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              type="text"
              value={message}
              maxLength={MESSAGE_LIST_MAX_ENTRY_LENGTH}
              onChange={(e) => commit(messages.map((m, j) => (j === i ? e.target.value : m)))}
              onFocus={() => setPreviewIndex(i)}
              disabled={disabled}
              className="w-full disabled:cursor-not-allowed"
              placeholder={t(profile.example)}
            />
            <button
              type="button"
              onClick={() => {
                commit(messages.filter((_, j) => j !== i));
                setPreviewIndex((p) => Math.max(0, Math.min(p, messages.length - 2)));
              }}
              disabled={disabled}
              className="text-osrs-parchment-dark/60 hover:text-osrs-parchment shrink-0 px-1 text-sm disabled:cursor-not-allowed"
              aria-label={t("Remove message {n}", { n: i + 1 })}
            >
              ✕
            </button>
          </div>
        ))}
        {messages.length === 0 && (
          <p className="text-osrs-parchment-dark/60 text-xs italic">
            {t(NO_CUSTOM_MESSAGES[kind])}
          </p>
        )}
        {messages.length > 0 && visible.length === 0 && (
          <p className="text-osrs-parchment-dark/60 text-xs italic">{t("No messages match that filter.")}</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            commit([...messages, ""]);
            setFilter("");
            setPreviewIndex(messages.length);
          }}
          disabled={disabled || messages.length >= MESSAGE_LIST_MAX_ENTRIES}
        >
          {t("+ Add message")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={addSuggested}
          disabled={disabled || messages.length >= MESSAGE_LIST_MAX_ENTRIES}
        >
          {t("Add suggested messages")}
        </Button>
        {messages.length >= MESSAGE_LIST_MAX_ENTRIES && (
          <span className="text-osrs-parchment-dark/60 self-center text-xs">
            {t("Limit of {max} messages reached.", { max: MESSAGE_LIST_MAX_ENTRIES })}
          </span>
        )}
      </div>

      {issue && <p className="text-xs text-red-400">{issue}</p>}
      {!issue && unknown.length > 0 && (
        <p className="text-xs text-amber-400">
          {t.plural(
            unknown.length,
            "Unknown placeholder {tokens} — it will appear as-is in the message.",
            "Unknown placeholders {tokens} — these will appear as-is in the message.",
            { tokens: unknown.join(", ") },
          )}
        </p>
      )}

      {/* Token reference — click to copy (same pattern as the embed builder). */}
      <div className="flex flex-wrap gap-1.5">
        {profile.placeholders.filter((d) => d.sample).map((d) => (
          <button
            key={d.token}
            type="button"
            onClick={() => copyToken(d.token)}
            disabled={disabled}
            title={t(d.help)}
            className="border-osrs-bronze/30 text-osrs-parchment-dark/80 hover:text-osrs-parchment hover:border-osrs-bronze/60 rounded border px-1.5 py-0.5 font-mono text-[11px] disabled:cursor-not-allowed"
          >
            {copied === d.token ? t("Copied!") : d.token}
          </button>
        ))}
      </div>

      {previewMessage != null && previewMessage.trim() !== "" && (
        <DeathMessagePreview
          message={previewMessage}
          profile={profile}
          asEmbedDescription={asEmbedDescription}
          onRoll={
            messages.length > 1
              ? () => setPreviewIndex(Math.floor(Math.random() * messages.length))
              : undefined
          }
        />
      )}
    </div>
  );
}

/** Discord-styled example of the selected message in the active placement. */
function DeathMessagePreview({
  message,
  profile,
  asEmbedDescription,
  onRoll,
}: {
  message: string;
  profile: MessageKindProfile;
  asEmbedDescription: boolean;
  onRoll?: () => void;
}) {
  const t = useT();
  // Content is plain text in Discord, so the link-form tokens preview with
  // their plain-value counterparts — exactly what the bot substitutes.
  const contentLine = asEmbedDescription
    ? profile.preview.content
    : substituteSamples(message, profile.placeholders, profile.contentOverrides);
  const description = asEmbedDescription
    ? substituteSamples(message, profile.placeholders)
    : profile.preview.description;

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-osrs-parchment-dark/60 text-xs">
          {asEmbedDescription
            ? t("Example — message inside the embed")
            : t("Example — message above the embed")}
        </span>
        {onRoll && (
          <button
            type="button"
            onClick={onRoll}
            className="text-osrs-parchment-dark/60 hover:text-osrs-parchment text-xs"
            title={t("Preview another random message")}
          >
            {t("🎲 Roll another")}
          </button>
        )}
      </div>
      <div className="rounded-lg bg-[#313338] p-4 font-sans">
        <div className="flex items-start gap-3">
          <div className="bg-osrs-gold/90 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg">
            <img src="/images/logo.png" alt="DropTracker" className="h-6 w-6" />
          </div>
          <div className="min-w-0 grow">
            <div className="flex items-baseline gap-2">
              <span className="font-medium text-white">DropTracker</span>
              <span className="rounded bg-[#5865f2] px-1 text-[10px] font-semibold text-white">
                APP
              </span>
              <span className="text-xs text-[#949ba4]">{t("Today")}</span>
            </div>
            <div className="mt-0.5 text-sm text-[#dbdee1]">{formatInline(contentLine, "dm-c")}</div>
            <div
              className="mt-1 max-w-[520px] rounded border-l-4 bg-[#2b2d31] py-3 pr-4 pl-3"
              style={{ borderLeftColor: profile.preview.color }}
            >
              <div className="text-sm font-semibold text-white">{profile.preview.title}</div>
              <div className="mt-1 text-sm text-[#dbdee1]">{formatInline(description, "dm-d")}</div>
              <div className="mt-2 flex gap-6">
                {profile.preview.fields.map(([name, value]) => (
                  <div key={name}>
                    <div className="text-xs font-semibold text-[#b5bac1]">{name}</div>
                    <div className="text-sm text-[#dbdee1]">{value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
