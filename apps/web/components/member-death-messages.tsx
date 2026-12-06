"use client";

/**
 * "Your messages" on /settings: what a member's clans see when they die, log a
 * collection log slot, get a drop or set a personal best (one tab per type).
 *
 * One list of up to five messages per linked account and type; the bot picks
 * one each time, in every group that turned on members' own messages of that
 * type. The same
 * messages are editable with /settings in Discord and in the RuneLite plugin.
 * Rows validate as they are typed against the same rules the backend enforces
 * (`memberDeathMessagesIssue`), and each account lists its groups with whether
 * the message posts there — otherwise a member who saves a message in a clan
 * that has the feature off is left wondering why nothing changed.
 */
import { useState, useTransition } from "react";
import {
  MEMBER_MESSAGE_NOUNS,
  MEMBER_MESSAGE_TYPES,
  normalizeMemberDeathMessages,
  memberDeathMessagesIssue,
  type MemberMessageType,
  type MyDeathMessages,
  type MyDeathMessagesPlayer,
} from "@droptracker/api-types";
import { saveMyDeathMessages } from "@/app/(site)/(dashboard)/settings/actions";
import { formatInline } from "@/components/components-v2-preview";
import { Alert, Badge, Button, Input, Select } from "@/components/ui";
import { msg, rich } from "@/lib/i18n";
import { useT } from "@/lib/i18n/areas/account";
import { getErrorMessage } from "@/lib/errors";
import { MESSAGE_KINDS } from "@/lib/message-kinds";
import {
  deathMessagesChanged,
  groupPostingState,
  previewDeathMessage,
} from "@/lib/member-death-messages";

const TAB_LABELS: Record<MemberMessageType, string> = {
  death: msg("Deaths"),
  clog: msg("Collection logs"),
  drop: msg("Drops"),
  pb: msg("Personal bests"),
};

/** How a sentence names one message / the messages of a type (whole phrases,
 * so the translation can compound them). */
const MESSAGE_NAMES: Record<MemberMessageType, { one: string; many: string; numbered: string }> = {
  death: {
    one: msg("death message"),
    many: msg("death messages"),
    numbered: msg("Death message {n}"),
  },
  clog: {
    one: msg("collection log message"),
    many: msg("collection log messages"),
    numbered: msg("Collection log message {n}"),
  },
  drop: {
    one: msg("drop message"),
    many: msg("drop messages"),
    numbered: msg("Drop message {n}"),
  },
  pb: {
    one: msg("personal best message"),
    many: msg("personal best messages"),
    numbered: msg("Personal best message {n}"),
  },
};

/** Every message type, as tabs. Each tab stays mounted so its unsaved rows
 * survive switching to another. */
export function MemberDeathMessages({
  initialByType,
}: {
  initialByType: Partial<Record<MemberMessageType, MyDeathMessages>>;
}) {
  const t = useT();
  const types = MEMBER_MESSAGE_TYPES.filter((type) => initialByType[type]);
  const [active, setActive] = useState<MemberMessageType>(types[0] ?? "death");
  if (types.length === 0) return null;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="heading-rule text-osrs-gold mb-3 pb-1 text-lg font-semibold">
          {t("Your messages")}
        </h2>
        <p className="text-osrs-parchment-dark/70 text-sm">
          {rich(
            t,
            "Write what your clan sees when you die, log a new collection log slot, get a drop or set a personal best. One of your messages is picked at random each time, in every clan whose leaders let members write their own. You can also edit these with <code>/settings</code> in Discord, or in the RuneLite plugin.",
            { code: (c) => <code>{c}</code> },
          )}
        </p>
      </div>
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {types.map((type) => (
          <Button
            key={type}
            type="button"
            role="tab"
            aria-selected={active === type}
            size="xs"
            variant={active === type ? "secondary" : "ghost"}
            onClick={() => setActive(type)}
          >
            {t(TAB_LABELS[type])}
          </Button>
        ))}
      </div>
      {types.map((type) => (
        <div key={type} hidden={active !== type}>
          <MemberMessageEditor initial={initialByType[type]!} messageType={type} />
        </div>
      ))}
    </section>
  );
}

function MemberMessageEditor({
  initial,
  messageType,
}: {
  initial: MyDeathMessages;
  messageType: MemberMessageType;
}) {
  const t = useT();
  const noun = MEMBER_MESSAGE_NOUNS[messageType];
  const names = MESSAGE_NAMES[messageType];
  const kind = MESSAGE_KINDS[messageType];
  const [data, setData] = useState(initial);
  const [selectedId, setSelectedId] = useState<number | null>(initial.players[0]?.id ?? null);
  const [drafts, setDrafts] = useState<Record<number, string[]>>({});
  const [focusIndex, setFocusIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const player = data.players.find((p) => p.id === selectedId) ?? data.players[0];
  const rows = player ? (drafts[player.id] ?? player.messages) : [];
  // Cheap enough to run every render; the rows are at most five short lines.
  const issue = memberDeathMessagesIssue(rows, messageType, t);

  if (!player) return null;

  const setRows = (next: string[]) => {
    setSaved(false);
    setError(null);
    setDrafts((d) => ({ ...d, [player.id]: next }));
  };

  const dirty = deathMessagesChanged(rows, player.messages);
  const atLimit = rows.length >= data.max_messages;
  const previewSource = rows[Math.min(focusIndex, rows.length - 1)] ?? "";

  const insertToken = (token: string) => {
    if (rows.length === 0) {
      setRows([token]);
      setFocusIndex(0);
      return;
    }
    const index = Math.min(focusIndex, rows.length - 1);
    const current = rows[index] ?? "";
    const spaced = current && !current.endsWith(" ") ? `${current} ${token}` : `${current}${token}`;
    setRows(rows.map((row, i) => (i === index ? spaced : row)));
  };

  const addSuggestions = () => {
    const existing = new Set(rows.map((r) => r.trim()));
    const fresh = kind.suggested.filter(
      (m) => !existing.has(m) && memberDeathMessagesIssue([m], messageType) === null,
    );
    setRows([...rows.filter((r) => r.trim()), ...fresh].slice(0, data.max_messages));
  };

  const save = () => {
    if (issue) {
      setError(issue);
      return;
    }
    const messages = normalizeMemberDeathMessages(rows);
    startTransition(async () => {
      try {
        const result = await saveMyDeathMessages(player.id, messages, messageType);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setData(result.data);
        setDrafts((d) => {
          const next = { ...d };
          delete next[player.id];
          return next;
        });
        setFocusIndex(0);
        setSaved(true);
      } catch (err) {
        setError(getErrorMessage(
            err,
            t("Couldn't save your {messages}. Please try again.", { messages: t(names.many) }),
          ),);
      }
    });
  };

  return (
    <div className="space-y-4">

      {data.players.length > 1 && (
        <label className="block max-w-xs">
          <span className="text-osrs-parchment-dark/80 mb-1 block text-xs">{t("Account")}</span>
          <Select
            value={player.id}
            onChange={(e) => {
              setSelectedId(Number(e.target.value));
              setFocusIndex(0);
              setError(null);
              setSaved(false);
            }}
            disabled={pending}
          >
            {data.players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {drafts[p.id] && deathMessagesChanged(drafts[p.id]!, p.messages) ? ` ${t("(unsaved)")}` : ""}
              </option>
            ))}
          </Select>
        </label>
      )}

      <GroupStatus player={player} noun={noun} messageType={messageType} />

      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              type="text"
              value={row}
              maxLength={data.max_length}
              onChange={(e) => setRows(rows.map((r, j) => (j === i ? e.target.value : r)))}
              onFocus={() => setFocusIndex(i)}
              disabled={pending}
              className="w-full"
              placeholder={data.example ?? t(kind.example)}
              aria-label={t(names.numbered, { n: i + 1 })}
            />
            <button
              type="button"
              onClick={() => {
                setRows(rows.filter((_, j) => j !== i));
                setFocusIndex((f) => Math.max(0, Math.min(f, rows.length - 2)));
              }}
              disabled={pending}
              className="text-osrs-parchment-dark/60 hover:text-osrs-parchment shrink-0 px-1 text-sm disabled:cursor-not-allowed"
              aria-label={t("Remove message {n}", { n: i + 1 })}
            >
              ✕
            </button>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="text-osrs-parchment-dark/60 text-xs italic">
            {t("No messages yet. Your clans post their own {message} for you.", {
              message: t(names.one),
            })}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => {
            setRows([...rows, ""]);
            setFocusIndex(rows.length);
          }}
          disabled={pending || atLimit}
        >
          {t("+ Add message")}
        </Button>
        {rows.length < data.max_messages && (
          <Button type="button" variant="ghost" size="xs" onClick={addSuggestions} disabled={pending}>
            {t("Add suggested messages")}
          </Button>
        )}
        <span className="text-osrs-parchment-dark/60 text-xs">
          {t("Up to {max} messages, {length} characters each. No links or mentions.", {
            max: data.max_messages,
            length: data.max_length,
          })}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {data.tokens.map((tok) => (
          <button
            key={tok.token}
            type="button"
            onClick={() => insertToken(tok.token)}
            disabled={pending || (rows.length === 0 && atLimit)}
            title={t("{help} — e.g. {sample}", { help: tok.help, sample: tok.sample })}
            className="border-osrs-bronze/30 text-osrs-parchment-dark/80 hover:text-osrs-parchment hover:border-osrs-bronze/60 rounded border px-1.5 py-0.5 font-mono text-[11px] disabled:cursor-not-allowed"
          >
            {tok.token}
          </button>
        ))}
      </div>
      <p className="text-osrs-parchment-dark/60 text-xs">
        {messageType === "death" ? (
          t(
            "A message that names something the bot doesn't know for a death, say {token} when nothing attacked you, is skipped for that death.",
            { token: "{killer}" },
          )
        ) : (
          t(
            "A message that names something the bot doesn't know, say {token} when there is no kill count, is skipped that time.",
            { token: "{kill_count}" },
          )
        )}
      </p>

      {previewSource.trim() !== "" && !issue && (
        <div>
          <span className="text-osrs-parchment-dark/60 mb-1 block text-xs">
            {t("Example, with sample values")}
          </span>
          <div className="rounded-lg bg-[#313338] px-4 py-3 font-sans text-sm text-[#dbdee1]">
            {formatInline(
              previewDeathMessage(previewSource, data.tokens, player.name, messageType),
              `mdm-${messageType}`,
            )}
          </div>
        </div>
      )}

      {issue && rows.some((r) => r.trim()) && <Alert variant="error">{issue}</Alert>}
      {error && !issue && <Alert variant="error">{error}</Alert>}

      <div className="flex items-center gap-3">
        <Button type="button" onClick={save} disabled={pending || !dirty || issue !== null}>
          {pending ? t("Saving…") : t("Save messages")}
        </Button>
        {dirty && !pending && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDrafts((d) => {
                const next = { ...d };
                delete next[player.id];
                return next;
              });
              setError(null);
            }}
          >
            {t("Discard changes")}
          </Button>
        )}
        {saved && !dirty && <span className="text-osrs-green text-sm">{t("Saved.")}</span>}
      </div>
    </div>
  );
}

/** Where this account's message is posted, and why not everywhere. */
function GroupStatus({
  player,
  messageType,
}: {
  player: MyDeathMessagesPlayer;
  noun: string;
  messageType: MemberMessageType;
}) {
  const t = useT();
  const names = MESSAGE_NAMES[messageType];
  if (player.groups.length === 0) {
    return (
      <p className="text-osrs-parchment-dark/60 text-xs">
        {t("{name} isn't in any clans on DropTracker yet.", { name: player.name })}
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-osrs-parchment-dark/70 mr-1 text-xs">{t("Posted in:")}</span>
      {player.groups.map((group) => {
        const state = groupPostingState(group);
        if (state === "posting") {
          return (
            <Badge key={group.id} variant="green" title={t("This clan posts members' own {messages}.", { messages: t(names.many) })}>
              {group.name}
            </Badge>
          );
        }
        if (state === "blocked") {
          return (
            <Badge
              key={group.id}
              variant="red"
              title={t(
                "This clan's leaders have blocked your own messages; it uses its own {message}.",
                { message: t(names.one) },
              )}
            >
              {group.name} · {t("blocked")}
            </Badge>
          );
        }
        return (
          <Badge
            key={group.id}
            variant="neutral"
            title={t("This clan hasn't turned on members' own {messages}, so it uses its own.", {
              messages: t(names.many),
            })}
          >
            {group.name} · {t("off")}
          </Badge>
        );
      })}
    </div>
  );
}
